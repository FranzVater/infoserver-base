#!/bin/bash
# Basisschema (schema/base.sql) aus der Datenbank einer Instanz neu erzeugen.
# Aufruf aus dem Instanzverzeichnis, nachdem migrate.sh gelaufen ist:
#   ../infoserver-base/schema/dump_base.sh
#
# base.sql enthält nur die Struktur der Kerntabellen und Views (infoserver.is_*), keine
# Daten. Tabellen der Module (bb_*, die is_*-Tabellen aus module.json "tables" der Module
# in modules.json) stehen in deren schema/install.sql, Tabellen
# einer einzelnen Instanz in deren schema/instance.sql.
# Neue Instanz: base.sql einspielen, dann migrate.sh; alle Migrationen sind wiederholbar
# und setzen dabei auch Grunddaten (Prozessoren, Privilegien, Crawler-Konto).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_INI="$(pwd)/siteadmin/config/server.ini"
OUT="$SCRIPT_DIR/base.sql"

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

# Tabellen der Module aus modules.json (module.json "tables") gehören in deren install.sql
EXCLUDE=()
if [ -f "$(pwd)/modules.json" ]; then
    for t in $(python3 -c "
import json, os
inst = os.getcwd()
for m in json.load(open('modules.json')).get('modules', []):
    mj = os.path.join(os.path.dirname(inst), m['name'], 'module.json')
    if os.path.exists(mj):
        print('\\n'.join(json.load(open(mj)).get('tables', [])))
"); do
        EXCLUDE+=(-T "infoserver.$t" -T "infoserver.${t}_*_seq")
    done
fi

{
    echo "-- Infoserver Basisschema: Kerntabellen und Views (infoserver.is_*), ohne Daten."
    echo "-- Erzeugt mit schema/dump_base.sh; nicht von Hand bearbeiten, Änderungen als Migration."
    echo "-- Einspielen: psql -U infoserver -d infoserver -f base.sql, danach schema/migrate.sh"
    echo
    echo "CREATE SCHEMA IF NOT EXISTS infoserver;"
    echo "CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA infoserver;"
    echo
    # \restrict/\unrestrict tragen einen Zufallsschlüssel je Dump; ohne sie bleibt die Datei
    # zwischen zwei Läufen vergleichbar
    pg_dump -h "$(read_ini PortalDatabase host)" -p "$(read_ini PortalDatabase port)" \
            -U "$(read_ini PortalDatabase user)" -d infoserver \
            --schema-only --no-owner --no-privileges -t 'infoserver.is_*' "${EXCLUDE[@]}" \
        | grep -v '^\\\(un\)\?restrict ' | sed '/^-- Dumped from/d; /^-- Dumped by/d'
} > "$OUT.tmp"
mv "$OUT.tmp" "$OUT"
echo "geschrieben: $OUT ($(grep -c '^CREATE TABLE' "$OUT") Tabellen, $(grep -c '^CREATE VIEW' "$OUT") Views)"
