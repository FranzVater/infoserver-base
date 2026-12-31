#!/usr/bin/env python3
# Handbuchseite manual.admin.infoserver/funktionsuebersicht.html aus Code und Datenbank erzeugen.
# Aufruf aus dem Instanzverzeichnis (für die Prozessoren der installierten Module und die Datenbank):
#   ../infoserver-base/tools/gen_funktionsuebersicht.py
#
# Liest je Prozessor in processors/ (auch die Symlinks der Module) den Kopfkommentar (@desc, @args,
# @example) und die Rechteprüfungen im Code, dazu die Routen in routes/ und lib/routes/; aus der
# Datenbank is_processors.needpriv und is_privileges. Ein neuer Prozessor muss in AREAS einem
# Bereich zugeordnet werden, sonst bricht das Skript mit seinem Namen ab.
import configparser, datetime, html, json, os, re, subprocess, sys

INST = os.getcwd()
B = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(B, 'works/content/de/manual.admin.infoserver/funktionsuebersicht.html')
ini = configparser.RawConfigParser()
if not ini.read(os.path.join(INST, 'siteadmin', 'config', 'server.ini')):
    sys.exit('Fehler: siteadmin/config/server.ini nicht gefunden. Bitte aus dem Instanzverzeichnis aufrufen.')
db = ini['PortalDatabase']


def rows(sql):
    out = subprocess.run(['psql', '-h', db['host'], '-p', db.get('port', '5432'), '-U', db['user'],
                          '-d', 'infoserver', '-Atqc', f'SELECT coalesce(json_agg(t), \'[]\') FROM ({sql}) t'],
                         env=dict(os.environ, PGPASSWORD=db['password']), capture_output=True, text=True,
                         check=True).stdout
    return json.loads(out)


need = {r['processor']: r['needpriv'] or '' for r in rows('SELECT processor, needpriv FROM is_processors')}
privdesc = {r['name']: r['descr'] or '' for r in rows('SELECT name, descr FROM is_privileges')}
STAND = datetime.date.today().strftime('%d.%m.%Y')

# ── Prozessoren und Routen aus dem Code ──────────────────────────────────────
out=[]
for f in sorted(os.listdir(f'{B}/processors')):
    if not f.endswith('.js'): continue
    p=f'{B}/processors/{f}'; name=f[:-3]
    src='base'
    if os.path.islink(p):
        t=os.path.realpath(p)
        m=re.search(r'infoserver-(mod-[\w-]+)', t); src=m.group(1) if m else 'link'
    code=open(p,encoding='utf8').read()
    hdr=re.match(r'\s*/\*\*(.*?)\*/', code, re.S)
    h=hdr.group(1) if hdr else ''
    def tag(t):
        m=re.search(r'@'+t+r'\s+(.*?)(?=\n\s*\*\s*@|\Z)', h, re.S)
        return re.sub(r'\s*\n\s*\*\s*',' ',m.group(1)).strip() if m else ''
    privs=sorted(set(re.findall(r"(?:privileges|[pP]rivs)\??\.includes\(\s*['\"`](\w+(?:\$\{\w+\})?)['\"`]", code)) |
                 set(re.findall(r"(?:hasPriv|hasPrivilege|requirePriv)\w*\(\s*(?:ctx\.session,\s*|ctx,\s*|session,\s*)?['\"](\w+)['\"]", code)))
    bits=sorted(set(int(b) for b in re.findall(r"(?:perms|permissions|perm|access)\s*\)?\s*&\s*(\d+)", code)))
    out.append(dict(name=name, src=src, desc=tag('desc'), args=tag('args'), example=tag('example'),
        needpriv=need.get(name,''), privs=privs, bits=bits,
        login=bool(re.search(r"session\??\.userid|!ctx\.session\b|!session\b", code)),
        admin=bool(re.search(r"isTaskAdmin|ADMIN_GROUPS|adminAccounts", code)),
        checkAccess='checkAccess(' in code,
        method=bool(re.search(r"getActions|ctx\.method|ctx\.body", code)),
        tables=sorted(set(re.findall(r"\b(?:FROM|INTO|UPDATE|JOIN)\s+(?:infoserver\.)?(is_\w+|bb_\w+|zfs_\w+|members\b|biblio_\w+)", code))),
        lines=code.count('\n')))
# routes
routes=[]
for d in ['routes','lib/routes']:
    for f in sorted(os.listdir(f'{B}/{d}')):
        if not f.endswith('.js'): continue
        p=f'{B}/{d}/{f}'; code=open(p,encoding='utf8').read()
        src='base'
        if os.path.islink(p):
            m=re.search(r'infoserver-(mod-[\w-]+)', os.path.realpath(p)); src=m.group(1) if m else 'link'
        for m in re.finditer(r"app\.(get|post|put|patch|delete|all)\(\s*['\"`]([^'\"`]+)['\"`]", code):
            seg=code[m.end():m.end()+900]
            gate=re.search(r"ajaxGate\(\s*req\s*,\s*reply\s*,\s*['\"]([^'\"]+)['\"]", seg)
            pv=re.findall(r"(?:privileges|[pP]rivs)\??\.includes\(\s*['\"](\w+)['\"]", seg)
            routes.append(dict(file=f'{d}/{f}', src=src, method=m.group(1).upper(), path=m.group(2),
                gate=gate.group(1) if gate else '', privs=sorted(set(pv)),
                login=bool(re.search(r"getSession|session\??\.userid|nosession", seg)),
                access=bool(re.search(r"checkAccess|fileAccess|writeAccess|validateShare|findShare", seg))))
d = dict(processors=out, routes=routes)

# ── Seite erzeugen ───────────────────────────────────────────────────────────
P={p['name']:p for p in d['processors']}
e = lambda s: html.escape(str(s or '').replace('${cc}','<kostenstelle>'), quote=False)

AREAS=[
 ('seiten','Seiten, Navigation und Seitenbausteine','Anzeige von Seiten, Links und Kacheln (nur wenn das Ziel sichtbar ist), Dokumentbäume und Indizes, Datei- und Ordnerlisten, Seitenmenü mit Freigabelinks und „Neue Seite“, Hilfsprozessoren für Texte, Variablen und URL-Parameter.',
  'Content DocTitle DocLink DocTree DocFiles CloudDocTree IconGallery NavImg NavTile NavTile2 NavigationItems NavigationLeft WikiIndex WikiFolderIndex UploadFileLink SQL2Table WikiMultiFolderIndex WikiMultiFolderEdit LinkCoopDocs PageFormLinkList PageFunctions PageInfo PageInfoButton SessionMessage ResizeColumns SetStyle Formvalidator TimeDate Text HTML GetText Variable VariableSet URLBase URLParameter URLParameterText AddURLParameters SetGroupID SetUserID ThisDocName ThisTemplate Keywords GetProcessingInfo Copyright'),
 ('editor','Seiteneditor','Quelltext-Editor (ACE) und visueller Editor (TinyMCE), Bausteine „Einfügen …“ (DocLink, neue Seite, Kachel, Cloud, Fotos, Aufgabenplan). Beim Speichern einer geteilten Base-Seite entsteht eine lokale Kopie.',
  'WikiEditorBegin WikiEditorBodyScript WikiEditorEnd WikiEditorHeadScripts WikiEditorHeadStyles'),
 ('buecher','Bücher (Handbücher)','Bücher aus Kapiteln (_toc.txt bzw. Datenbank), Verwaltung von Büchern und Kapiteln, Gesamtansicht und PDF-Export.',
  'BookAdminTable BookEditForm BookItemsForm BookRenderer'),
 ('konto','Anmeldung und eigenes Konto','Login, Logout, Passwort vergessen/ändern, eigene Daten, Gruppen und Privilegien, persönliche Seite und Gruppenseiten.',
  'Login LoginForm Logout PasswordForgotten UserWidget NickName NickNameOfCaller PersonalData UserSelfEditForm UserPasswordChangeForm MyGroups MyPrivileges UserPage UserGroupPage UserGroupData'),
 ('personen','Personen, Benutzer, Gruppen und Rechte','Personen und Benutzerkonten, Benutzergruppen und PeerGroups, Mitgliedschaften, Ordnerrechte der Gruppen, Privilegien und Prozessor-Privilegien, Organisationseinheiten, Mitgliederverwaltung, Personenauswahl nach Tags, aktive Sessions.',
  'PersonEditForm PersonsAdminTable UserEditForm UsersAdminTable GroupEditForm UsergroupEditForm GroupsAdminTable GroupList GruppenListe GroupMembersForm GroupMembersList GruppenMitgliederListe GroupFoldersForm GroupWhiteListForm PeergroupEditForm PeergroupsAdminTable GetPeerGroupMemberships GetPeerGroupMeberships PrivilegesForm PrivilegesList ProcessorsForm ProcessorsList SessionList SendMessageToUserForm MailToGroupLink OuAdminTable OuEditForm MembersEditForm MemberEditPersonalData MitgliederListe MaxMemberNumber PersonSelect PersonSelectHelp PersonSelect_Mailing PersonSelect_Mailto'),
 ('config','Konfiguration, Stammdaten und Vorlagen','is_config, Länder, Doctypes und Dokumentpfade, Seiteneinträge (is_docs), Symbole, Texte, Tags und Tag-Kategorien, Sidekicks und Teaser, Mail-, PDF- und Seitenvorlagen, lokale Kopien geteilter Seiten, Prozessor-Katalog, Journal, manuelle Tests.',
  'ConfigAdmin ConfigForm ConfigList CountriesForm CountriesList DocAdminForm DocpathsForm DocpathsList DoctypesForm DoctypesList SymbolForm SymbolList TextsForm TextsList Server_ReloadTexts TagCategoriesAdminTable TagCategoryEditForm TagEditForm TagsAdminTable SidekicksForm SidekicksList SidekicksShow TeasersForm TeasersList TeasersShow MailTemplateEdit PdfTemplateEdit PageTemplateEdit LocalDocCopies ProcessorDocs Journal ManualTests'),
 ('zusammenarbeit','Zusammenarbeit: Protokolle, Issues, Threads, Comlogs','AJAX-Anwendungen mit eigenen Seitenvorlagen (pt_minutes, pt_issues, pt_threads, pt_comlogs); Einträge mit ToDos, Terminen, Tags und Datei-Anhängen; Rechte je Datensatz über is_docs (minutes/…, issues/…, comlogs/…) und das Gate data/&lt;bereich&gt;.',
  'MinutesGroupList MinutesList MinutesLists MinutesSelectLists IssuesGroupList IssuesList IssuesSelectLists IssuesSingle ThreadsConfig ThreadsGroupList ThreadsList ComlogLink ComlogListLink ComlogSelectLists GroupBlock'),
 ('aufgaben','ToDos, Aufgabenplan und Termine','ToDo-Listen (auch über benannte Abfragen), ToDo-Bearbeitung, Dashboard „Zu tun nach Zielen“, Aufgabenplan nach Gruppen mit Eintragen und Signal-Token, Termine aus Protokollen/Comlogs, externer Kalender (ICS).',
  'TodoList ToDo_Edit ToDo_New TodoDashboard TaskList TaskForm AppointmentList RemoteCalendar'),
 ('events','Terminverwaltung (Modul infoserver-mod-events)','Termine, Orte, Listenvorlagen (HTML/RTF), iCal-Export, Veröffentlichung auf Kanälen (publish_targets.ini).',
  'EventForm EventList ListTemplateEditForm LocationForm LocationList'),
 ('buchhaltung','Buchhaltung (Modul infoserver-mod-buchhaltung) und Kreditoren','Belegerfassung mit Scans, zentrale Belegliste mit Filter, Sammelbearbeitung und ZIP-Export, Verträge und Zahlungsmatrix, Kreditoren, Debitoren, Lieferanten.',
  'BelegErfassung BelegListeFilter BelegListeZentral BelegMultiEdit BelegScans Liefervertrag VertragsListe Zahlungsmatrix KreditorEdit KreditorenListe LieferantenListe StammdatenLieferant DebitorenListe IbanListe'),
 ('medien','Medien: Photostock und MultiShow','Fotoarchiv mit Verzeichnisbaum und Alben (Upload, Umbenennen, Bildunterschriften), Diashows mit mehreren Bildspuren.',
  'PhotostockAlbum PhotostockDirtree MultiShow MultiShowEdit MultiShowIndex'),
 ('mail','Mail und Kontakt','Öffentliches Kontaktformular, Mailinglisten (is_mailer, eingehend über mailer-router.js/procmail).',
  'ContactForm MailingAdminForm MailingLists'),
 ('suche','Volltextsuche','Suchformular und Ergebnisse; jeder sieht nur Treffer, die er lesen darf (Index: tools/crawler.js).',
  'SearchWords SearchResults'),
 ('ki','KI-Assistenten','Chat für Benutzer und Admin-Assistent mit Dateizugriff (Claude).',
  'ChatAssistant AdminAssistant'),
 ('cloud','Nextcloud','Verwaltung der Nextcloud-Shares und ihres Abgleichs.',
  'NcShareAdmin'),
 ('bibliothek','Bibliothek','Medienliste mit Suche, Titel anzeigen, anlegen und bearbeiten, Übernahme der Titeldaten per ISBN von der Deutschen Nationalbibliothek (Tabelle biblio_biblio, in der Instanz).',
  'MediaListFunctions MediaTitleForm'),
 ('sonstiges','Sonstiges','Checkliste „Windows zu Linux“ mit Bestätigung per E-Mail.',
  'LinuxChecklist LinuxChecklistForm LinuxChecklistList'),
]
used=set(n for a in AREAS for n in a[3].split())
missing=sorted(set(P)-used); extra=sorted(used-set(P))
assert not missing and not extra, (missing, extra)

BITS={1:'lesen',2:'publisher',4:'contribute',8:'upload',16:'owner',32:'observer',6:'publisher/contribute',14:'publisher/contribute/upload',24:'upload/owner',12:'contribute/upload',13:'Freigabe schreibend'}
def rights(p):
    r=[]
    if p['needpriv']: r.append(f'<b>Privileg {e(p["needpriv"])}</b> (sonst keine Ausgabe)')
    extra=[x for x in p['privs'] if x!=p['needpriv']]
    if extra: r.append('prüft '+', '.join(e(x) for x in extra))
    if p['bits']: r.append('Seitenrecht '+', '.join(BITS.get(b,str(b)) for b in p['bits']))
    if p['admin']: r.append('Admin-Gruppe: alles')
    if p['login'] and not p['needpriv']: r.append('Anmeldung')
    if p['method']: r.append('Änderungen nur per POST')
    return '<br>'.join(r) or '–'

o=[]
o.append('''<h2>Funktionsübersicht: Features, Prozessoren und Routen</h2>

<p>
  Aufstellung aller Funktionen des InfoServers (infoserver-base und die Module infoserver-mod-buchhaltung und
  infoserver-mod-events), Stand '''+STAND+'''. Die Tabellen der Prozessoren und Routen sind aus dem Code erzeugt:
  Beschreibung, Argumente und Beispiel stammen aus dem Kopfkommentar der Datei, das Privileg aus
  <span class="code">is_processors.needpriv</span>, die übrigen Rechteangaben aus den Prüfungen im Code. Neu
  erzeugen (aus dem Instanzverzeichnis): <span class="code">../infoserver-base/tools/gen_funktionsuebersicht.py</span>. Der
  Testplan dazu: <a href="testplan.html">Testplan</a>. Den aktuellen Katalog aller Prozessoren zeigt der Prozessor
  <span class="code">ProcessorDocs</span>.
</p>

<h3>Rechtemodell in Kürze</h3>

<table class="table_fine">
  <tr><th>Ebene</th><th>Wirkung</th></tr>
  <tr><td>Seitenrechte (<span class="code">is_docs</span>)</td>
      <td>Je Seite eine Gruppe für audience, contribute, upload, publisher, owner, observer. Bits:
      1 lesen (audience), 4 contribute (+1), 8 upload (+1), 2 publisher (+1+8), 16 owner (+1+2+4+8), 32 observer (+1).
      Audience 1 = öffentlich ohne Anmeldung, 2 = alle Benutzer, 3 = Benutzer und Gäste.
      Mitglieder der Admin-Gruppen (<span class="code">adminAccounts</span>, Standard 2005000) haben überall owner.</td></tr>
  <tr><td>Session-Gruppen</td>
      <td>Pseudo-Gruppen 1, 2 (nicht bei Gästen), 3, die eigene pid, alle Benutzergruppen und die PeerGroups dieser Gruppen.</td></tr>
  <tr><td>Privilegien</td>
      <td>Aus Benutzer und Gruppen zusammengefasst (<span class="code">session.privileges</span>).
      Ein Prozessor mit <span class="code">needpriv</span> liefert ohne das Privileg <em>stillschweigend nichts</em>.</td></tr>
  <tr><td>Freigabelinks</td>
      <td><span class="code">/s/&lt;token&gt;</span> setzt das Cookie <span class="code">_ps</span>: lesen (1) oder schreibend (1+4+8)
      für genau eine Seite bzw. einen Ordner; ohne Session wird <span class="code">pt_share_1</span> verwendet (außer bei
      <span class="code">pt_empty</span>).</td></tr>
  <tr><td>Aktionen</td>
      <td>Ändernde <span class="code">action</span>-Parameter nur per POST; per GET verwirft der Server sie
      (<span class="filename">lib/getActions.js</span>, Warnung im Log). Erlaubt per GET: Anzeige, Formulare, Rückfragen.</td></tr>
  <tr><td>AJAX-Gate</td>
      <td><span class="code">/ajax/v1.0/&lt;bereich&gt;/…</span> braucht eine Session und Rechte auf dem is_docs-Eintrag
      <span class="code">data/&lt;bereich&gt;</span>; Schreiben je Datensatz zusätzlich Rechte auf <span class="code">&lt;bereich&gt;/&lt;id&gt;</span>.</td></tr>
</table>

<h3>Features</h3>

<table class="table_fine">
  <tr><th>Bereich</th><th>Inhalt</th><th>Prozessoren</th></tr>
''')
for key,title,desc,names in AREAS:
    n=len(names.split())
    o.append(f'  <tr><td><a href="#{key}">{e(title)}</a></td><td>{desc}</td><td>{n}</td></tr>\n')
o.append(f'''</table>

<p>Insgesamt {len(P)} Prozessoren ({sum(1 for p in P.values() if p["src"]=="base")} aus infoserver-base,
{sum(1 for p in P.values() if p["src"]=="mod-buchhaltung")} aus infoserver-mod-buchhaltung,
{sum(1 for p in P.values() if p["src"]=="mod-events")} aus infoserver-mod-events) und {len(d["routes"])} HTTP-Routen.</p>

<h3>Weitere Funktionen ohne eigenen Prozessor</h3>

<ul>
  <li>Freigabelinks für Seiten und Ordner (<a href="page_shares.html">Freigabelinks</a>), Passwort und Ablaufdatum</li>
  <li>Dateioperationen auf Seiten: Hochladen, Umbenennen, Kopieren, Verschieben, Löschen, ZIP, Ordner anlegen (<span class="code">/node/files/*</span>)</li>
  <li>Collabora Online für Office-Dokumente (WOPI, <a href="collabora_usage.html">Benutzung</a>)</li>
  <li>PDF-Export von Seiten und Büchern (<span class="code">/node/pdf/export</span>, Playwright)</li>
  <li>Aufgabenplan-Signal von außen (<span class="code">POST /node/api/tasks/&lt;token&gt;/signal</span>)</li>
  <li>iCal-Export der Termine, Kanal-Veröffentlichung (Mastodon, Signal, instanzeigene Skripte)</li>
  <li>Eingehende Mail-Verteilung (<span class="filename">mailer-router.js</span> über procmail)</li>
  <li>Volltext-Crawler (<span class="filename">tools/crawler.js</span>, systemd-Timer), CalDAV-Abruf (<span class="filename">tools/caldav_fetch.js</span>)</li>
  <li>Journal (Audit-Trail) für Anmeldungen, Änderungen und verworfene GET-Aktionen</li>
  <li>Werkzeuge: <span class="filename">schema/migrate.sh</span>, <span class="filename">schema/check_schema.sh</span>, <span class="filename">deploy.sh</span> (<a href="instance_update.html">Instanz aktualisieren</a>)</li>
</ul>

<h3>Privilegien</h3>

<table class="table_fine">
  <tr><th>Privileg</th><th>Beschreibung</th><th>Verwendet von</th></tr>
''')
use={}
for p in P.values():
    for x in set(([p['needpriv']] if p['needpriv'] else [])+p['privs']): use.setdefault(x,[]).append(p['name'])
for r in d['routes']:
    for x in r['privs']: use.setdefault(x,[]).append(r['method']+' '+r['path'])
for name in sorted(set(privdesc)|set(use)):
    u=', '.join(sorted(set(use.get(name,[])))) or '<em>im Code nicht geprüft</em>'
    o.append(f'  <tr><td><span class="code">{e(name)}</span></td><td>{e(privdesc.get(name,"(nicht in is_privileges)"))}</td><td>{e(u) if use.get(name) else u}</td></tr>\n')
o.append('</table>\n')

for key,title,desc,names in AREAS:
    o.append(f'\n<h3 id="{key}">{e(title)}</h3>\n\n<p>{desc}</p>\n\n<table class="table_fine">\n  <tr><th>Prozessor</th><th>Zweck</th><th>Argumente</th><th>Rechte</th><th>Tabellen</th></tr>\n')
    for n in names.split():
        p=P[n]
        src='' if p['src']=='base' else f'<br><small>{e(p["src"])}</small>'
        args=e(p['args']) if p['args'] and p['args'] not in ('–','-') else '–'
        ex=f'<br><small><span class="code">{e(p["example"])}</span></small>' if p['example'] else ''
        o.append(f'  <tr><td><span class="code">{e(n)}</span>{src}</td><td>{e(p["desc"])}{ex}</td><td>{args}</td><td>{rights(p)}</td><td>{e(", ".join(p["tables"])) or "–"}</td></tr>\n')
    o.append('</table>\n')

o.append('\n<h3 id="routen">HTTP-Routen</h3>\n\n<p>„Gate“: is_docs-Eintrag, auf dem eine Session Rechte braucht (AJAX). „Session“: die Route liest die Session. „Seitenrechte“: Prüfung mit checkAccess/fileAccess bzw. über Freigabelinks.</p>\n\n<table class="table_fine">\n  <tr><th>Methode</th><th>Pfad</th><th>Datei</th><th>Prüfung</th></tr>\n')
for r in d['routes']:
    chk=[]
    if r['gate']: chk.append(f'Gate <span class="code">{e(r["gate"])}</span>')
    if r['privs']: chk.append('Privileg '+', '.join(e(x) for x in r['privs']))
    if r['access']: chk.append('Seitenrechte')
    if r['login'] and not r['gate']: chk.append('Session')
    src='' if r['src']=='base' else f' ({e(r["src"])})'
    o.append(f'  <tr><td>{r["method"]}</td><td><span class="code">{e(r["path"])}</span></td><td><span class="filename">{e(r["file"])}</span>{src}</td><td>{"<br>".join(chk) or "eigene Prüfung bzw. öffentlich (Token)"}</td></tr>\n')
o.append('</table>\n')
with open(OUT, 'w') as f:
    f.write(''.join(o).replace('#[', '&#35;['))   # Beispiele nicht als Prozessor-Aufruf ausführen
print(f'{OUT}: {len(P)} Prozessoren, {len(d["routes"])} Routen')
