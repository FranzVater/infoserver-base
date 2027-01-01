-- Verwaltungsseiten „Mailversand“ und „Sicherung“, nur für das neue Privileg server_admin
-- (Portal-Admins bekommen es; wirkt nach der nächsten Anmeldung).
INSERT INTO infoserver.is_privileges (name, descr)
SELECT 'server_admin', 'Darf Servereinstellungen pflegen (Mailversand, Sicherung)'
 WHERE NOT EXISTS (SELECT 1 FROM infoserver.is_privileges WHERE name = 'server_admin');
UPDATE infoserver.is_usergroups SET privileges = array_append(coalesce(privileges, '{}'), 'server_admin')
 WHERE ugid = 2005000 AND NOT coalesce('server_admin' = ANY(privileges), false);
INSERT INTO infoserver.is_processors (processor, needpriv, description) VALUES ('MailSettings', 'server_admin', 'Mailserver einstellen und Testmail senden') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_processors (processor, needpriv, description) VALUES ('BackupStatus', 'server_admin', 'Stand der Sicherungen anzeigen') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_docs (path, title, contribute, owner, doctype, publisher, audience, uuid, pagetemplate, skin)
SELECT 'works/de/portal.admin.mail', 'Mailversand', 2005000, 2005000, 'wikipage', 2005000, 2005000, gen_random_uuid()::text, 'pt_desktop_2', 'skin.site'
 WHERE NOT EXISTS (SELECT 1 FROM infoserver.is_docs WHERE path = 'works/de/portal.admin.mail');
INSERT INTO infoserver.is_docs (path, title, contribute, owner, doctype, publisher, audience, uuid, pagetemplate, skin)
SELECT 'works/en/portal.admin.mail', 'Outgoing mail', 2005000, 2005000, 'wikipage', 2005000, 2005000, gen_random_uuid()::text, 'pt_desktop_2', 'skin.site'
 WHERE EXISTS (SELECT 1 FROM infoserver.is_docs WHERE path LIKE 'works/en/%')
   AND NOT EXISTS (SELECT 1 FROM infoserver.is_docs WHERE path = 'works/en/portal.admin.mail');
INSERT INTO infoserver.is_docs (path, title, contribute, owner, doctype, publisher, audience, uuid, pagetemplate, skin)
SELECT 'works/de/portal.admin.backup', 'Sicherung', 2005000, 2005000, 'wikipage', 2005000, 2005000, gen_random_uuid()::text, 'pt_desktop_2', 'skin.site'
 WHERE NOT EXISTS (SELECT 1 FROM infoserver.is_docs WHERE path = 'works/de/portal.admin.backup');
INSERT INTO infoserver.is_docs (path, title, contribute, owner, doctype, publisher, audience, uuid, pagetemplate, skin)
SELECT 'works/en/portal.admin.backup', 'Backup', 2005000, 2005000, 'wikipage', 2005000, 2005000, gen_random_uuid()::text, 'pt_desktop_2', 'skin.site'
 WHERE EXISTS (SELECT 1 FROM infoserver.is_docs WHERE path LIKE 'works/en/%')
   AND NOT EXISTS (SELECT 1 FROM infoserver.is_docs WHERE path = 'works/en/portal.admin.backup');
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_intro', 'de', 'Über diesen Server verschickt das Portal E-Mails, z.B. bei „Passwort vergessen“. Änderungen wirken sofort.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_intro', 'en', 'The portal sends e-mail through this server, e.g. for “forgot password”. Changes apply immediately.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_server', 'de', 'SMTP-Server') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_server', 'en', 'SMTP server') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_port', 'de', 'Port (587 oder 465)') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_port', 'en', 'Port (587 or 465)') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_user', 'de', 'Benutzer') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_user', 'en', 'User') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_password', 'de', 'Passwort') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_password', 'en', 'Password') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_password_keep', 'de', 'unverändert lassen') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_password_keep', 'en', 'leave unchanged') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_from', 'de', 'Absender') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_from', 'en', 'Sender') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_save', 'de', 'Speichern') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_save', 'en', 'Save') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_saved', 'de', 'Gespeichert. Bitte mit einer Testmail prüfen.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_saved', 'en', 'Saved. Please check with a test mail.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_title', 'de', 'Testmail') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_title', 'en', 'Test mail') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_to', 'de', 'Empfänger') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_to', 'en', 'Recipient') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_send', 'de', 'Testmail senden') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_send', 'en', 'Send test mail') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_sent', 'de', 'Testmail an {to} abgeschickt.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_sent', 'en', 'Test mail sent to {to}.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_failed', 'de', 'Testmail nicht abgeschickt: {error}') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_failed', 'en', 'Test mail not sent: {error}') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_subject', 'de', 'Testmail vom Portal') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_subject', 'en', 'Test mail from the portal') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_body', 'de', 'Der Mailversand funktioniert.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_test_body', 'en', 'Sending mail works.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_chars', 'de', 'Die Angaben enthalten unzulässige Zeichen (oder Leerzeichen am Rand des Passworts).') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_chars', 'en', 'The input contains characters that are not allowed (or spaces around the password).') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_server', 'de', 'Ungültiger Servername.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_server', 'en', 'Invalid server name.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_port', 'de', 'Ungültiger Port.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_port', 'en', 'Invalid port.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_from', 'de', 'Der Absender ist keine E-Mail-Adresse.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_from', 'en', 'The sender is not an e-mail address.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_to', 'de', 'Bitte genau eine E-Mail-Adresse angeben.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_to', 'en', 'Please enter exactly one e-mail address.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_password', 'de', 'Bitte das Passwort eingeben: Server, Port oder Benutzer haben sich geändert, oder es ist noch keines gespeichert.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_password', 'en', 'Please enter the password: server, port or user have changed, or none is stored yet.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_write', 'de', 'Nicht gespeichert: {error}') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('mail_err_write', 'en', 'Not saved: {error}') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_none', 'de', 'Für diese Instanz gibt es keine Angaben zu Sicherungen. setup_server.sh richtet die tägliche Sicherung ein.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_none', 'en', 'There is no backup information for this instance. setup_server.sh sets up the daily backup.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_intro', 'de', 'Letzter Lauf: {time}. Sicherungen werden {days} Tage aufbewahrt.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_intro', 'en', 'Last run: {time}. Backups are kept for {days} days.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_col_time', 'de', 'Sicherung vom') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_col_time', 'en', 'Backup of') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_col_size', 'de', 'Größe') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_col_size', 'en', 'Size') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_warn_failed', 'de', 'Der letzte Lauf ist fehlgeschlagen (journalctl -u infoserver-backup).') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_warn_failed', 'en', 'The last run failed (journalctl -u infoserver-backup).') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_warn_old', 'de', 'Die neueste Sicherung ist älter als 36 Stunden oder es gibt keine.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_warn_old', 'en', 'The newest backup is older than 36 hours, or there is none.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_warn_local', 'de', 'Die Sicherungen liegen nur auf diesem Server. Ein externes Ziel wird in /etc/infoserver/backup.conf (REMOTE) eingetragen.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_warn_local', 'en', 'The backups are only on this server. Set a target elsewhere in /etc/infoserver/backup.conf (REMOTE).') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_warn_remote', 'de', 'Die Kopie an das externe Ziel ist fehlgeschlagen.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_warn_remote', 'en', 'Copying to the remote target failed.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_howto', 'de', 'Einstellen und zurückspielen nur auf dem Server als root: /etc/infoserver/backup.conf, infoserver-backup, infoserver-restore.') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('backup_howto', 'en', 'Settings and restore only on the server as root: /etc/infoserver/backup.conf, infoserver-backup, infoserver-restore.') ON CONFLICT DO NOTHING;
