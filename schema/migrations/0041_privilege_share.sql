-- Neues Privileg may_share: Freigabe-Links („Teilen…“) anlegen.
-- Wie bei may_openfor_public bekommt es, wer bisher content_admin hat.
INSERT INTO infoserver.is_privileges (name, descr)
SELECT 'may_share', 'Darf Freigabe-Links anlegen (Zugriff ohne Anmeldung)'
 WHERE NOT EXISTS (SELECT 1 FROM infoserver.is_privileges WHERE name = 'may_share');
UPDATE infoserver.is_usergroups SET privileges = array_append(privileges, 'may_share')
 WHERE 'content_admin' = ANY(privileges) AND NOT 'may_share' = ANY(privileges);
UPDATE infoserver.is_users SET privileges = array_append(privileges, 'may_share')
 WHERE 'content_admin' = ANY(privileges) AND NOT 'may_share' = ANY(privileges);
