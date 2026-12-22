const express = require("express");
const crypto = require("crypto");
const app = express();
app.use(express.json({limit:"2mb"}));
app.use(express.static("public"));
const PORT = process.env.PORT || 10000;
const OWNER = "Bhavyam026";
const REPO = "DTS-Tech-Solutions";
const BRANCH = "contact-book-render";
const FILE = "contact-book/data/contacts.json";
const CATEGORIES_FILE = "contact-book/data/categories.json";
const API = "https://api.github.com";
const token = () => process.env.GITHUB_TOKEN;
function requireConfig() {
  if (!token() || !process.env.ADMIN_PASSWORD) throw new Error("Render environment variables missing");
}
function sign(payload) {
  return crypto.createHmac("sha256", process.env.ADMIN_PASSWORD).update(payload).digest("hex");
}
function validAuth(req) {
  const raw = (req.headers.authorization || "").replace(/^Bearer\s+/i,"");
  const parts = raw.split(".");
  if (parts.length !== 2) return false;
  const [ts,sig] = parts;
  if (!/^\d+$/.test(ts) || Date.now()-Number(ts) > 12*60*60*1000) return false;
  return crypto.timingSafeEqual(Buffer.from(sign(ts)), Buffer.from(sig));
}
async function gh(method, path, body) {
  requireConfig();
  const res = await fetch(API+path,{method,headers:{Authorization:"Bearer "+token(),Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || "GitHub storage error");
  return data;
}
async function readJsonFile(file) {\n  try {\n    const data=await gh("GET",`/repos/${OWNER}/${REPO}/contents/${file}?ref=${BRANCH}`);\n    return {value:JSON.parse(Buffer.from(data.content.replace(/\\n/g,""),"base64").toString("utf8")),sha:data.sha};\n  } catch(e) { if(String(e.message).includes("Not Found")) return null; throw e; }\n}\nasync function writeJsonFile(file,value,sha,message) {\n  const content=Buffer.from(JSON.stringify(value,null,2)+"\\n").toString("base64");\n  const body={message,content,branch:BRANCH}; if(sha) body.sha=sha;\n  return gh("PUT",`/repos/${OWNER}/${REPO}/contents/${file}`,body);\n}\nasync function readContacts() {
  try {
    const data = await gh("GET",`/repos/${OWNER}/${REPO}/contents/${FILE}?ref=${BRANCH}`);
    return {contacts:JSON.parse(Buffer.from(data.content.replace(/\n/g,""),"base64").toString("utf8")),sha:data.sha};
  } catch(e) {
    if (String(e.message).includes("Not Found")) return null;
    throw e;
  }
}
app.get("/healthz",(req,res)=>res.json({ok:true}));
app.get("/api/contacts",async(req,res)=>{
  try { const data=await readContacts(); if(!data) return res.status(503).json({error:"Storage not initialized"}); res.json(data.contacts); }
  catch(e){res.status(503).json({error:e.message});}
});
app.get("/api/categories",async(req,res)=>{\n  try { const stored=await readJsonFile(CATEGORIES_FILE); if(stored) return res.json(stored.value); const data=await readContacts(); return res.json([...new Set((data?.contacts||[]).map(c=>c.category).filter(Boolean))].sort()); }\n  catch(e){res.status(503).json({error:e.message});}\n});\napp.post("/api/login",(req,res)=>{
  requireConfig();
  const supplied=String(req.body.password||"");
  const expected=process.env.ADMIN_PASSWORD;
  const a=Buffer.from(supplied), b=Buffer.from(expected);
  if(a.length!==b.length || !crypto.timingSafeEqual(a,b)) return res.status(401).json({error:"Invalid password"});
  const ts=String(Date.now());
  res.json({token:ts+"."+sign(ts)});
});
app.put("/api/categories",async(req,res)=>{\n  if(!validAuth(req)) return res.status(401).json({error:"Unauthorized"});\n  if(!Array.isArray(req.body) || req.body.length>300) return res.status(400).json({error:"Invalid categories"});\n  const clean=[...new Set(req.body.map(x=>String(x).trim()).filter(Boolean))];\n  try { const current=await readJsonFile(CATEGORIES_FILE); await writeJsonFile(CATEGORIES_FILE,clean,current?.sha,"Update contact book categories"); res.json({ok:true,categories:clean}); }\n  catch(e){res.status(500).json({error:e.message});}\n});\napp.put("/api/contacts",async(req,res)=>{
  if(!validAuth(req)) return res.status(401).json({error:"Unauthorized"});
  if(!Array.isArray(req.body) || req.body.length>2000) return res.status(400).json({error:"Invalid contacts"});
  try {
    const current=await readContacts();
    if(!current) return res.status(503).json({error:"Storage not initialized"});
    const content=Buffer.from(JSON.stringify(req.body,null,2)+"\n").toString("base64");
    await gh("PUT",`/repos/${OWNER}/${REPO}/contents/${FILE}`,{message:"Update contact book data",content,sha:current.sha,branch:BRANCH});
    res.json({ok:true});
  } catch(e){res.status(500).json({error:e.message});}
});
app.listen(PORT,"0.0.0.0",()=>console.log("Contact Book running on "+PORT));
