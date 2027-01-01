#!/usr/bin/env python3
# Grunddaten für neue Instanzen aus der Datenbank einer bestehenden Instanz erzeugen.
# Aufruf aus dem Instanzverzeichnis, nachdem migrate.sh gelaufen ist:
#   ../infoserver-base/schema/dump_seed.py
# Schreibt infoserver-base/schema/seed.sql und für jedes Modul aus modules.json
# <modulverzeichnis>/schema/seed.sql.
#
# Übernommen wird nur, was zum Code gehört, nicht zur Instanz: Prozessoren mit Datei im
# jeweiligen processors/, Privilegien, Texte, Dokumenttypen, Skins, Symbole (ohne docpath),
# die beiden Standardgruppen (Pseudo-Gruppe 2, Portal-Admins 2005000) und die is_docs-Einträge
# der Seiten, die infoserver-base mitbringt. Eine neue Instanz hat keine PeerGroups und keine
# weiteren Gruppen; Rechte, die auf andere Gruppen oder einzelne Benutzer zeigen, gehen an die
# Portal-Admins. UUIDs werden beim Einspielen neu
# vergeben. Die Dateien sind wiederholbar (ON CONFLICT DO NOTHING / WHERE NOT EXISTS).
import configparser, json, os, re, subprocess, sys

INST = os.getcwd()
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ini = configparser.RawConfigParser()
if not ini.read(os.path.join(INST, 'siteadmin', 'config', 'server.ini')):
    sys.exit('Fehler: siteadmin/config/server.ini nicht gefunden. Bitte aus dem Instanzverzeichnis aufrufen.')
db = ini['PortalDatabase']
ENV = dict(os.environ, PGPASSWORD=db['password'])

ADMINS = 2005000
# Gruppen, die seed.sql selbst anlegt (0 = niemand, 1–3 = Pseudo-Gruppen)
KEEP_GROUPS = {0, 1, 2, 3, ADMINS}
# is_docs-Einträge ohne eigene Seite: Zugriffsschranken der AJAX-Bereiche
DATA_DOCS = ['data/comlogs', 'data/files', 'data/issues', 'data/minutes', 'data/pages',
             'data/posts', 'data/threads']
# Tag-Kategorien, die der Code kennt; Tags nur dort, wo der Code einzelne Tags anspricht
BASE_TAGCATS = ['person', 'todo']
# Je Modul: Tag-Kategorien (mit allen Tags: tags_of, oder ohne), einzelne Tags anderer
# Kategorien und Symbol-Realms, die der Code des Moduls anspricht
MODULE_SEED = {
    'infoserver-mod-buchhaltung': {'tagcats': ['tax_sphere'], 'tags_of': ['tax_sphere']},
    'infoserver-mod-events': {'tagcats': ['event_cat', 'event_format', 'event_status'],
                              'tags_of': ['event_status'],
                              'tags': ['person.helper', 'person.referent', 'person.supervisor'],
                              'realms': ['event']},
    # data: Wertetabellen des Moduls, die vollständig in seed.sql kommen
    'infoserver-mod-members': {'data': ['memberstatus']},
}
MODULE_REALMS = [r for m in MODULE_SEED.values() for r in m.get('realms', [])]
# Abfragen, die zu einer einzelnen Instanz gehören oder auf fehlende Tabellen zeigen
SKIP_QUERIES = ['Biblio_Biblio', 'Mitglieder', 'mailto_mitglieder']


def rows(sql):
    out = subprocess.run(['psql', '-h', db['host'], '-p', db.get('port', '5432'), '-U', db['user'],
                          '-d', 'infoserver', '-Atqc', f'SELECT coalesce(json_agg(t), \'[]\') FROM ({sql}) t'],
                         env=ENV, capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def columns(table):
    return [r['column_name'] for r in rows(
        f"SELECT column_name FROM information_schema.columns WHERE table_schema = 'infoserver' "
        f"AND table_name = '{table}' ORDER BY ordinal_position")]


def lit(v):
    if v is None:
        return 'NULL'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, list):
        return "'{" + ','.join('"' + str(x).replace('\\', '\\\\').replace('"', '\\"') + '"' for x in v) + "}'"
    if isinstance(v, dict):
        v = json.dumps(v, ensure_ascii=False)
    return "'" + str(v).replace("'", "''") + "'"


def sql_list(names):
    return ', '.join(lit(n) for n in names) or 'NULL'


def inserts(table, where='true', order='1', skip=(), uuid=False, conflict=True, exists=None, values=None):
    """INSERT statements for the selected rows. exists: columns that identify a row in tables
    without a natural key (WHERE NOT EXISTS instead of ON CONFLICT)."""
    cols = [c for c in columns(table) if c not in skip]
    sel = ', '.join(f'{c}' for c in cols)
    data = rows(f'SELECT {sel} FROM infoserver.{table} WHERE {where} ORDER BY {order}')
    out = [f'-- {table} ({len(data)})']
    for r in data:
        if values:
            r = values(r)
        vals = ['gen_random_uuid()::text' if uuid and c == 'uuid' else lit(r[c]) for c in cols]
        if exists:
            cond = ' AND '.join(f'{c} IS NOT DISTINCT FROM {lit(r[c])}' for c in exists)
            out.append(f"INSERT INTO infoserver.{table} ({', '.join(cols)}) SELECT {', '.join(vals)}"
                       f" WHERE NOT EXISTS (SELECT 1 FROM infoserver.{table} WHERE {cond});")
        else:
            out.append(f"INSERT INTO infoserver.{table} ({', '.join(cols)}) VALUES ({', '.join(vals)})"
                       + (' ON CONFLICT DO NOTHING;' if conflict else ';'))
    return out + ['']


def map_rights(r, cols=('owner', 'publisher', 'contribute', 'audience', 'upload', 'observer')):
    for c in cols:
        if c in r and r[c] is not None and int(r[c]) not in KEEP_GROUPS:
            r[c] = ADMINS
    return r


def code_files(root):
    for d in ('lib', 'processors', 'routes', 'ct'):
        for dirpath, dirs, files in os.walk(os.path.join(root, d)):
            for f in files:
                p = os.path.join(dirpath, f)
                if f.endswith('.js') and not os.path.islink(p):
                    yield p


def processor_names(root):
    d = os.path.join(root, 'processors')
    return sorted(f[:-3] for f in os.listdir(d)
                  if f.endswith('.js') and not os.path.islink(os.path.join(d, f)))


def privileges_used(root):
    names = {r['name'] for r in rows('SELECT name FROM infoserver.is_privileges')}
    text = '\n'.join(open(p, encoding='utf-8', errors='ignore').read() for p in code_files(root))
    return {n for n in names if re.search(r'''['"`]''' + re.escape(n) + r'''['"`\s]''', text)}


def header(what, run):
    return [f'-- {what}: Grunddaten für neue Instanzen (ohne Inhalte, ohne Benutzer).',
            '-- Erzeugt mit infoserver-base/schema/dump_seed.py; nicht von Hand bearbeiten.',
            f'-- Einspielen: {run}',
            '-- Wiederholbar: vorhandene Zeilen bleiben unverändert.', '']


def write(path, lines):
    with open(path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines).rstrip() + '\n')
    print(f'geschrieben: {path} ({sum(1 for l in lines if l.startswith("INSERT"))} Zeilen)')


modules = []
mj = os.path.join(INST, 'modules.json')
if os.path.exists(mj):
    for m in json.load(open(mj, encoding='utf-8')).get('modules', []):
        d = os.path.join(os.path.dirname(INST), m['name'])
        if os.path.isdir(d):
            modules.append((m['name'], d))
mod_privs = set()
for _, d in modules:
    mod_privs |= privileges_used(d)
mod_privs -= privileges_used(BASE)

# ── infoserver-base ─────────────────────────────────────────────────────────────
out = header('infoserver-base', 'nach schema/base.sql, vor schema/migrate.sh')
out += inserts('is_processors', f'processor IN ({sql_list(processor_names(BASE))})')
out += inserts('is_privileges', f'name NOT IN ({sql_list(sorted(mod_privs))})')
# Texte, die die Instanz selbst setzt (Betreiber, Absendername): neutrale Vorgaben statt der Werte dieser Instanz
TEXT_DEFAULTS = {'doc_copyright': 'Copyright © [Betreiber]', 'mail_originator': 'Infoserver'}
out += inserts('is_texts', order='1, 2',
               values=lambda r: {**r, 'text': TEXT_DEFAULTS.get(r['symbol'], r['text'])})
out += inserts('is_countries')
# Primärschlüssel ist die uuid, die neu vergeben wird; erkannt wird ein Skin an seiner id
out += inserts('is_skins', uuid=True, exists=('id',))
out += inserts('is_doctypes', values=lambda r: map_rights(r, ('owner',)))
out += inserts('is_symbols', f"realm NOT IN ({sql_list(['docpath'] + MODULE_REALMS)})", order='realm, position, id',
               skip=('id',), exists=('realm', 'symbol', 'numvalue', 'textvalue'))
out += inserts('is_tag_categories', f'category_id IN ({sql_list(BASE_TAGCATS)})')
out += inserts('is_queries', f'name NOT IN ({sql_list(SKIP_QUERIES)})')
out += inserts('is_search_exclude_patterns', skip=('id',), order='id', exists=('pattern',))
out += inserts('is_search_exclude_words', skip=('id',), order='id', exists=('pattern',))
out += inserts('is_usergroups', f'ugid IN (2, {ADMINS})', uuid=True,
               values=lambda r: {**r, 'email': None, 'notes': None})
wb = os.path.join(BASE, 'works', 'content')
base_docs = [r['path'] for r in rows("SELECT path FROM infoserver.is_docs WHERE path ~ '^(works|public)/[a-z]+/'")
             if os.path.isdir(os.path.join(wb, r['path'].split('/')[1], r['path'].split('/', 2)[2]))]
# Skins, die nicht in infoserver-base liegen (instanzeigene), auf skin.site
BASE_SKINS = {d for d in os.listdir(os.path.join(wb, 'de')) if d.startswith('skin.')} | {'skin.site'}   # skin.site: aus infoserver-instance-template
def base_skin(r):
    if r.get('skin') and r['skin'] not in BASE_SKINS:
        r['skin'] = 'skin.site'
    return map_rights(r)
out += inserts('is_docs', f'path IN ({sql_list(sorted(base_docs + DATA_DOCS))})', order='path',
               skip=('id',), uuid=True, values=base_skin)
# ID-Bereiche: Personen ab 1000, Organisationen ab 1000000, Benutzergruppen ab 2005001,
# PeerGroups ab 3000001 (lib/session.js und NickNameOfCaller unterscheiden nach Bereich)
out += ['-- Sequenzen auf die ID-Bereiche setzen']
for seq, tab, col, low in [('is_persons_pid_seq', 'is_persons', 'pid', 999),
                           ('is_ou_ouid_seq', 'is_ou', 'ouid', 1000000),
                           ('is_usergroups_ugid_seq', 'is_usergroups', 'ugid', ADMINS),
                           ('is_peergroups_pgid_seq', 'is_peergroups', 'pgid', 3000000)]:
    out.append(f"SELECT setval('infoserver.{seq}', GREATEST((SELECT max({col}) FROM infoserver.{tab}), {low}));")
# Systemkonto des Crawlers: Daten, die nur eine Migration anlegt, fehlen sonst in neuen Instanzen
# (dort gelten alle Migrationen als angewendet). Nach den Sequenzen, weil es eine pid braucht.
with open(os.path.join(BASE, 'schema', 'migrations', '0016_add_crawler_user.sql'), encoding='utf-8') as f:
    out.append('\n' + f.read().rstrip('\n'))
write(os.path.join(BASE, 'schema', 'seed.sql'), out)

# ── Module ──────────────────────────────────────────────────────────────────────
for name, d in modules:
    out = header(name, 'nach schema/install.sql (install.sh)')
    out += inserts('is_processors', f'processor IN ({sql_list(processor_names(d))})')
    out += inserts('is_privileges', f'name IN ({sql_list(sorted(privileges_used(d) & mod_privs))})')
    ms = MODULE_SEED.get(name, {})
    out += inserts('is_tag_categories', f"category_id IN ({sql_list(ms.get('tagcats', []))})")
    out += inserts('is_tags', f"category IN ({sql_list(ms.get('tags_of', []))}) OR tag_id IN ({sql_list(ms.get('tags', []))})")
    out += inserts('is_symbols', f"realm IN ({sql_list(ms.get('realms', []))})", order='realm, position, id',
                   skip=('id',), exists=('realm', 'symbol', 'numvalue', 'textvalue'))
    for t in ms.get('data', []):
        out += inserts(t)
    write(os.path.join(d, 'schema', 'seed.sql'), out)
