# CLAUDE.md — infoserver-base

Projektdokumentation für Claude Code. Hier stehen nicht-offensichtliche Verhaltensweisen,
bekannte Probleme und Architektur-Details die nicht direkt aus dem Code erkennbar sind.

---

## Projektübersicht

Infoserver ist ein Community-Portal-Framework, entwickelt von Franz Vater (FranzVater@videt.de).
Sprache: **Node.js (JavaScript)**. Lizenz: Apache 2.0 (ab 2010).

Eine Infoserver-Instanz hat einen Namen wie "coop.ibv" oder "coop.zfs".

Das Projekt besteht aus 2 Ebenen:

- **Lower Layer**: `infoserver-base` — gemeinsam für alle Infoserver-Instanzen (dieser Ordner)
- **Upper Layer**: `{Instanz}` (z.B. `coop.zfs`) — instanzspezifisch und vollständig

Skins (`skin.site`) und site-Docs einer neuen Instanz kommen aus dem Repo
`../infoserver-instance-template` (`new_instance.sh`), nicht aus diesem Ordner. Hier liegen nur Docs, die
Instanzen per Symlink teilen (Verwaltungsseiten `portal.admin.*`, Handbücher, `material.icons`) sowie
`skin.multishow` u.a. Zur Laufzeit liest der Server Skins/Templates ausschließlich aus dem Workbase der
Instanz (`{Instanz}/works/content/`); es gibt keinen Fallback. Fehlende Dateien sind ein Fehler: 404 bzw.
Warnung `skin template not found`.

**Corporate Design und Schriften**: Farben und Schriften einer Instanz stehen in
`skin.site/skin/corporate.css` der Instanz, die Webfonts dazu in `skin.site/fonts/` (eingebunden mit
`@import url(../fonts/…)`). Lizenzierte Schriften gehören **nur in die Instanz**, nie nach infoserver-base
oder in die Vorlage; dort liegen ausschließlich frei lizenzierte Schriften (Source Sans Pro, SIL OFL).

**TinyMCE** (Editor für Protokolle, Comlogs, Vorgänge, Diskussionen) ist eine npm-Abhängigkeit von
infoserver-node (GPL-2.0-or-later, daher nicht in diesem Repo); Instanzen verlinken
`works/public/js/tinymce` auf `../../../../infoserver-node/node_modules/tinymce`.

Basis-Verzeichnis: `/home/portal/`

Datenbankschema (`schema/`):
- `base.sql`: Struktur der Kerntabellen und Views (`infoserver.is_*`), ohne Daten. Erzeugt mit
  `schema/dump_base.sh` aus der Datenbank einer Instanz; nicht von Hand bearbeiten.
- `migrations/NNNN_*.sql`: jede Schema- oder Grunddatenänderung als neue Migration, wiederholbar
  (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`, …). Anwenden mit `schema/migrate.sh` aus dem
  Instanzverzeichnis; es wendet danach die Migrationen der Module aus `modules.json` an
  (eingetragen als `<modul>/NNNN_*.sql`). Nach einer neuen Migration `dump_base.sh` laufen lassen.
- `seed.sql`: Grunddaten für neue Instanzen (Prozessoren, Privilegien, Texte, Doctypes, Skins,
  Symbole, Standardgruppen 2 und 2005000, is_docs der Base-Seiten), wiederholbar. Keine PeerGroups.
  Erzeugt mit `schema/dump_seed.py` aus einer Instanz; schreibt auch `seed.sql` jedes Moduls.
  Rechte auf andere Gruppen gehen dabei an 2005000; UUIDs werden beim Einspielen neu vergeben.
- `create_admin.sh <login> <Vorname> <Nachname> [<email>]`: erstes Admin-Konto (Mitglied 2005000).
- Neue Instanz: `base.sql`, `seed.sql`, Module (`install.sh`: `install.sql` + `seed.sql`),
  `{Instanz}/schema/instance.sql`, `migrate.sh`, `create_admin.sh`.
- Modultabellen (`bb_*`, die Event-Tabellen `is_events` usw.) stehen im Modul (`schema/install.sql`,
  `schema/seed.sql`, `schema/migrations/`; `dump_base.sh` lässt die Tabellen aus `module.json`
  „tables“ der Module in `modules.json` weg), instanzeigene Tabellen in `{Instanz}/schema/instance.sql`.

Die Terminverwaltung (Termine, Orte, Listenvorlagen, iCal-Export, Veröffentlichung) ist kein Teil von
infoserver-base, sondern das Modul `../infoserver-mod-events/`, ebenso die Bibliothek (Medienliste,
Titel, ISBN-Suche bei der DNB) als `../infoserver-mod-biblio/`; deren Medienliste nutzt `SQL2Table` aus base.
Die Mitgliederverwaltung einer Genossenschaft (Tabellen `members`, `memberstatus`, Seiten
`portal.admin.members` und `.edit`, Abfrage `Mitglieder`) ist das Modul `../infoserver-mod-members/`.

---

## Verzeichnisstruktur

| Verzeichnis | Zweck |
|---|---|
| `lib/` | Shared Libraries (db, session, expand, texts, processorPrivs, …) |
| `processors/` | Prozessoren — JS-Module, je eine `export default async function` |
| `routes/` | HTTP-Routen des Servers, je Bereich eine Datei; registrieren sich beim Import auf `lib/app.js` (Helfer: `lib/http.js`, `lib/fileAccess.js`) |
| `works/content/de/` | Deutsche Inhaltsseiten (HTML-Fragmente) |
| `works/public/` | Statische öffentliche Dateien (JS, Bilder, Schriften); Instanzen verlinken die Unterordner |
| `devel/` | nicht mehr hier: Entwicklungsnotizen liegen im lokalen Repo `../infoserver-docs-intern/devel/` |

Der HTTP-Server selbst liegt in `../infoserver-node/` und verlinkt `lib/`, `ct/`, `processors/` und `routes/` hierher.

**Module** (z.B. `../infoserver-mod-buchhaltung/`) legen mit ihrem `install.sh` Symlinks in
`processors/`, `lib/ajax/` und `lib/routes/` an. Diese Links gehören nicht zu infoserver-base und
stehen in `.gitignore`; was ein Modul mitbringt, steht in seiner `module.json`
(`processors`, `ajax`, `routes`). infoserver-node lädt beim Start jede Datei in `lib/routes/`
und ruft ihren Default-Export `(app, { ajaxGate, getSession })` auf; ohne Module startet der
Server ohne diese Routen.

---

## Tech-Stack

- **HTTP-Server**: Fastify (Node.js), Port **3001** intern
- **Datenbank**: PostgreSQL `localhost:5432`, db=`infoserver`, user=`infoserver`
- **Template-Engine**: Eigene JS-Prozessoren (`#[FunctionName arg]#`-Syntax), `lib/expand.js`
- **Reverse Proxy**: Apache auf Port 443 (HTTPS) → Node.js Port 3001
- **Mail**: SMTP via Strato (smtp.strato.de:587)

---

## Server-Betrieb

```sh
sudo systemctl restart infoserver-node   # Neustart
sudo systemctl status infoserver-node    # Status
```

Logs: `journalctl -u infoserver-node -f`

Volltext-Crawler: `infoserver-crawler.timer` startet `infoserver-crawler.service` alle 30 Minuten
(`tools/crawler.js` als `portal`). Unit-Dateien, Einrichtung und Optionen:
`works/content/de/manual.admin.infoserver/search.html`, Abschnitt „Systemd-Timer“.
```sh
systemctl list-timers infoserver-crawler.timer   # nächster Lauf
journalctl -u infoserver-crawler -n 20           # Ergebniszeilen der letzten Läufe
```

**Nach jeder Dateiänderung**: `chown portal:www-data <datei>`

**Wichtig**: Prozessor-Module werden beim Start gecacht (`lib/expand.js → procCache`).
Code-Änderungen an Prozessoren erfordern einen Server-Neustart.

---

## Request-Verarbeitung

URL-Format: `/coop/works/{lang}/wikipage/{docdir}/{docfile}`

Der Server (`infoserver-node/server.js`) baut ein `ctx`-Objekt:

| Feld | Inhalt |
|---|---|
| `ctx.lang` | Sprache (z.B. `de`) |
| `ctx.docdir` | Dokumentverzeichnis (z.B. `portal.admin.index`) |
| `ctx.docfile` | Dateiname (z.B. `_wiki.html`) |
| `ctx.url` | Vollständige URL inkl. Query-String |
| `ctx.params` | Query- + Body-Parameter als flaches Objekt |
| `ctx.session` | Session-Objekt (userid, fullname, groups[], privileges[], …) |
| `ctx.sid` | Session-ID (String) |
| `ctx.permissions` | Zugriffsmaske aus `is_docs` (Bitmask) |
| `ctx.skin` | Aktives Skin (z.B. `skin.site`) |
| `ctx.fragments` | Slot-Inhalte für `>SlotName`-Umleitungen |

Access-Check via `ct/wikipage.js → checkAccess()`:
- `nosession` → Redirect auf Login
- `nopermission` → Redirect auf Fehlerseite
- Zahl → `ctx.permissions` Bitmask

---

## Authentifizierung & Sessions

- Session-Cookie: `SID`
- Tabelle `is_sessions`: sid, userid, fullname, groups (space-sep), privileges (space-sep), expires_at
- SESSION_TTL: 86400 s (24 h), wird bei jedem Request verlängert
- `ctx.session.groups` — alle Gruppen-IDs des Users (eigene + UG + PG + 1 + 2)
- `ctx.session.privileges` — aggregiert aus User + allen Mitgliedsgruppen
- `is_docs`-Tabelle: Zugriffskontrolle pro Dokument
  - `path` = `works/de/<docname>` (kein processing-Segment!)
  - Spalten: `audience, contribute, upload, owner, publisher, observer` (BigInt)
- ID-Ranges: User 1000–1999999 | Usergroup 2005000–2999999 | Peergroup 3000000–3999999
- Seiten **nicht** in `is_docs` → `nopermission`

### Session Memory (prozessübergreifender State)
```javascript
import { sessionMemorySet, sessionMemoryGet, sessionMemoryDelete } from '../lib/session.js';
// Werte werden als String gespeichert → JSON.stringify/parse für Objekte nötig
```

---

## Template-System

### Komponenten
- **Nutzdateien**: `works/content/{lang}/{docdir}/{datei}.html` — HTML-Fragment ohne Header
  - Default-Dateiname: `_wiki.html`
- **Page-Templates**: in `{Instanz}/works/content/{lang}/skin.*/skin/pt_*.html` (Vorlagen in `infoserver-base/works/content/{lang}/skin.*`)
- **Stylesheets/Assets**: ebenfalls in skin-Ordnern
- **Content-Templates**: `infoserver-node/ct/*.js` — steuern den Ablauf (wikipage.js, sitepage.js)

### Ablauf
1. Server wählt Content-Template (aus `docsxml` oder `is_docs`)
2. Content-Template lädt Page-Template + Nutzdatei
3. `#[Content]#` im Page-Template wird durch Nutzdatei-Inhalt ersetzt
4. `expandCommands(html, ctx)` ersetzt alle `#[Processor args]#` Platzhalter
5. Prozessor-Output kann in Slots umgeleitet werden: `#[Processor>SlotName args]#`

### Prozessoren
- Datei: `processors/Name.js`
- Signatur: `export default async function Name(ctx, argsStr) { ... }`
- `argsStr` enthält den Argument-String aus `#[Name -x 1 -y 2]#`
- Parameter parsen: `import { parseArgs } from '../lib/parseArgs.js'`
- HTML escapen: `import { esc } from '../lib/formHelper.js'`
- Privilege-Gating: `is_processors`-Tabelle, gecacht in `lib/processorPrivs.js`
- Argumente sind nicht vertrauenswürdig: Seiteninhalt darf jeder mit Schreibrecht setzen, auch ein
  schreibender Freigabelink (Bits 13, ohne Session). Prozessoren, die Daten über die Seite hinaus zeigen,
  prüfen ein Privileg selbst im Code; kein SQL aus Argumenten (Spalten per Whitelist, Werte als `$n`),
  siehe `lib/adminTable.js`. Dateien direkt im Doc-Ordner werden als Seite ausgeführt: Anlegen über
  `/node/files/*` nur mit Schreibrecht (`pageFileDenied` in `lib/fileAccess.js`), Upload-Recht (8)
  allein nur in Unterordnern.

### Processor: Variable
`#[Variable -id xyz]#` — fügt Variable aus Kontext-Datei ein.
Kontext-Datei: `works/content/{lang}/{docdir}/context.ini` oder `context.{name}/context.ini`.
Kontext wählbar per URL-Parameter `context=name`.

### Bücher
Geordnete Kollektionen von HTML-Dateien. Struktur in `<docdir>/_toc.txt` (siehe `lib/bookToc.js`, Handbuch `manual.admin.infoserver/books.html`).

---

## Wichtige Libraries

### lib/db.js
```javascript
import { query, queryOne } from '../lib/db.js';
// query() → Array of rows
// queryOne() → erste Zeile oder null
```

### lib/texts.js
```javascript
import { t, loadTexts } from '../lib/texts.js';
// t(symbol, lang, fallback) — synchron, aus Cache
// loadTexts() — async, lädt is_texts neu
```

### lib/processorPrivs.js
```javascript
import { loadProcessorPrivs } from '../lib/processorPrivs.js';
// Cache für is_processors.needpriv
// Wird bei Server-Start und via Server_ReloadTexts geladen
```

### lib/parseArgs.js
```javascript
import { parseArgs } from '../lib/parseArgs.js';
const opts = parseArgs(argsStr, ctx.params ?? {});
// $(urlparam) und @urlparam in einem Wert werden durch ctx.params[urlparam] ersetzt, erst nach dem
// Zerlegen: ein URL-Wert bleibt genau ein Wert, er fügt nie Argumente hinzu. Er ist trotzdem
// Benutzereingabe: in HTML nur mit esc(), in SQL nur als $n.
```
- `URLParameter` / `URLParameterText` geben den URL-Wert HTML-escaped aus; `?context=` (lib/context.js)
  nimmt nur einen einfachen Namen (`[\w.-]+`), keinen Pfad.

### lib/config.js
```javascript
import { config } from '../lib/config.js';
// config.instanceDir, config.workbase, config.noauthToken, …
// Liest aus siteadmin/config/server.ini — enthält Passwörter, in .gitignore
```
- `config.pWSalt` (siteadmin/config/instance) nur für Passwort-Hashes; ohne gültigen PWSalt startet der Server nicht.
- `config.serverSecret` (siteadmin/config/server_secret, beim ersten Start erzeugt, oder server.ini
  `[Auth] ServerSecret`): Schlüssel für `/node/imgserve`-Signaturen, WOPI-Dokument-IDs (`lib/http.js`)
  und die verschlüsselten Freigabelinks (`lib/fileAccess.js`). Nie aus PWSalt ableiten, keine Fallback-Werte.
- `config.superPass`: nur mit server.ini `[Auth] SuperPass=on`, dann bei jedem Start zufällig in
  `tmp/superpass`; nie ein fester Wert. Jede Anmeldung damit: Journal (`reftype 'auth'`,
  `eventtype 'superpass_login'`) und WARN im Log (`routes/auth.js`).

---

## Bekannte Fallstricke

### is_docs path-Format
`path = 'works/de/<docname>'` — **kein** processing-Segment (`wikipage` o.ä.).

### sessionMemorySet speichert als String
`sessionMemorySet(sid, key, value)` ruft intern `String(value)` auf.
Objekte/Arrays müssen vor dem Speichern `JSON.stringify()`'t werden.

### Prozessor-Cache
`lib/expand.js` cached Prozessor-Module im Speicher. Nach Code-Änderungen: Server neu starten.

### is_docs uuid immer setzen
Jeder `INSERT INTO is_docs` muss `uuid = gen_random_uuid()` enthalten.

### Datei-Ownership
Nach jeder Dateiänderung: `chown portal:www-data <datei>`

### Datenbank-Zugriff (CLI)
Passwort steht in `{Instanz}/siteadmin/config/server.ini` unter `[PortalDatabase]` (nicht in Git, nicht hier duplizieren):
```sh
PGPASSWORD="$(awk '/^\[PortalDatabase\]/{f=1;next} /^\[/{f=0} f && /^password=/{print substr($0,10)}' ../coop.zfs/siteadmin/config/server.ini)" \
   psql -h localhost -U infoserver -d infoserver
```

---

## Anleitungen für Claude Code

- `docs/bereinigung-instanz.md` — Inhalte einer Instanz bereinigen: verwaiste Seiten, Skins/Vorlagen/CSS, Grafiken auf Lucide, Verwaltungsseiten aus der Base

## Manuals

Infoserver-Dokumente die das Framework beschreiben (teils als Bücher):
- `manual.admin.infoserver` (Seiten) mit den Büchern `manual.admin.infoserver.book`,
  `manual.devel.infoserver.book`, `manual.user.infoserver.book`
- `manual.admin.multishow`, `manual.admin.photostock`, `manual.admin.tcl_mqtt_logger`

Instanzbezogene und interne Handbücher (andere Instanzen, Homeserver, Infrastruktur, früher
`manual.admin.infoserver.intern`) liegen im privaten Repo `infoserver-docs-intern`, nicht hier.

---

## Logging

`MSG`, `WARN`, `ERROR`, `FATAL` — alle nach stdout mit Timestamp.
