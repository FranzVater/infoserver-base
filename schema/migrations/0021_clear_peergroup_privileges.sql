-- PeerGroups vergeben keine Privilegien: lib/session.js sammelt nur die Privilegien des
-- Benutzers und seiner Benutzergruppen, PeergroupEditForm legt PeerGroups ohne
-- Privilegien an und ändert sie nie. Übrig gebliebene Einträge wirkten deshalb nicht,
-- wurden aber von MyPrivileges angezeigt. Privilegien gehören an Benutzer oder Benutzergruppen.
UPDATE infoserver.is_peergroups SET privileges = '{}'
 WHERE cardinality(COALESCE(privileges, '{}')) > 0;
