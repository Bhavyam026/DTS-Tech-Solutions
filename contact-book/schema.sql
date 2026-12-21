CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'Supplier',
  category TEXT DEFAULT '',
  gst TEXT DEFAULT '',
  person TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- A contact may share a GST/phone key with another source row.
-- Keeping contact_id in the primary key preserves every source record;
-- duplicate detection can still find and report all matching records.
CREATE TABLE IF NOT EXISTS contact_keys (
  key TEXT NOT NULL,
  contact_id TEXT NOT NULL,
  PRIMARY KEY (key, contact_id),
  FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_contacts_name ON contacts(name);
CREATE INDEX IF NOT EXISTS idx_contacts_type ON contacts(type);
CREATE INDEX IF NOT EXISTS idx_contact_keys_key ON contact_keys(key);
