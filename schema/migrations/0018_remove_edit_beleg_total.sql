-- edit_beleg_total entfällt: bezahlte/gebuchte Belege ändern und löschen regelt jetzt
-- beleg_edit (lib/ajax/belege.js im Buchhaltungsmodul). Wer edit_beleg_total hatte,
-- bekommt beleg_edit, damit niemand Rechte verliert.
UPDATE infoserver.is_users      SET privileges = array_append(privileges, 'beleg_edit')
 WHERE 'edit_beleg_total' = ANY(privileges::text[]) AND NOT 'beleg_edit' = ANY(privileges::text[]);
UPDATE infoserver.is_usergroups SET privileges = array_append(privileges, 'beleg_edit')
 WHERE 'edit_beleg_total' = ANY(privileges::text[]) AND NOT 'beleg_edit' = ANY(privileges::text[]);
UPDATE infoserver.is_peergroups SET privileges = array_append(privileges, 'beleg_edit')
 WHERE 'edit_beleg_total' = ANY(privileges::text[]) AND NOT 'beleg_edit' = ANY(privileges::text[]);
UPDATE infoserver.is_users      SET privileges = array_remove(privileges, 'edit_beleg_total');
UPDATE infoserver.is_usergroups SET privileges = array_remove(privileges, 'edit_beleg_total');
UPDATE infoserver.is_peergroups SET privileges = array_remove(privileges, 'edit_beleg_total');
DELETE FROM infoserver.is_privileges WHERE name = 'edit_beleg_total';
