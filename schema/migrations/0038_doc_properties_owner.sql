-- Seite „Eigenschaften“ für Besitzer einer Seite (ohne content_admin).
INSERT INTO infoserver.is_processors (processor, needpriv, description) VALUES ('DocPropertiesForm', '', 'Eigenschaften einer Seite für ihren Besitzer') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('docprops_title', 'de', 'Titel') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('docprops_title', 'en', 'Title') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('docprops_upload', 'de', 'Hochladen') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('docprops_upload', 'en', 'Upload') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('docprops_saved', 'de', 'Gespeichert.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('docprops_saved', 'en', 'Saved.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('docprops_denied', 'de', 'Die Eigenschaften kann nur ändern, wem die Seite gehört.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('docprops_denied', 'en', 'Only the owner of the page may change its properties.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('docprops_hint', 'de', 'Zielgruppe: wer die Seite sieht. Mitwirkung: wer sie bearbeitet. Wem die Seite gehört, behält immer alle Rechte.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('docprops_hint', 'en', 'Audience: who sees the page. Contribution: who edits it. The owner always keeps all rights.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_docs (path, title, contribute, owner, doctype, publisher, audience, uuid, pagetemplate, skin)
SELECT 'works/de/portal.page.properties', 'Eigenschaften der Seite', 2005000, 2005000, 'wikipage', 2005000, 2, gen_random_uuid()::text, 'pt_wiki_1', 'skin.site'
 WHERE NOT EXISTS (SELECT 1 FROM infoserver.is_docs WHERE path = 'works/de/portal.page.properties');
INSERT INTO infoserver.is_docs (path, title, contribute, owner, doctype, publisher, audience, uuid, pagetemplate, skin)
SELECT 'works/en/portal.page.properties', 'Page properties', 2005000, 2005000, 'wikipage', 2005000, 2, gen_random_uuid()::text, 'pt_wiki_1', 'skin.site'
 WHERE EXISTS (SELECT 1 FROM infoserver.is_docs WHERE path LIKE 'works/en/%')
   AND NOT EXISTS (SELECT 1 FROM infoserver.is_docs WHERE path = 'works/en/portal.page.properties');
