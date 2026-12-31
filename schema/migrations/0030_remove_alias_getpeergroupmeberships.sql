-- Alias GetPeerGroupMeberships (Schreibfehler) entfernt; Seiten rufen GetPeerGroupMemberships auf.
DELETE FROM infoserver.is_processors WHERE processor = 'GetPeerGroupMeberships';
