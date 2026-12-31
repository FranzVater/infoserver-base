-- Übersicht der lokalen Kopien geteilter Basis-Seiten (lib/localDoc.js):
-- Zugriff wie die übrigen Verwaltungsseiten (content_admin).
INSERT INTO infoserver.is_processors (processor, needpriv, description)
VALUES ('LocalDocCopies', 'content_admin', 'Lokale Kopien von Basis-Seiten: Unterschiede, Basis-Änderungen, Zurücksetzen')
ON CONFLICT (processor) DO NOTHING;
