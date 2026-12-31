-- is_symbols.id bekommt eine Sequenz. SymbolForm vergab neue IDs bisher per MAX(id)+1;
-- legen zwei Leute gleichzeitig ein Symbol an, bekommen beide dieselbe ID und einer
-- scheitert am Primärschlüssel.
CREATE SEQUENCE IF NOT EXISTS infoserver.is_symbols_id_seq OWNED BY infoserver.is_symbols.id;
SELECT setval('infoserver.is_symbols_id_seq', COALESCE((SELECT MAX(id) FROM infoserver.is_symbols), 0) + 1, false);
ALTER TABLE infoserver.is_symbols ALTER COLUMN id SET DEFAULT nextval('infoserver.is_symbols_id_seq');
