# Anleitung: Inhalte einer Instanz bereinigen

Für Claude Code auf einer Infoserver-Instanz (z.B. `coop.ibv`).
Grundlage ist die Bereinigung von `coop.zfs` im Dezember 2026: Seiten von 325 auf 198,
Skins von 4 auf 3, Grafiken auf Lucide-Icons vereinheitlicht, allgemeine Verwaltungsseiten in die Base verschoben.

Die Anleitung beschreibt das **Vorgehen und die Prüfungen**, keine fertige Löschliste.
Jede Instanz hat eigene Seiten. Was in `coop.zfs` gelöscht wurde, ist kein Grund, es anderswo zu löschen.

---

## 0. Spielregeln

- **Nichts löschen ohne Freigabe.** Erst analysieren und dem Admin eine Liste vorlegen, dann gruppenweise auf Zuruf löschen.
  DB-Änderungen und Löschungen immer einzeln bestätigen lassen.
- **Vor jedem Löschen sichern:**
  - Ordner: `tar czf /home/portal/backup_<was>_<instanz>_<datum>.tar.gz -C works/content/de <ordner…>`
  - DB-Zeilen: vorher als CSV exportieren (`\copy (select * from is_docs where …) to '…csv' csv header`)
  - Sicherungspfade im Bericht nennen.
- **Symlinks:** Ist ein Doc-Ordner ein Symlink auf `infoserver-base`, nur den Link entfernen (`rm <link>`, nie `rm -r <link>/`).
  Das Ziel in der Base gehört allen Instanzen.
- **Zeilenenden:** Viele Seiten haben CRLF. Dateien binär bzw. mit `newline=''` lesen und schreiben, oder mit `sed`.
  Ein Python-Skript im Textmodus macht aus CRLF stillschweigend LF; im Diff erscheint dann jede Zeile als geändert.
  Nach dem Bearbeiten `git diff --stat` auf Plausibilität prüfen.
- **Nach jeder Dateiänderung** `chown portal:www-data` (bei Symlinks `chown -h`).
- **Git:** Unter `works/` ist nur wenig versioniert (siehe Handbuch `manual.admin.infoserver/works_versionierung.html`).
  - Versionierte Dateien mit `git rm` löschen.
  - Dateien, die unter eine Ignorier-Regel fallen, aber versioniert sind: `git add -u <pfad>`.
  - Symlinks auf die Base: `git add -f <link>` (die Ausnahmeregeln in `.gitignore` gelten nur für Ordner).
  - Committen und pushen nur auf Anweisung; „committe“ heißt nicht „pushe“.
- **Base vor Instanz committen**, wenn Symlinks auf neue Base-Ordner zeigen.

---

## 1. Bestandsaufnahme: welche Seiten sind erreichbar?

Ein „Doc“ ist ein Ordner unter `works/content/de/` **oder** eine Zeile in `is_docs` mit `path = 'works/de/<name>'`.
Beides muss zusammenpassen: Ohne `is_docs`-Zeile meldet die Rechteprüfung „keine Berechtigung“, auch wenn der Ordner existiert und verlinkt ist.

### Inventar

- Ordner: `ls works/content/de` (Symlinks markieren, tote Symlinks gesondert ausgeben)
- DB: `select substr(path, 10), doctype, title, publisher, audience, skin, pagetemplate, istemplate from is_docs where path like 'works/de/%'`

### Werkzeug

`tools/orphan_docs.js` erledigt Inventar, Linksuche, Gruppeneinteilung und Bericht mit Fundstellen. Es ändert nichts.

```sh
cd /home/portal/infoserver-node
sudo -u portal node --preserve-symlinks ../infoserver-base/tools/orphan_docs.js \
     --out /home/portal/verwaiste_seiten_<instanz>.txt [--json <datei>] [--lang de] [--exclude-table <tabelle>]
```

Die Instanz kommt aus `instance.conf` im Server-Verzeichnis. Die folgenden Regeln setzt das Werkzeug um;
sie sind wichtig, um den Bericht richtig zu lesen oder das Werkzeug anzupassen.

### Links finden

- **Als Link zählt** ein Doc-Name als Pfadsegment oder in Anführungszeichen:
  `/NAME/`, `"NAME"`, `'../NAME/_wiki.html'`; in Buch-Strukturen (`_toc.txt`) Kapitelzeilen `  NAME/datei.html | Titel`. Regex etwa `(?<=[/"'(])([A-Za-z0-9_][A-Za-z0-9_.\-]*)(?=/|["'\s?#)]|$)`,
  Treffer nur, wenn der Name im Inventar steht.
  Ein erster Versuch mit `/de/(\S+)` hat Pfade verschluckt und gültige Links übersehen.
- **HTML-Kommentare** vor der Suche entfernen; auskommentierte Links zählen nicht.
- **Symlinks folgen** (`os.walk(..., followlinks=True)`, bzw. `grep -R` statt `grep -r`).
  Ein `grep -r` hat in coop.zfs die Seite `portal.admin.members` übersehen und zu einer falschen Aussage geführt.
- Ordner `files/`, `cloud/`, `photos/`, `thumbs/`, `node_modules/` beim Durchsuchen überspringen (Nutzdaten, sehr groß).
- **Startpunkte (immer erreichbar):** `site`, alle `group.*` (Gruppenlisten), alle `user.*` („Meine Startseite“),
  und jedes Doc, das in Code oder DB genannt wird:
  - Code: `infoserver-base/lib`, `processors`, `infoserver-node/server.js`, ggf. `infoserver-mod-buchhaltung`, `siteadmin/config`
  - DB: alle Tabellen außer `is_docs`, `is_sessions`, `is_search_index` (enthält Text gelöschter Seiten) und Journal/Log-Tabellen nach Links durchsuchen.
  - `is_docs.skin` macht einen Skin erreichbar.
- **Automatische Listen** (keine festen Links, aber sichtbar):
  - Gruppenseiten listen Docs ihrer Gruppen mit `LinkCoopDocs`, und zwar nur die dort per `-select` und `-doctypes`
    abgefragten Rechtespalten und Doctypes (in coop.zfs: `ablage`, `cloud`).
  - `WikiIndex` listet nach `-pattern` (LIKE auf `is_docs.path`) und/oder `-publisher` (Gruppen-IDs) und `-doctype`.
    Gruppenseiten zeigen so mit `#[WikiIndex -publisher $(groups) -doctype info]#` die Infoseiten ihrer Gruppe
    (`-publisher` und `-doctype` gibt es erst seit Dezember 2026; vorher gaben diese Aufrufe nichts aus).
  - Ein Muster, das einen Großteil aller Docs trifft (z.B. `-pattern "%"` auf `site/infoseiten.html`), ist eine Gesamtübersicht
    und zählt ebenfalls nicht, sonst wäre keine Seite je verwaist.
  - `MultiShowIndex` listet `multishow.*`.
  - Vorlagen mit `istemplate` erscheinen im Dialog „Neue Seite“.
- Von den Startpunkten aus den Linkgraphen durchlaufen; alles, was nicht erreicht wird, ist ein Kandidat.
- **Bekannte Grenzen:** Links, die erst im Browser per JavaScript zusammengesetzt werden, sieht die Suche nicht.
  Pfade im Fließtext (keine Links) können als Link gezählt werden. Deshalb immer Fundstellen mit ausgeben.

### Systemseiten ausklammern

Diese legt der Server selbst an; sie laufen nicht über Links:

| Muster | Erwartet | Prüfung |
|---|---|---|
| `comlog_chunk.*`, `issue_chunk.*` | Ordner ohne `works/de`-Zeile, Anhänge | Jeder Ordner gehört zu einer Zeile in `is_chunks`, die über `is_chunk_refs` an einem vorhandenen Comlog/Issue hängt |
| `comlog.*` | **veraltet** | Seit Base-Commit `0e07684` legt der Server diese Ordner nicht mehr an. Vorhandene sind leer und können mit `rmdir works/content/de/comlog.*` weg (`rmdir` löscht nur leere Ordner) |
| `thread.*` | Ordner + DB-Zeile + Beiträge in `is_posts` | Unvollständige Reste (nur Ordner oder nur DB-Zeile) mit Sicherung löschen |
| `nc.*` | Nextcloud-Freigaben | Ohne Zeile in `is_shares`/`is_docs` sind es Reste |
| `*._deleted_<ms>` | beiseitegelegte Docs | nicht anfassen ohne Rückfrage |
| `site.mailtemplates` | Ordner ohne DB-Zeile ist korrekt | Code liest die Vorlagen direkt |
| `user.<id>` ohne DB-Zeile | korrekt | `UserPage` legt die Zeile beim ersten Aufruf an |

### Ergebnis in fünf Gruppen

| Gruppe | Befund | Übliche Behandlung |
|---|---|---|
| 1 | verlinkt, aber nicht aufrufbar (Ordner ohne DB-Zeile oder DB-Zeile ohne Ordner) | DB-Zeile anlegen **oder** Doc und Links entfernen – im Einzelfall entscheiden; danach tote Links in den verlinkenden Seiten entfernen |
| 2 | echte Waisen: Ordner und DB-Zeile, nirgends verlinkt | prüfen ob Code/Prozessor-Listen sie anzeigen, dann löschen |
| 3 | nur über automatische Listen erreichbar | funktionieren; nicht löschen ohne Auftrag |
| 4 | nur Ordner, keine DB-Zeile, nicht verlinkt | nicht anzeigbar; Inhalt kurz sichten (könnten echte Daten sein!), dann löschen |
| 5 | nur DB-Zeile, kein Ordner, nicht verlinkt | Datenbankleichen; löschen. Es gibt keine Fremdschlüssel auf `is_docs` |

Außerdem: kaputte Zeilen (z.B. `path = 'works/de/'` mit leerem Namen) und tote Symlinks.

**Den Bericht als Textdatei** außerhalb des Repos ablegen (z.B. `/home/portal/verwaiste_seiten_<instanz>.txt`),
pro Doc: Ordner/DB-Zeile, doctype, Titel, Symlink-Ziel, Dateizahl, letzte Änderung, automatische Listen,
und **Fundstellen** als `Datei:Zeile` mit der Zeile selbst. Der Admin entscheidet anhand der Fundstellen.

Nach jeder Löschrunde die Auswertung neu laufen lassen: Durch gelöschte Seiten werden andere Links tot oder Seiten verwaist.

### Vor dem Löschen eines Docs prüfen

- **Nicht nur `_wiki.html` ansehen.** `photos.zfs_bau` sah wegen einer kaputten Startseite leer aus, enthielt aber 878 MB Fotos.
  Immer `du -sh` und die Dateiliste ansehen.
- Wird der Name im Code verwendet? Auch als Präfix-Teil prüfen (`portal.admin` vs. `portal.admin.users`).
- Nutzt ein Doc den Skin? (`is_docs.skin`, `docs.xml`, `?skin=` in Links)
- Apache-Logs (`/var/log/apache2/*access*`) zeigen, ob die Seite überhaupt aufgerufen wird.
  Kein Aufruf heißt nur „selten“, nicht „überflüssig“ – Verwaltungsseiten werden selten gebraucht.

### Suchindex bereinigen

Nach dem Löschen bleiben Einträge in `is_search_index` zurück:

```sql
-- Einträge zu Docs ohne is_docs-Zeile
select id, url, doc_path from is_search_index s
 where doc_path is not null and not exists (select 1 from is_docs d where d.path = s.doc_path);
```

Zusätzlich Einträge, deren Datei im Dateisystem nicht mehr existiert (per Skript aus `url` ableiten).
Vorher sichern (die Spalte `tsv` ist generiert und muss nicht mit).

---

## 2. Skins und Seitenvorlagen

### Welche Vorlagen werden verwendet?

Skin und Seitenvorlage einer Seite ergeben sich in dieser Reihenfolge (`ct/wikipage.js`, `ct/sitepage.js`):

1. URL-Parameter `?skin=…&pagetemplate=…`
2. `is_docs.skin` / `is_docs.pagetemplate`
3. `siteadmin/config/docs.xml`
4. Standard `skin.site` mit `pt_wiki_1`

Dazu kommen: beim Bearbeiten `<vorlage>_edit`, bei Freigabe-Links `pt_share_1`, Fallback `pt_desktop_1_edit`,
und Vorlagen, die Prozessoren oder JavaScript per Name anfordern (`pagetemplate=` in Links und Code suchen, z.B. `pt_photostock`, `pt_comlogs`).

Vorgehen:
- Für jeden Skin jede Datei `pt_*.html` einer Quelle zuordnen (DB, docs.xml, Code, Links); ohne Quelle = unbenutzt.
- Apache-Logs nach `pagetemplate=` und `skin=` durchsuchen.
- Ein Skin, den kein `is_docs`-Eintrag, kein Link, kein Code und `docs.xml` nicht nennt, ist unbenutzt (in coop.zfs: `skin.desktop`, 304 Dateien).
- Unbenutzte Vorlagen und Skins mit `git rm` entfernen, die `is_docs`-Zeile des Skins sichern und löschen.
- Tabelle `is_skins` prüfen: Sie bietet Skins im Seitenformular an und kann gelöschte Skins enthalten.
- `docs.xml` auf Vorlagen prüfen, die es nicht gibt.

### Verwaiste CSS-Dateien

Erst **nach** dem Löschen der Vorlagen: welche CSS-Dateien lädt noch eine Vorlage, eine andere CSS-Datei (`@import`, `url()`), eine Seite oder Code?
Achtung: `skin.site/skin/editor.css` sieht unbenutzt aus, wird aber von `MailTemplateEdit` und `PageTemplateEdit` geladen.
Treffer gleichen Namens in anderen Skins oder Unterordnern (`assets/css/main.css`) meinen andere Dateien.

### Grafiken vereinheitlichen

1. **Inventar** aller Grafiken im Skin (`png gif jpg svg ico`) und **echte Verweise** darauf zählen:
   - nur Verweise auf genau diesen Skin (`skin.site/skin/…`, oder relativ aus Dateien desselben Ordners, oder `#[ThisTemplate]#/skin/…`);
     andere Skins haben gleichnamige Kopien.
   - auskommentierte Verweise gesondert markieren.
   - prüfen, ob Code Dateinamen zur Laufzeit zusammensetzt (`check_${x}.png`, `${dir}navi`).
   - **fehlende** Grafiken (Verweis ohne Datei) ebenfalls auflisten – das sind tote CSS-Regeln.
   - Ein Kontaktbogen (alle Grafiken als ein Bild, z.B. mit ImageMagick `montage`) hilft dem Admin bei der Entscheidung.
2. **Unbenutzte Grafiken löschen**, dazu CSS-Dateien, die keine Seite lädt, und Grafiken, die nur diese CSS-Dateien verwendet haben.
3. **Durch Lucide-Icons ersetzen.** Das vollständige Paket in der passenden Version liegt im geteilten Doc
   `material.icons` (`lucide/icons/*.svg`, lucide-static 0.468.0, ISC). Nicht von lucide.dev nehmen (neuere, teils umbenannte Icons).
   - Icons in den Skin kopieren: `skin.<name>/skin/icons/`, dazu `LICENSE-lucide.txt` und eine kurze `README.txt`.
   - `stroke="currentColor"` durch eine feste Farbe ersetzen: In CSS-`background-image` erbt ein SVG die Textfarbe nicht.
     Farben in coop.zfs: `#003366` Navigation/Bearbeiten/Info, `#2e7d32` Erfolg, `#c62828` Fehler/Löschen, `#e67e00` Warnung.
   - Kacheln für Startseiten (`tile-*.svg`, 64×64): Icon auf beigem Quadrat `#f7f2ea`, Rand und Strich `#3b4a54`.
     Vorlage: `coop.zfs` `skin.site/skin/icons/tile-house.svg`.
   - Zuordnung, die sich bewährt hat:

     | alt | Lucide |
     |---|---|
     | `upnavi/downnavi/leftnavi/rightnavi.gif` | `arrow-up`, `arrow-down-right`, `arrow-left`, `arrow-right` |
     | Hinweiskästen `.success/.error/.warning/.info` | `circle-check`, `circle-x`, `triangle-alert`, `info` |
     | `icon_page_add/edit.png`, `editable.gif` | `file-plus`, `pencil` |
     | `page_info/edit/delete.png` | `info`, `pencil`, `trash-2` |
     | `list_folder.svg`, `list_file.svg` | Inhalt von `folder`, `file` – **Dateinamen behalten**, der Code in base/node spricht sie direkt an |

   - CSS-Regeln umstellen, z.B. `background-image: url(icons/arrow-right.svg); background-size: 18px; background-position: 2px center;`
   - `editable.gif` steht auch in Gruppenseiten (`group.*`, nicht versioniert) und `template.group` – dort mit `sed` ersetzen, vorher sichern.
4. **Weitere genutzte Skins** (z.B. `skin.multishow`) verweisen per absolutem Pfad auf die Icons von `skin.site`
   (`url(/coop/works/de/wikipage/skin.site/skin/icons/…)`) statt eigene Kopien zu halten; ihre eigenen Grafiken können dann weg.
5. **Favicon:** aus dem Instanz-Logo
   - `favicon.png` (64×64) und `favicon.ico` (16/32/48) – bei kleinen Größen nur das Bildzeichen ohne Schrift
   - `apple-touch-icon.png` (180×180)
   - in allen `pt_*.html`:
     `<link rel="icon" href="../../wikipage/#[ThisTemplate]#/skin/favicon.png" type="image/png" sizes="64x64">`
     `<link rel="apple-touch-icon" href="../../wikipage/#[ThisTemplate]#/skin/apple-touch-icon.png">`
     Buch-Vorlagen verwiesen in coop.zfs auf ein nicht existierendes `book.ico`.
   - Kopie als `/favicon.ico` in Apaches DocumentRoot, sonst liefert die direkte Anfrage 404.
6. Abschluss: jeder Verweis auf ein Icon zeigt auf eine Datei; `curl` auf ein SVG liefert `image/svg+xml`.
   Angemeldet im Browser prüfen lassen (Startseite, Gruppenseite, Handbuch mit Hinweiskästen, Buch, Multishow).

---

## 3. Verwaltungsseiten aus der Base übernehmen

Allgemeine Verwaltungsseiten liegen inzwischen in `infoserver-base/works/content/de/portal.admin.*` und werden per Symlink eingebunden:

```sh
ln -s ../../../../infoserver-base/works/content/de/<doc> works/content/de/<doc>
chown -h portal:www-data works/content/de/<doc>
git add -f works/content/de/<doc>
```

- Hat die Instanz eine **eigene Kopie** einer dieser Seiten: mit `diff -r` gegen die Base vergleichen.
  Identisch oder nur veraltet → Ordner durch Symlink ersetzen (Sicherung!). Instanz-spezifisch → lokal lassen.
- **Bleiben lokal:** `portal.admin.index` (enthält instanzspezifische Abschnitte; die Base-Fassung ist eine neutrale Vorlage),
  `portal.admin.server.book` (Serverhandbuch), `portal.admin.belege` (kommt aus `infoserver-mod-buchhaltung/install.sh`).
- Die `is_docs`-Zeilen bleiben unverändert. Für neue Seiten eine Zeile anlegen, Rechte von einer bestehenden Verwaltungsseite
  übernehmen (`uuid = gen_random_uuid()`); die Admin-Gruppen-ID ist je Instanz verschieden, nicht 2005000 annehmen.
- Neu in der Base und sinnvoll für jede Instanz:
  - `portal.admin.localcopies` – Übersicht lokaler Kopien (siehe unten), Prozessor `LocalDocCopies`
  - `material.icons` – Lucide-Paket für Skin-Designer, Prozessor `IconGallery`
  - Migrationen einspielen: im Instanzordner `../infoserver-base/schema/migrate.sh`
  - Kacheln in der lokalen `portal.admin.index` ergänzen (Vorlage: Base-Fassung)
- **Prozessor-Privilegien:** Steht in `is_processors.needpriv` ein Privileg, das der Benutzer nicht hat,
  lässt `lib/expand.js` die Ausgabe **kommentarlos** weg – die Seite zeigt dann nur die Überschrift.
  Verwaltungsprozessoren verlangen `content_admin`, nicht `admin`.

### Copy-on-write

Speichert ein Admin eine per Symlink geteilte Seite, ersetzt `lib/localDoc.js` (`ensureLocalDoc`) den Symlink vorher
durch eine lokale Kopie mit Herkunftsdatei `.base-origin`. Die Base bleibt unverändert.
`portal.admin.localcopies` zeigt diese Kopien, ihre Abweichungen und Base-Änderungen seither und kann sie auf den Symlink zurücksetzen.
Bei der Bereinigung daher **nicht** von Hand in Symlink-Ziele schreiben, sondern bewusst entscheiden: Base ändern (wirkt auf alle) oder lokal kopieren.

---

## 4. Abschluss

- Auswertung aus Schritt 1 ein letztes Mal laufen lassen und die Zahlen vorher/nachher berichten.
- `git status` in Instanz und Base: nur beabsichtigte Änderungen, keine fremden offenen Arbeiten mitcommitten.
- `systemctl restart infoserver-node` nach Code-Änderungen, `journalctl -u infoserver-node` auf Fehler prüfen.
- Sicherungen und nicht versionierte Änderungen (Gruppenseiten, DB) im Bericht aufführen – sie stehen in keinem Commit.
