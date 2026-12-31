-- Share links: a label (purpose / recipient) and the token and password kept
-- encrypted (AES-256-GCM, key derived from PWSalt), so publishers can look up
-- a link again later. token_hash / password_hash stay the lookup / check values.
ALTER TABLE infoserver.is_page_shares ADD COLUMN IF NOT EXISTS label        VARCHAR(200);
ALTER TABLE infoserver.is_page_shares ADD COLUMN IF NOT EXISTS token_enc    TEXT;
ALTER TABLE infoserver.is_page_shares ADD COLUMN IF NOT EXISTS password_enc TEXT;
