-- Neues Privileg may_openfor_public: Inhalte ohne Anmeldung sichtbar machen.
-- Wer bisher content_admin hat, bekommt es mit, damit sich für diese Konten nichts ändert.
INSERT INTO infoserver.is_privileges (name, descr)
SELECT 'may_openfor_public', 'Darf Inhalte öffentlich (ohne Anmeldung) freigeben'
 WHERE NOT EXISTS (SELECT 1 FROM infoserver.is_privileges WHERE name = 'may_openfor_public');
UPDATE infoserver.is_usergroups SET privileges = array_append(privileges, 'may_openfor_public')
 WHERE 'content_admin' = ANY(privileges) AND NOT 'may_openfor_public' = ANY(privileges);
UPDATE infoserver.is_users SET privileges = array_append(privileges, 'may_openfor_public')
 WHERE 'content_admin' = ANY(privileges) AND NOT 'may_openfor_public' = ANY(privileges);
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('public_denied', 'de', '„Öffentlich“ darf nur mit dem Recht may_openfor_public vergeben werden.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('public_denied', 'en', '“Public” may only be assigned with the privilege may_openfor_public.') ON CONFLICT DO NOTHING;
