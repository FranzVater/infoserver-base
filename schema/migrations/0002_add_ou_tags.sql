-- is_ou: Tags-Spalte ergänzen
ALTER TABLE infoserver.is_ou ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}';
