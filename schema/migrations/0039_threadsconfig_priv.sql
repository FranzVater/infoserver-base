-- ThreadsConfig liefert die Seitenkonfiguration der Diskussionen; mit der Beschränkung auf
-- content_admin fehlte normalen Benutzern z.B. der Knopf "Neue Diskussion".
UPDATE infoserver.is_processors SET needpriv = '' WHERE processor = 'ThreadsConfig' AND needpriv = 'content_admin';
