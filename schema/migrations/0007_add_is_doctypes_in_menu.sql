ALTER TABLE infoserver.is_doctypes
   ADD COLUMN IF NOT EXISTS in_menu BOOLEAN NOT NULL DEFAULT false;

UPDATE infoserver.is_doctypes
   SET in_menu = true
   WHERE doctype IN ('info', 'ablage', 'verwaltung', 'book');
