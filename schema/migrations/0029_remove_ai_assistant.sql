-- KI-Assistent entfernt (Prozessoren AdminAssistant und ChatAssistant, Seiten portal.assistant
-- und portal.admin.assistant): Prozessor-Einträge, Privilegien, API-Schlüssel und Doc-Einträge.
DELETE FROM infoserver.is_processors WHERE processor IN ('AdminAssistant', 'ChatAssistant');
UPDATE infoserver.is_usergroups SET privileges = array_remove(array_remove(privileges, 'may_use_admin_ai'), 'may_use_user_ai')
 WHERE privileges && ARRAY['may_use_admin_ai', 'may_use_user_ai']::text[];
UPDATE infoserver.is_users SET privileges = array_remove(array_remove(privileges, 'may_use_admin_ai'), 'may_use_user_ai')
 WHERE privileges && ARRAY['may_use_admin_ai', 'may_use_user_ai']::text[];
UPDATE infoserver.is_peergroups SET privileges = array_remove(array_remove(privileges, 'may_use_admin_ai'), 'may_use_user_ai')
 WHERE privileges && ARRAY['may_use_admin_ai', 'may_use_user_ai']::text[];
DELETE FROM infoserver.is_privileges WHERE name IN ('may_use_admin_ai', 'may_use_user_ai');
DELETE FROM infoserver.is_config WHERE symbol = 'anthropic_api_key';
DELETE FROM infoserver.is_docs WHERE path IN ('works/de/portal.assistant', 'works/de/portal.admin.assistant');
