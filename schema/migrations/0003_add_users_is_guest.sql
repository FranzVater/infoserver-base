-- is_users: Gast-Kennzeichen ergänzen (Pseudo-Gruppe 2 = ohne Gäste, 3 = mit Gästen)
ALTER TABLE infoserver.is_users ADD COLUMN IF NOT EXISTS is_guest boolean NOT NULL DEFAULT false;
