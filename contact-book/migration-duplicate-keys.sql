-- Run this ONLY if you already created the older contact_keys table
-- from the previous schema.sql version (where key alone was PRIMARY KEY).
-- This rebuilds only the derived duplicate-check index; it does not delete contacts.

ALTER TABLE contact_keys RENAME TO contact_keys_legacy;

CREATE TABLE contact_keys (
  key TEXT NOT NULL,
  contact_id TEXT NOT NULL,
  PRIMARY KEY (key, contact_id),
  FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
);

INSERT OR IGNORE INTO contact_keys(key, contact_id)
SELECT key, contact_id FROM contact_keys_legacy;

DROP TABLE contact_keys_legacy;

CREATE INDEX IF NOT EXISTS idx_contact_keys_key ON contact_keys(key);
