#!/bin/bash
# Erstes Admin-Konto einer neuen Instanz anlegen: Person, Benutzer, Mitglied der
# Portal-Admins (2005000). Aufruf aus dem Instanzverzeichnis, nach seed.sql und migrate.sh:
#   ../infoserver-base/schema/create_admin.sh <login> "<Vorname>" "<Nachname>" [<email>]
# Das Passwort wird abgefragt. Das Passwort-Hash entspricht lib/session.js hashPassword
# (PBKDF2-SHA256, 20000 Runden, 64 Bytes, Salt PWSalt aus siteadmin/config/instance).
# Datenbank aus server.ini [PortalDatabase] db (Standard infoserver); INFOSERVER_DB überschreibt sie.

set -euo pipefail

if [ $# -lt 3 ]; then
    echo "Aufruf: $0 <login> <Vorname> <Nachname> [<email>]" >&2
    exit 1
fi

SERVER_INI="$(pwd)/siteadmin/config/server.ini"
INSTANCE_CONF="$(pwd)/siteadmin/config/instance"
for f in "$SERVER_INI" "$INSTANCE_CONF"; do
    if [ ! -f "$f" ]; then
        echo "Fehler: $f nicht gefunden. Bitte aus dem Instanzverzeichnis aufrufen." >&2
        exit 1
    fi
done

read -rsp "Passwort für $1: " PW1; echo
read -rsp "Passwort wiederholen: " PW2; echo
if [ "$PW1" != "$PW2" ] || [ -z "$PW1" ]; then
    echo "Fehler: Passwörter leer oder verschieden." >&2
    exit 1
fi

# Hash und DB-Zugang berechnen; die Werte gehen unten als psql-Variablen hinein, nicht in
# den SQL-Text
eval "$(ADMIN_PW="$PW1" python3 - "$SERVER_INI" "$INSTANCE_CONF" "$@" <<'EOF'
import configparser, hashlib, os, shlex, sys
ini_path, conf_path, login, first, last = sys.argv[1:6]
email = sys.argv[6] if len(sys.argv) > 6 else ''
ini = configparser.RawConfigParser(); ini.read(ini_path)
salt = ''
for line in open(conf_path, encoding='utf-8'):
    line = line.strip()
    if line.startswith('PWSalt='):
        salt = line.split('=', 1)[1].strip()
if not salt:
    sys.exit('Fehler: PWSalt fehlt in siteadmin/config/instance')
pw = hashlib.pbkdf2_hmac('sha256', os.environ['ADMIN_PW'].encode(), bytes.fromhex(salt), 20000, 64).hex()
db = ini['PortalDatabase']
for k, v in [('DB_HOST', db['host']), ('DB_PORT', db.get('port', '5432')), ('DB_USER', db['user']),
             ('DB_PASS', db['password']), ('DB_NAME', db.get('db', 'infoserver')), ('PW_HASH', pw)]:
    print(f'{k}={shlex.quote(v)}')
EOF
)"
unset PW1 PW2

export PGPASSWORD="$DB_PASS"
PSQL=(psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "${INFOSERVER_DB:-$DB_NAME}" -q -v ON_ERROR_STOP=1)

taken=$("${PSQL[@]}" -At -v login="$1" <<'EOF'
SELECT count(*) FROM infoserver.is_users WHERE login = :'login' OR nickname = :'login';
EOF
)
if [ "$taken" != "0" ]; then
    echo "Fehler: Login oder Nickname $1 bereits vergeben." >&2
    exit 1
fi

"${PSQL[@]}" -v login="$1" -v first="$2" -v last="$3" -v email="${4:-}" -v pwhash="$PW_HASH" <<'EOF'
BEGIN;
SELECT nextval('infoserver.is_persons_pid_seq') AS pid \gset
INSERT INTO infoserver.is_persons (pid, uuid, name, firstname, displayname, email1)
VALUES (:pid, gen_random_uuid()::text, :'last', :'first', :'first' || ' ' || :'last', NULLIF(:'email', ''));
INSERT INTO infoserver.is_users (pid, nickname, login, entrydate, status, pw, privileges)
VALUES (:pid, :'login', :'login', current_date, 1, :'pwhash', '{}');
INSERT INTO infoserver.is_ugmembers (ugid, userid) VALUES (2005000, :pid);
COMMIT;
\echo 'Admin-Konto angelegt: pid' :pid
EOF
