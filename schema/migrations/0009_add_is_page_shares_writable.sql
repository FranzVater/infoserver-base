ALTER TABLE infoserver.is_page_shares
   ADD COLUMN IF NOT EXISTS writable BOOLEAN NOT NULL DEFAULT false;
