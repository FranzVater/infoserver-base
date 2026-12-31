-- Icon-Übersicht für Material-Docs (material.icons).
-- Ohne Privileg: wer die Seite sehen darf, regeln die Rechte des Docs.
INSERT INTO infoserver.is_processors (processor, needpriv, description)
VALUES ('IconGallery', '', 'Raster der SVG-Icons eines Doc-Ordners mit Suche und Download')
ON CONFLICT (processor) DO NOTHING;
