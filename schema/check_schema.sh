#!/bin/bash
# Datenbank einer Instanz mit schema/base.sql vergleichen (nur lesend).
# Aufruf aus dem Instanzverzeichnis, am besten nach migrate.sh:
#   ../infoserver-base/schema/check_schema.sh
#
# Meldet Tabellen, Spalten und Sequenzen aus base.sql, die in der Datenbank fehlen.
# Ältere Datenbanken haben manches nicht, was nur base.sql (Neuinstallation) anlegt;
# dafür gehört eine Migration nach migrations/. Tabellen der Module und der Instanz
# (schema/instance.sql) stehen nicht in base.sql und werden nicht geprüft.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_INI="$(pwd)/siteadmin/config/server.ini"

if [ ! -f "$SERVER_INI" ]; then
    echo "Fehler: server.ini nicht gefunden: $SERVER_INI" >&2
    echo "Bitte aus dem Instanzverzeichnis aufrufen." >&2
    exit 1
fi

read_ini() {
    python3 -c "
import configparser
c = configparser.RawConfigParser()
c.read('$SERVER_INI')
print(c.get('$1', '$2'))
"
}

export PGPASSWORD
PGPASSWORD=$(read_ini PortalDatabase password)

psql -h "$(read_ini PortalDatabase host)" -p "$(read_ini PortalDatabase port)" \
     -U "$(read_ini PortalDatabase user)" -d infoserver -At -F '|' -c "
SELECT 'c', table_name, column_name FROM information_schema.columns WHERE table_schema = 'infoserver'
UNION ALL
SELECT 's', sequence_name, '' FROM information_schema.sequences WHERE sequence_schema = 'infoserver'" |
python3 -c "
import re, sys
sql = open('$SCRIPT_DIR/base.sql').read()
want_cols = {}
for t, body in re.findall(r'CREATE TABLE infoserver\.(\w+) \((.*?)\n\);', sql, re.S):
    want_cols[t] = [m.group(1) for m in (re.match(r'\s+\"?(\w+)\"? ', l) for l in body.split('\n'))
                    if m and m.group(1) not in ('CONSTRAINT',)]
want_seqs = re.findall(r'CREATE SEQUENCE infoserver\.(\w+)', sql)

have_cols, have_seqs = {}, set()
for line in sys.stdin:
    kind, name, col = line.rstrip('\n').split('|')
    if kind == 'c': have_cols.setdefault(name, set()).add(col)
    else: have_seqs.add(name)

n = 0
for t, cols in sorted(want_cols.items()):
    if t not in have_cols:
        print(f'Tabelle fehlt:  {t}'); n += 1; continue
    for c in cols:
        if c not in have_cols[t]:
            print(f'Spalte fehlt:   {t}.{c}'); n += 1
for s in sorted(want_seqs):
    if s not in have_seqs:
        print(f'Sequenz fehlt:  {s}'); n += 1
print(f'{len(want_cols)} Tabellen und {len(want_seqs)} Sequenzen aus base.sql geprüft, {n} Abweichung(en).')
sys.exit(1 if n else 0)
"
