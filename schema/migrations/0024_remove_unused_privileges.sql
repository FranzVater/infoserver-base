-- Privilegien entfernen, die kein Code prüft (Funktionsübersicht: „im Code nicht geprüft“).
-- Gruppen und PeerGroups anlegen/bearbeiten und Privilegien vergeben deckt group_admin ab,
-- volle Rechte geben die ADMIN_GROUPS (lib/session.js), nicht portal_admin. Für die übrigen
-- gibt es keine Funktion. AdminServices ist ein Platzhalter ohne Datei, sein needpriv war admin.
-- Wiederholbar.
DO $$
DECLARE
    unused text[] := ARRAY['admin', 'admin_edit_special_privs', 'ag_create',
        'changerequest_contribute', 'changerequest_owner', 'discussion_create',
        'edit_verwaltung', 'mail_send', 'pg_create', 'pg_edit', 'portal_admin', 'sms_send',
        'ug_create', 'ug_edit', 'wiki_create'];
BEGIN
    UPDATE infoserver.is_users SET privileges = ARRAY(
        SELECT p FROM unnest(privileges) p WHERE p <> ALL (unused))
     WHERE privileges && unused;
    UPDATE infoserver.is_usergroups SET privileges = ARRAY(
        SELECT p FROM unnest(privileges) p WHERE p <> ALL (unused))
     WHERE privileges && unused;
    UPDATE infoserver.is_peergroups SET privileges = ARRAY(
        SELECT p FROM unnest(privileges) p WHERE p <> ALL (unused))
     WHERE privileges && unused;
    DELETE FROM infoserver.is_processors WHERE processor = 'AdminServices' AND needpriv = 'admin';
    UPDATE infoserver.is_processors SET needpriv = NULL WHERE needpriv = ANY (unused);
    DELETE FROM infoserver.is_privileges WHERE name = ANY (unused);
END $$;
