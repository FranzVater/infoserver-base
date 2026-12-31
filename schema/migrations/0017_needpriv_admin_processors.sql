-- Processors, die Benutzer, Gruppen, Personen oder Seiten ändern und selbst keine
-- Rechte prüfen: Processor-Anweisungen kann jede Person mit Schreibrecht in eine
-- beliebige Wiki-Seite schreiben, deshalb muss lib/expand.js sie über needpriv sperren.
UPDATE infoserver.is_processors SET needpriv = 'group_admin'
 WHERE processor IN ('UserEditForm', 'UsergroupEditForm', 'PeergroupEditForm',
                     'PersonEditForm', 'MembersEditForm', 'SendMessageToUserForm')
   AND COALESCE(needpriv, '') = '';
UPDATE infoserver.is_processors SET needpriv = 'content_admin'
 WHERE processor = 'DocAdminForm'
   AND COALESCE(needpriv, '') = '';
