CREATE TABLE IF NOT EXISTS contacts (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'Supplier',
 category TEXT DEFAULT '', gst TEXT DEFAULT '', person TEXT DEFAULT '', phone TEXT DEFAULT '',
 email TEXT DEFAULT '', address TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS contact_keys (
 key TEXT PRIMARY KEY, contact_id TEXT NOT NULL,
 FOREIGN KEY(contact_id) REFERENCES contacts(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(name);
CREATE INDEX IF NOT EXISTS idx_contacts_type ON contacts(type);