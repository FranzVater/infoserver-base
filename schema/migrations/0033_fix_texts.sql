-- Korrekturen in is_texts: doppelt kodierte Umlaute, vertauschte Spaltentitel der Personenliste,
-- fremder Portalname in mail_originator. Selbst geänderte Texte bleiben unverändert.
UPDATE infoserver.is_texts SET text = 'Vertragsnummer o.ä.'
 WHERE symbol = 'help_contract_contract' AND language = 'de' AND text LIKE '%Ã%';
UPDATE infoserver.is_texts SET text = 'Der Spitzname soll für sich sprechen und die Funktion der Gruppe bezeichnen. Er darf beliebig gebildet werden.'
 WHERE symbol = 'help_groupedit_nickname' AND language = 'de' AND text LIKE '%Ã%';
UPDATE infoserver.is_texts SET text = 'Jetzt abschicken falls alle Angaben vollständig?'
 WHERE symbol = 'mail_ask_send' AND language = 'de' AND text LIKE '%Ã%';
UPDATE infoserver.is_texts SET text = '<p>Soll der/die BenutzerIn <strong>%DISPLAYNAME%</strong> wirklich gelöscht werden?</p><p>Die Aktion kann nicht rückgängig gemacht werden!</p><p>Trotzdem löschen?</p>'
 WHERE symbol = 'useredit_confirm' AND language = 'de' AND text LIKE '%Ã%';
UPDATE infoserver.is_texts SET text = 'Vorname'
 WHERE symbol = 'personsadm_col_firstname' AND language = 'de' AND text = 'Name';
UPDATE infoserver.is_texts SET text = 'Nachname'
 WHERE symbol = 'personsadm_col_name' AND language = 'de' AND text = 'Vorname';
UPDATE infoserver.is_texts SET text = 'Infoserver'
 WHERE symbol = 'mail_originator' AND language = 'de' AND text = 'WohnSinn-Portal';
UPDATE infoserver.is_texts SET text = 'Infoserver'
 WHERE symbol = 'mail_originator' AND language = 'en' AND text = 'WohnSinn-Portal';
