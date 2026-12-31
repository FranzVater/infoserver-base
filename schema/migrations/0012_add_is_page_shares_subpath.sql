-- Folder shares: path of the shared folder relative to the doc folder
-- (e.g. "cloud/Projekte/2026"); NULL = the whole page is shared
ALTER TABLE infoserver.is_page_shares ADD COLUMN IF NOT EXISTS subpath VARCHAR(500);
