#!/bin/bash
# Datenbankmigrationen für eine Infoserver-Instanz anwenden.
# Aufruf aus dem Instanzverzeichnis:
#   ../infoserver-base/schema/migrate.sh [--dry-run]
#
# --dry-run zeigt nur an, welche Migrationen noch ausstehend sind.
#
# Angewendet werden die Migrationen in migrations/ und danach die der Module aus
# modules.json der Instanz (<modulverzeichnis>/schema/migrations/). Module stehen neben
# der Instanz (../infoserver-mod-<name>); ihre Migrationen werden als <name>/<datei>
# in is_schema_migrations eingetragen, z.B. buchhaltung/0001_drop_bb_documents_settled.sql.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MIGRATIONS_DIR="$SCRIPT_DIR/migrations"
SERVER_INI="$(pwd)/siteadmin/config/server.ini"
DRY_RUN=0

if [ "${1:-}" = "--dry-run" ]; then
    DRY_RUN=1
fi

if [ ! -f "$SERVER_INI" ]; then
    echo "Fehler: server.ini nicht gefunden: $SERVER_INI" >&2
    echo "Bitte aus dem Instanzverzeichnis aufrufen." >&2
    exit 1
fi

# Konfiguration aus server.ini lesen
read_ini() {
    python3 -c "
import configparser
c = configparser.RawConfigParser()
c.read('$SERVER_INI')
print(c.get('$1', '$2'))
"
}

DB_HOST=$(read_ini PortalDatabase host)
DB_PORT=$(read_ini PortalDatabase port)
DB_USER=$(read_ini PortalDatabase user)
DB_NAME=$(read_ini PortalDatabase db 2>/dev/null || echo infoserver)
export PGPASSWORD
PGPASSWORD=$(read_ini PortalDatabase password)

psql_run() {
    psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" "$@"
}

# Migrations-Tabelle anlegen falls nicht vorhanden
psql_run -q -c "
SET client_min_messages TO warning;
CREATE TABLE IF NOT EXISTS infoserver.is_schema_migrations (
    id          serial      PRIMARY KEY,
    name        text        NOT NULL UNIQUE,
    applied_at  timestamptz NOT NULL DEFAULT now()
);"

# Migrationen eines Verzeichnisses in sortierter Reihenfolge prüfen und anwenden;
# $2 ist das Präfix des Namens in is_schema_migrations ("" für infoserver-base)
PENDING=0
apply_dir() {
    local dir="$1" prefix="$2" f name applied
    for f in $(ls "$dir"/*.sql 2>/dev/null | sort); do
        name="$prefix$(basename "$f")"
        applied=$(psql_run -t -c \
            "SELECT count(*) FROM infoserver.is_schema_migrations WHERE name = '$name';" \
            | tr -d ' \n')
        if [ "$applied" = "0" ]; then
            PENDING=1
            if [ "$DRY_RUN" = "1" ]; then
                echo "AUSSTEHEND: $name"
            else
                echo "Anwenden: $name ..."
                psql_run -q -v ON_ERROR_STOP=1 -f "$f"
                psql_run -q -c \
                    "INSERT INTO infoserver.is_schema_migrations (name) VALUES ('$name');"
                echo "  OK: $name"
            fi
        else
            echo "Übersprungen (bereits angewendet): $name"
        fi
    done
}

apply_dir "$MIGRATIONS_DIR" ""

MODULES_JSON="$(pwd)/modules.json"
if [ -f "$MODULES_JSON" ]; then
    for mod in $(python3 -c "
import json
for m in json.load(open('$MODULES_JSON')).get('modules', []):
    print(m['name'])
"); do
        mod_dir="$(dirname "$(pwd)")/$mod"
        if [ ! -d "$mod_dir" ]; then
            echo "WARNUNG: Modul $mod nicht gefunden: $mod_dir" >&2
            continue
        fi
        apply_dir "$mod_dir/schema/migrations" "${mod#infoserver-mod-}/"
    done
fi

if [ "$DRY_RUN" = "1" ] && [ "$PENDING" = "0" ]; then
    echo "Alle Migrationen bereits angewendet."
fi

if [ "$DRY_RUN" = "0" ]; then
    echo ""
    echo "Migration abgeschlossen."
fi
