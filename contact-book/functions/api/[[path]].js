export async function onRequest({request, env}) {
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  };
  const reply = (data, status = 200) =>
    new Response(JSON.stringify(data), { status, headers });
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, "") || "/";
  const db = env.DB;

  if (!db) return reply({ error: "D1 database binding DB is missing." }, 503);
  if (!env.ADMIN_PASSWORD) {
    if (path !== "/contacts" || request.method !== "GET") {
      return reply({ error: "Admin password is not configured on the server." }, 503);
    }
  }

  const isAdmin = () =>
    Boolean(env.ADMIN_PASSWORD) &&
    request.headers.get("X-Admin-Password") === env.ADMIN_PASSWORD;
  const readBody = async () => {
    try { return await request.json(); } catch { return null; };
  };
  const clean = value => String(value ?? "").trim();
  const normalizePhone = value =>
    clean(value).split(/[,;|/]+/).map(part => {
      let digits = part.replace(/\D/g, "");
      if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
      if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
      return digits.length >= 10 ? digits : null;
    }).filter(Boolean);
  const keysFor = contact => {
    const keys = [];
    const gst = clean(contact.gst).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (gst) keys.push("GST:" + gst);
    for (const phone of normalizePhone(contact.phone)) keys.push("PHONE:" + phone);
    if (clean(contact.name) && clean(contact.address)) {
      const normalizeText = value => clean(value).toLowerCase().replace(/[^a-z0-9]/g, "");
      keys.push("NAMEADDR:" + normalizeText(contact.name) + "|" + normalizeText(contact.address));
    }
    return [...new Set(keys)];
  };
  const validateContact = contact => {
    if (!contact || typeof contact !== "object" || Array.isArray(contact)) return "Invalid contact data.";
    if (!clean(contact.name)) return "Company name is required.";
    if (clean(contact.name).length > 250) return "Company name is too long.";
    if (clean(contact.phone).length > 500 || clean(contact.address).length > 1000) return "Phone or address is too long.";
    return null;
  };
  const duplicate = async (contact, ignoreId = "") => {
    for (const key of keysFor(contact)) {
      const found = await db.prepare(
        "SELECT c.id, c.name FROM contact_keys k JOIN contacts c ON c.id=k.contact_id WHERE k.key=? AND k.contact_id<>? LIMIT 1"
      ).bind(key, ignoreId).first();
      if (found) {
        const kind = key.startsWith("GST:") ? "GST number" :
          key.startsWith("PHONE:") ? "phone number" : "company name and address";
        return kind + " already belongs to " + found.name + ".";
      }
    }
    return null;
  };
  const safe = c => ({
    id: c.id, name: c.name, type: c.type, category: c.category || "",
    gst: c.gst || "", person: c.person || "", phone: c.phone || "",
    email: c.email || "", address: c.address || ""
  });
  const saveKeys = (id, contact) =>
    keysFor(contact).map(key =>
      db.prepare("INSERT OR IGNORE INTO contact_keys(key, contact_id) VALUES(?, ?)").bind(key, id)
    );

  if (path === "/login" && request.method === "POST") {
    const body = await readBody();
    return body?.password && isAdmin() === false && body.password === env.ADMIN_PASSWORD
      ? reply({ ok: true })
      : (body?.password === env.ADMIN_PASSWORD && Boolean(env.ADMIN_PASSWORD)
        ? reply({ ok: true })
        : reply({ error: "Incorrect admin password." }, 401));
  }

  if (path === "/contacts" && request.method === "GET") {
    const result = await db.prepare("SELECT * FROM contacts ORDER BY name COLLATE NOCASE").all();
    return reply((result.results || []).map(safe));
  }

  if (path === "/seed" && request.method === "POST") {
    if (!isAdmin()) return reply({ error: "Admin access required." }, 401);
    const body = await readBody();
    if (!Array.isArray(body?.contacts) || body.contacts.length === 0 || body.contacts.length > 500) {
      return reply({ error: "Seed data must contain between 1 and 500 contacts." }, 400);
    }
    const invalid = body.contacts.map(validateContact).find(Boolean);
    if (invalid) return reply({ error: invalid }, 400);
    const count = await db.prepare("SELECT COUNT(*) AS n FROM contacts").first();
    if (Number(count?.n || 0) > 0) {
      return reply({ error: "Database already has records; import is disabled to prevent duplicate imports." }, 409);
    }
    const statements = [];
    for (const contact of body.contacts) {
      const id = crypto.randomUUID();
      const normalized = {
        name: clean(contact.name),
        type: contact.type === "Customer" ? "Customer" : "Supplier",
        category: clean(contact.category), gst: clean(contact.gst),
        person: clean(contact.person), phone: clean(contact.phone),
        email: clean(contact.email), address: clean(contact.address)
      };
      statements.push(
        db.prepare("INSERT INTO contacts(id,name,type,category,gst,person,phone,email,address) VALUES(?,?,?,?,?,?,?,?,?)")
          .bind(id, normalized.name, normalized.type, normalized.category, normalized.gst,
            normalized.person, normalized.phone, normalized.email, normalized.address),
        ...saveKeys(id, normalized)
      );
    }
    try {
      await db.batch(statements);
    } catch {
      return reply({ error: "Import could not be completed. No records were merged. Check the database schema and try again." }, 500);
    }
    return reply({ ok: true, imported: body.contacts.length, note: "All source rows were preserved, including records sharing a duplicate key." });
  }

  if (path === "/contacts" && request.method === "POST") {
    if (!isAdmin()) return reply({ error: "Admin access required." }, 401);
    const contact = await readBody();
    const invalid = validateContact(contact);
    if (invalid) return reply({ error: invalid }, 400);
    const duplicateMessage = await duplicate(contact);
    if (duplicateMessage) return reply({ error: "Possible duplicate: " + duplicateMessage }, 409);
    const id = crypto.randomUUID();
    const normalized = {
      name: clean(contact.name), type: contact.type === "Customer" ? "Customer" : "Supplier",
      category: clean(contact.category), gst: clean(contact.gst), person: clean(contact.person),
      phone: clean(contact.phone), email: clean(contact.email), address: clean(contact.address)
    };
    try {
      await db.batch([
        db.prepare("INSERT INTO contacts(id,name,type,category,gst,person,phone,email,address) VALUES(?,?,?,?,?,?,?,?,?)")
          .bind(id, normalized.name, normalized.type, normalized.category, normalized.gst,
            normalized.person, normalized.phone, normalized.email, normalized.address),
        ...saveKeys(id, normalized)
      ]);
    } catch {
      return reply({ error: "Contact could not be saved. Check for a duplicate GST number or phone number." }, 409);
    }
    return reply({ ok: true, id }, 201);
  }

  const match = path.match(/^\/contacts\/([^/]+)$/);
  if (match) {
    if (!isAdmin()) return reply({ error: "Admin access required." }, 401);
    const id = decodeURIComponent(match[1]);
    const existing = await db.prepare("SELECT id FROM contacts WHERE id=?").bind(id).first();
    if (!existing) return reply({ error: "Contact not found." }, 404);

    if (request.method === "PUT") {
      const contact = await readBody();
      const invalid = validateContact(contact);
      if (invalid) return reply({ error: invalid }, 400);
      const duplicateMessage = await duplicate(contact, id);
      if (duplicateMessage) return reply({ error: "Possible duplicate: " + duplicateMessage }, 409);
      const normalized = {
        name: clean(contact.name), type: contact.type === "Customer" ? "Customer" : "Supplier",
        category: clean(contact.category), gst: clean(contact.gst), person: clean(contact.person),
        phone: clean(contact.phone), email: clean(contact.email), address: clean(contact.address)
      };
      try {
        await db.batch([
          db.prepare("UPDATE contacts SET name=?,type=?,category=?,gst=?,person=?,phone=?,email=?,address=? WHERE id=?")
            .bind(normalized.name, normalized.type, normalized.category, normalized.gst,
              normalized.person, normalized.phone, normalized.email, normalized.address, id),
          db.prepare("DELETE FROM contact_keys WHERE contact_id=?").bind(id),
          ...saveKeys(id, normalized)
        ]);
      } catch {
        return reply({ error: "Contact update failed. Existing data was not intentionally merged or deleted." }, 409);
      }
      return reply({ ok: true });
    }

    if (request.method === "DELETE") {
      await db.batch([
        db.prepare("DELETE FROM contact_keys WHERE contact_id=?").bind(id),
        db.prepare("DELETE FROM contacts WHERE id=?").bind(id)
      ]);
      return reply({ ok: true });
    }
  }

  return reply({ error: "Not found." }, 404);
}
