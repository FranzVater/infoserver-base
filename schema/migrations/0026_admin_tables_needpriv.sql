-- Die Admin-Tabellen listen Benutzer, Personen und Gruppen aller Bereiche. Wie die Formulare,
-- auf die sie verlinken (UserEditForm, PersonEditForm, UsergroupEditForm), nur mit group_admin;
-- die Prozessoren prüfen das zusätzlich selbst (lib/adminTable.js). GroupsAdminTable hat es schon.
-- Wiederholbar.
UPDATE infoserver.is_processors SET needpriv = 'group_admin'
 WHERE processor IN ('UsersAdminTable', 'PersonsAdminTable', 'PeergroupsAdminTable', 'GroupsAdminTable')
   AND needpriv IS DISTINCT FROM 'group_admin';
