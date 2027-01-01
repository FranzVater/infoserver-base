-- Titel der Verwaltungsseiten: sie stehen jetzt als Überschrift auf den Seiten (#[DocTitle]#).
-- Nur leere oder unveränderte Titel werden ersetzt.
UPDATE infoserver.is_docs SET title = 'Bücher'
 WHERE path = 'works/de/portal.admin.books' AND (coalesce(title, '') = '' OR title IN ('Bücher'));
UPDATE infoserver.is_docs SET title = 'Books'
 WHERE path = 'works/en/portal.admin.books' AND (coalesce(title, '') = '' OR title IN ('Bücher'));
UPDATE infoserver.is_docs SET title = 'Comlog'
 WHERE path = 'works/de/portal.admin.comlogs' AND (coalesce(title, '') = '' OR title IN ('Comlog'));
UPDATE infoserver.is_docs SET title = 'Comlog'
 WHERE path = 'works/en/portal.admin.comlogs' AND (coalesce(title, '') = '' OR title IN ('Comlog'));
UPDATE infoserver.is_docs SET title = 'Konfiguration'
 WHERE path = 'works/de/portal.admin.config' AND (coalesce(title, '') = '' OR title IN ('Konfiguration'));
UPDATE infoserver.is_docs SET title = 'Configuration'
 WHERE path = 'works/en/portal.admin.config' AND (coalesce(title, '') = '' OR title IN ('Konfiguration'));
UPDATE infoserver.is_docs SET title = 'Länder'
 WHERE path = 'works/de/portal.admin.countries' AND (coalesce(title, '') = '' OR title IN ('Länder'));
UPDATE infoserver.is_docs SET title = 'Countries'
 WHERE path = 'works/en/portal.admin.countries' AND (coalesce(title, '') = '' OR title IN ('Länder'));
UPDATE infoserver.is_docs SET title = 'Dashboard'
 WHERE path = 'works/de/portal.admin.dashboard' AND (coalesce(title, '') = '' OR title IN ('Dashboard'));
UPDATE infoserver.is_docs SET title = 'Dashboard'
 WHERE path = 'works/en/portal.admin.dashboard' AND (coalesce(title, '') = '' OR title IN ('Dashboard'));
UPDATE infoserver.is_docs SET title = 'Docpaths'
 WHERE path = 'works/de/portal.admin.docpaths' AND (coalesce(title, '') = '' OR title IN ('Docpaths-Verwaltung', 'Docpaths'));
UPDATE infoserver.is_docs SET title = 'Docpaths'
 WHERE path = 'works/en/portal.admin.docpaths' AND (coalesce(title, '') = '' OR title IN ('Docpaths-Verwaltung', 'Docpaths'));
UPDATE infoserver.is_docs SET title = 'Doctypes'
 WHERE path = 'works/de/portal.admin.doctypes' AND (coalesce(title, '') = '' OR title IN ('Doctypes-Verwaltung', 'Doctypes'));
UPDATE infoserver.is_docs SET title = 'Doctypes'
 WHERE path = 'works/en/portal.admin.doctypes' AND (coalesce(title, '') = '' OR title IN ('Doctypes-Verwaltung', 'Doctypes'));
UPDATE infoserver.is_docs SET title = 'Portalverwaltung'
 WHERE path = 'works/de/portal.admin.index' AND (coalesce(title, '') = '' OR title IN ('Portalverwaltung Indexseite', 'Portalverwaltung'));
UPDATE infoserver.is_docs SET title = 'Portal administration'
 WHERE path = 'works/en/portal.admin.index' AND (coalesce(title, '') = '' OR title IN ('Portalverwaltung Indexseite', 'Portalverwaltung'));
UPDATE infoserver.is_docs SET title = 'Lokale Kopien von Basis-Seiten'
 WHERE path = 'works/de/portal.admin.localcopies' AND (coalesce(title, '') = '' OR title IN ('Lokale Kopien von Basis-Seiten'));
UPDATE infoserver.is_docs SET title = 'Local copies of base pages'
 WHERE path = 'works/en/portal.admin.localcopies' AND (coalesce(title, '') = '' OR title IN ('Lokale Kopien von Basis-Seiten'));
UPDATE infoserver.is_docs SET title = 'Mailinglisten'
 WHERE path = 'works/de/portal.admin.mailings' AND (coalesce(title, '') = '' OR title IN ('Mailinglisten'));
UPDATE infoserver.is_docs SET title = 'Mailing lists'
 WHERE path = 'works/en/portal.admin.mailings' AND (coalesce(title, '') = '' OR title IN ('Mailinglisten'));
UPDATE infoserver.is_docs SET title = 'Mail-Vorlagen bearbeiten'
 WHERE path = 'works/de/portal.admin.mailtemplates' AND (coalesce(title, '') = '' OR title IN ('Mail-Vorlagen bearbeiten'));
UPDATE infoserver.is_docs SET title = 'Edit mail templates'
 WHERE path = 'works/en/portal.admin.mailtemplates' AND (coalesce(title, '') = '' OR title IN ('Mail-Vorlagen bearbeiten'));
UPDATE infoserver.is_docs SET title = 'Nextcloud Shares einbinden'
 WHERE path = 'works/de/portal.admin.nc-shares' AND (coalesce(title, '') = '' OR title IN ('Nextcloud Shares einbinden'));
UPDATE infoserver.is_docs SET title = 'Mount Nextcloud shares'
 WHERE path = 'works/en/portal.admin.nc-shares' AND (coalesce(title, '') = '' OR title IN ('Nextcloud Shares einbinden'));
UPDATE infoserver.is_docs SET title = 'Organisationen'
 WHERE path = 'works/de/portal.admin.ou' AND (coalesce(title, '') = '' OR title IN ('Organisationen'));
UPDATE infoserver.is_docs SET title = 'Organisations'
 WHERE path = 'works/en/portal.admin.ou' AND (coalesce(title, '') = '' OR title IN ('Organisationen'));
UPDATE infoserver.is_docs SET title = 'Organisation bearbeiten'
 WHERE path = 'works/de/portal.admin.ou.edit' AND (coalesce(title, '') = '' OR title IN ('Organisation bearbeiten'));
UPDATE infoserver.is_docs SET title = 'Edit organisation'
 WHERE path = 'works/en/portal.admin.ou.edit' AND (coalesce(title, '') = '' OR title IN ('Organisation bearbeiten'));
UPDATE infoserver.is_docs SET title = 'Dokumente verwalten'
 WHERE path = 'works/de/portal.admin.pages' AND (coalesce(title, '') = '' OR title IN ('Einstellung der Seiten-Eigenschaften', 'Dokumente verwalten'));
UPDATE infoserver.is_docs SET title = 'Manage documents'
 WHERE path = 'works/en/portal.admin.pages' AND (coalesce(title, '') = '' OR title IN ('Einstellung der Seiten-Eigenschaften', 'Dokumente verwalten'));
UPDATE infoserver.is_docs SET title = 'Seiten verwalten'
 WHERE path = 'works/de/portal.admin.pagesadmin' AND (coalesce(title, '') = '' OR title IN ('Seiten verwalten'));
UPDATE infoserver.is_docs SET title = 'Manage pages'
 WHERE path = 'works/en/portal.admin.pagesadmin' AND (coalesce(title, '') = '' OR title IN ('Seiten verwalten'));
UPDATE infoserver.is_docs SET title = 'Seiten-Templates bearbeiten'
 WHERE path = 'works/de/portal.admin.pagetemplates' AND (coalesce(title, '') = '' OR title IN ('Seiten-Templates bearbeiten'));
UPDATE infoserver.is_docs SET title = 'Edit page templates'
 WHERE path = 'works/en/portal.admin.pagetemplates' AND (coalesce(title, '') = '' OR title IN ('Seiten-Templates bearbeiten'));
UPDATE infoserver.is_docs SET title = 'PDF-Vorlagen bearbeiten'
 WHERE path = 'works/de/portal.admin.pdftemplates' AND (coalesce(title, '') = '' OR title IN ('PDF-Vorlagen bearbeiten'));
UPDATE infoserver.is_docs SET title = 'Edit PDF templates'
 WHERE path = 'works/en/portal.admin.pdftemplates' AND (coalesce(title, '') = '' OR title IN ('PDF-Vorlagen bearbeiten'));
UPDATE infoserver.is_docs SET title = 'Interessengruppen'
 WHERE path = 'works/de/portal.admin.peergroups' AND (coalesce(title, '') = '' OR title IN ('Portalverwaltung: Interessengruppen', 'Interessengruppen'));
UPDATE infoserver.is_docs SET title = 'Interest groups'
 WHERE path = 'works/en/portal.admin.peergroups' AND (coalesce(title, '') = '' OR title IN ('Portalverwaltung: Interessengruppen', 'Interessengruppen'));
UPDATE infoserver.is_docs SET title = 'Personen'
 WHERE path = 'works/de/portal.admin.persons' AND (coalesce(title, '') = '' OR title IN ('Personenverwaltung', 'Personen'));
UPDATE infoserver.is_docs SET title = 'Persons'
 WHERE path = 'works/en/portal.admin.persons' AND (coalesce(title, '') = '' OR title IN ('Personenverwaltung', 'Personen'));
UPDATE infoserver.is_docs SET title = 'Person bearbeiten'
 WHERE path = 'works/de/portal.admin.persons.edit' AND (coalesce(title, '') = '' OR title IN ('Portalverwaltung: Personen (edit)', 'Person bearbeiten'));
UPDATE infoserver.is_docs SET title = 'Edit person'
 WHERE path = 'works/en/portal.admin.persons.edit' AND (coalesce(title, '') = '' OR title IN ('Portalverwaltung: Personen (edit)', 'Person bearbeiten'));
UPDATE infoserver.is_docs SET title = 'Personenauswahl nach Tags – E-Mail'
 WHERE path = 'works/de/portal.admin.persons.mailto' AND (coalesce(title, '') = '' OR title IN ('Personenauswahl nach Tags – E-Mail'));
UPDATE infoserver.is_docs SET title = 'Person selection by tags – e-mail'
 WHERE path = 'works/en/portal.admin.persons.mailto' AND (coalesce(title, '') = '' OR title IN ('Personenauswahl nach Tags – E-Mail'));
UPDATE infoserver.is_docs SET title = 'Personenauswahl nach Tags'
 WHERE path = 'works/de/portal.admin.persons.select' AND (coalesce(title, '') = '' OR title IN ('Personenauswahl nach Tags'));
UPDATE infoserver.is_docs SET title = 'Person selection by tags'
 WHERE path = 'works/en/portal.admin.persons.select' AND (coalesce(title, '') = '' OR title IN ('Personenauswahl nach Tags'));
UPDATE infoserver.is_docs SET title = 'Privilegien'
 WHERE path = 'works/de/portal.admin.privileges' AND (coalesce(title, '') = '' OR title IN ('Privilegienverwaltung', 'Privilegien'));
UPDATE infoserver.is_docs SET title = 'Privileges'
 WHERE path = 'works/en/portal.admin.privileges' AND (coalesce(title, '') = '' OR title IN ('Privilegienverwaltung', 'Privilegien'));
UPDATE infoserver.is_docs SET title = 'Prozessor-Katalog'
 WHERE path = 'works/de/portal.admin.procdocs' AND (coalesce(title, '') = '' OR title IN ('Prozessor-Katalog'));
UPDATE infoserver.is_docs SET title = 'Processor catalogue'
 WHERE path = 'works/en/portal.admin.procdocs' AND (coalesce(title, '') = '' OR title IN ('Prozessor-Katalog'));
UPDATE infoserver.is_docs SET title = 'Prozessoren-Privilegien'
 WHERE path = 'works/de/portal.admin.processors' AND (coalesce(title, '') = '' OR title IN ('Prozessoren-Privilegien'));
UPDATE infoserver.is_docs SET title = 'Processor privileges'
 WHERE path = 'works/en/portal.admin.processors' AND (coalesce(title, '') = '' OR title IN ('Prozessoren-Privilegien'));
UPDATE infoserver.is_docs SET title = 'Sidekicks'
 WHERE path = 'works/de/portal.admin.sidekicks' AND (coalesce(title, '') = '' OR title IN ('Sidekicks-Verwaltung', 'Sidekicks'));
UPDATE infoserver.is_docs SET title = 'Sidekicks'
 WHERE path = 'works/en/portal.admin.sidekicks' AND (coalesce(title, '') = '' OR title IN ('Sidekicks-Verwaltung', 'Sidekicks'));
UPDATE infoserver.is_docs SET title = 'Symbole / Auswahllisten'
 WHERE path = 'works/de/portal.admin.symbols' AND (coalesce(title, '') = '' OR title IN ('Symbole / Auswahllisten'));
UPDATE infoserver.is_docs SET title = 'Symbols / selection lists'
 WHERE path = 'works/en/portal.admin.symbols' AND (coalesce(title, '') = '' OR title IN ('Symbole / Auswahllisten'));
UPDATE infoserver.is_docs SET title = 'Tag-Katalog'
 WHERE path = 'works/de/portal.admin.tags' AND (coalesce(title, '') = '' OR title IN ('Tags anlegen und pflegen', 'Tag-Katalog'));
UPDATE infoserver.is_docs SET title = 'Tag catalogue'
 WHERE path = 'works/en/portal.admin.tags' AND (coalesce(title, '') = '' OR title IN ('Tags anlegen und pflegen', 'Tag-Katalog'));
UPDATE infoserver.is_docs SET title = 'Teasers'
 WHERE path = 'works/de/portal.admin.teasers' AND (coalesce(title, '') = '' OR title IN ('Teasers-Verwaltung', 'Teasers'));
UPDATE infoserver.is_docs SET title = 'Teasers'
 WHERE path = 'works/en/portal.admin.teasers' AND (coalesce(title, '') = '' OR title IN ('Teasers-Verwaltung', 'Teasers'));
UPDATE infoserver.is_docs SET title = 'Texte / Übersetzungen'
 WHERE path = 'works/de/portal.admin.texts' AND (coalesce(title, '') = '' OR title IN ('Texte / Übersetzungen'));
UPDATE infoserver.is_docs SET title = 'Texts / translations'
 WHERE path = 'works/en/portal.admin.texts' AND (coalesce(title, '') = '' OR title IN ('Texte / Übersetzungen'));
UPDATE infoserver.is_docs SET title = 'Arbeitsgruppen'
 WHERE path = 'works/de/portal.admin.usergroups' AND (coalesce(title, '') = '' OR title IN ('Gruppenverwaltung Portal-admins', 'Arbeitsgruppen'));
UPDATE infoserver.is_docs SET title = 'Working groups'
 WHERE path = 'works/en/portal.admin.usergroups' AND (coalesce(title, '') = '' OR title IN ('Gruppenverwaltung Portal-admins', 'Arbeitsgruppen'));
UPDATE infoserver.is_docs SET title = 'Benutzer'
 WHERE path = 'works/de/portal.admin.users' AND (coalesce(title, '') = '' OR title IN ('Portalverwaltung: Benutzer', 'Benutzer'));
UPDATE infoserver.is_docs SET title = 'Users'
 WHERE path = 'works/en/portal.admin.users' AND (coalesce(title, '') = '' OR title IN ('Portalverwaltung: Benutzer', 'Benutzer'));
UPDATE infoserver.is_docs SET title = 'Benutzer bearbeiten'
 WHERE path = 'works/de/portal.admin.users.edit' AND (coalesce(title, '') = '' OR title IN ('Portalverwaltung: Benutzer (edit)', 'Benutzer bearbeiten'));
UPDATE infoserver.is_docs SET title = 'Edit user'
 WHERE path = 'works/en/portal.admin.users.edit' AND (coalesce(title, '') = '' OR title IN ('Portalverwaltung: Benutzer (edit)', 'Benutzer bearbeiten'));
