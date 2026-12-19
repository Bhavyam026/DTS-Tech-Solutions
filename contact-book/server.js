const express = require("express");
const { Pool } = require("pg");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const app = express();
app.set("trust proxy", 1);
app.use(express.json({limit:"1mb"}));
const pool = new Pool({connectionString:process.env.DATABASE_URL, ssl:process.env.DATABASE_URL?.includes("localhost")?false:{rejectUnauthorized:false}, max:5});
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const COOKIE_SECRET = process.env.COOKIE_SECRET;
if (!ADMIN_PASSWORD || !COOKIE_SECRET || !process.env.DATABASE_URL) throw new Error("Missing required environment variables");
const seed = require("./seed.json");
const normGst = s => String(s||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
const phones = s => [...new Set((String(s||"").match(/(?:\+?91[\s-]?)?([6-9]\d{9})/g)||[]).map(x=>x.replace(/\D/g,"").replace(/^91(?=[6-9]\d{9}$)/,"")))];
const sign = value => crypto.createHmac("sha256",COOKIE_SECRET).update(value).digest("hex");
function isAdmin(req,res,next){
 const token=req.headers.cookie?.split(";").map(x=>x.trim()).find(x=>x.startsWith("dts_admin="))?.slice(10);
 if(!token){return res.status(401).json({error:"Admin login required"});}
 const [ts,sig]=token.split(".");
 const payload="admin:"+ts;
 const age=Date.now()-Number(ts);
 if(!/^\d+$/.test(ts)||age<0||age>12*60*60*1000||!sig||!crypto.timingSafeEqual(Buffer.from(sign(payload)),Buffer.from(sig))){return res.status(401).json({error:"Session expired"});}
 next();
}
async function init(){
 await pool.query(`CREATE TABLE IF NOT EXISTS contacts(
 id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'Supplier',
 category TEXT DEFAULT '', gst TEXT DEFAULT '', person TEXT DEFAULT '', phone TEXT DEFAULT '',
 email TEXT DEFAULT '', address TEXT DEFAULT '', created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
 )`);
 const count=await pool.query("SELECT COUNT(*)::int AS n FROM contacts");
 if(count.rows[0].n===0){
  const client=await pool.connect();
  try{await client.query("BEGIN");
   for(const c of seed) await client.query("INSERT INTO contacts(name,type,category,gst,person,phone,email,address) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",[c.name,c.type,c.category,c.gst,c.person,c.phone,c.email,c.address]);
   await client.query("COMMIT");
  }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
 }
}
app.get("/healthz",(req,res)=>res.json({ok:true}));
app.get("/api/session",(req,res)=>{const token=req.headers.cookie?.split(";").map(x=>x.trim()).find(x=>x.startsWith("dts_admin="))?.slice(10);if(!token)return res.json({admin:false});const [ts,sig]=token.split(".");res.json({admin:/^\d+$/.test(ts||"")&&Date.now()-Number(ts)<12*60*60*1000&&sig===sign("admin:"+ts)});});
app.post("/api/login",(req,res)=>{const supplied=String(req.body?.password||"");const a=Buffer.from(supplied),b=Buffer.from(ADMIN_PASSWORD);if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return res.status(401).json({error:"Incorrect password"});const ts=String(Date.now());res.setHeader("Set-Cookie",`dts_admin=${ts}.${sign("admin:"+ts)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200`);res.json({ok:true});});
app.post("/api/logout",(req,res)=>{res.setHeader("Set-Cookie","dts_admin=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");res.json({ok:true});});
app.get("/api/contacts",async(req,res)=>{try{const r=await pool.query("SELECT id,name,type,category,gst,person,phone,email,address FROM contacts ORDER BY name ASC,id ASC");res.json(r.rows);}catch(e){res.status(500).json({error:"Could not load contacts"});}});
app.post("/api/contacts",isAdmin,async(req,res)=>saveContact(req,res,null));
app.put("/api/contacts/:id",isAdmin,async(req,res)=>saveContact(req,res,Number(req.params.id)));
async function saveContact(req,res,id){
 const c=req.body||{};const name=String(c.name||"").trim();if(!name)return res.status(400).json({error:"Company name is required"});
 const record={name,type:c.type==="Customer"?"Customer":"Supplier",category:String(c.category||"").trim(),gst:String(c.gst||"").trim(),person:String(c.person||"").trim(),phone:String(c.phone||"").trim(),email:String(c.email||"").trim(),address:String(c.address||"").trim()};
 const client=await pool.connect();
 try{
  await client.query("BEGIN");await client.query("SELECT pg_advisory_xact_lock(72190421)");
  if(id){const exists=await client.query("SELECT id FROM contacts WHERE id=$1",[id]);if(!exists.rowCount){await client.query("ROLLBACK");return res.status(404).json({error:"Contact not found"});}}
  const others=await client.query("SELECT id,name,gst,phone FROM contacts WHERE ($1::bigint IS NULL OR id<>$1)",[id||null]);
  const gst=normGst(record.gst);const p=phones(record.phone);
  for(const old of others.rows){
   if(gst && normGst(old.gst)===gst){await client.query("ROLLBACK");return res.status(409).json({error:"Duplicate GST number already exists: "+old.name});}
   const overlap=p.filter(n=>phones(old.phone).includes(n));
   if(overlap.length){await client.query("ROLLBACK");return res.status(409).json({error:"Mobile number already exists with "+old.name+": "+overlap.join(", ")});}
  }
  let result;
  if(id) result=await client.query("UPDATE contacts SET name=$1,type=$2,category=$3,gst=$4,person=$5,phone=$6,email=$7,address=$8,updated_at=NOW() WHERE id=$9 RETURNING *",[record.name,record.type,record.category,record.gst,record.person,record.phone,record.email,record.address,id]);
  else result=await client.query("INSERT INTO contacts(name,type,category,gst,person,phone,email,address) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",[record.name,record.type,record.category,record.gst,record.person,record.phone,record.email,record.address]);
  await client.query("COMMIT");res.json(result.rows[0]);
 }catch(e){await client.query("ROLLBACK");console.error(e);res.status(500).json({error:"Could not save contact"});}finally{client.release();}
}
app.delete("/api/contacts/:id",isAdmin,async(req,res)=>{try{const r=await pool.query("DELETE FROM contacts WHERE id=$1",[Number(req.params.id)]);if(!r.rowCount)return res.status(404).json({error:"Contact not found"});res.json({ok:true});}catch(e){res.status(500).json({error:"Could not delete contact"});}});
app.use(express.static(path.join(__dirname,"public")));
app.get("/admin",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
const port=process.env.PORT||3000;
init().then(()=>app.listen(port,"0.0.0.0",()=>console.log("Contact Book running on "+port))).catch(e=>{console.error(e);process.exit(1);});
