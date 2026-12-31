-- Optional password hash for page share links (scrypt, format: "salt:hash")
ALTER TABLE infoserver.is_page_shares ADD COLUMN IF NOT EXISTS password_hash VARCHAR(200);
