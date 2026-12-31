#!/bin/bash
# nc_sync.sh — Nextcloud-Shares (is_shares) per rclone in die Instanz synchronisieren
#
# Aufruf: nc_sync.sh [share_id]
#   Ohne Argument: alle aktivierten Shares (systemd-Timer nc_sync.timer)
#   Mit share_id:  nur dieser Share ("Jetzt synchronisieren" in der Verwaltung)
#
# Instanz: INSTANCE_DIR aus der Umgebung (setzt der Server beim Aufruf), sonst aus
# ../infoserver-node/instance.conf neben infoserver-base, wie beim Server selbst.
# Datenbank: Abschnitt [PortalDatabase] (host, port, db, user, password) der server.ini.
# Voraussetzung: rclone (https://rclone.org); keine rclone-Konfiguration nötig.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd)"
NODE_CONF="$(dirname "$(dirname "$SCRIPT_DIR")")/infoserver-node/instance.conf"

if [ -z "${INSTANCE_DIR:-}" ] && [ -f "$NODE_CONF" ]; then
    INSTANCE_DIR="$(awk -F= '/^[[:space:]]*INSTANCE_DIR[[:space:]]*=/{sub(/^[^=]+=/, ""); gsub(/^[ \t]+|[ \t\r]+$/, ""); print; exit}' "$NODE_CONF")"
fi
if [ -z "${INSTANCE_DIR:-}" ] || [ ! -d "$INSTANCE_DIR" ]; then
    echo "nc_sync.sh: INSTANCE_DIR fehlt (Umgebung oder $NODE_CONF)" >&2
    exit 1
fi

SERVER_INI="$INSTANCE_DIR/siteadmin/config/server.ini"
WORKBASE="$INSTANCE_DIR/works/content/de"
LOGFILE="$INSTANCE_DIR/log/nc_sync.log"
BISYNC_STATE_DIR="$INSTANCE_DIR/tmp/nc_bisync_state"
mkdir -p "$INSTANCE_DIR/log" "$BISYNC_STATE_DIR"

if ! command -v rclone >/dev/null; then
    echo "nc_sync.sh: rclone nicht installiert" >&2
    exit 1
fi

# Wert aus dem Abschnitt [PortalDatabase] der server.ini; nur das erste "key=" wird entfernt,
# der Wert darf "=" enthalten
get_ini() {
    awk -v key="$1" '
        /^\[/ { f = ($0 ~ /^\[PortalDatabase\][[:space:]]*$/); next }
        f && index($0, key "=") == 1 { sub(/^[^=]+=/, ""); gsub(/^[ \t]+|[ \t\r]+$/, ""); print; exit }
    ' "$SERVER_INI"
}

DB_HOST="$(get_ini host)";  DB_HOST="${DB_HOST:-localhost}"
DB_PORT="$(get_ini port)";  DB_PORT="${DB_PORT:-5432}"
DB_NAME="$(get_ini db)"
DB_USER="$(get_ini user)"
PGPASSWORD="$(get_ini password)"
export PGPASSWORD

log() {
    local msg
    msg="$(date '+%Y-%m-%d %H:%M:%S') $*"
    echo "$msg" >> "$LOGFILE"
    echo "$msg"
}

psql_q() {
    psql -X -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -t -A "$@"
}

FILTER_ID="${1:-}"
if [ -n "$FILTER_ID" ]; then
    FILTER_ID="$(echo "$FILTER_ID" | tr -dc '0-9')"
    [ -z "$FILTER_ID" ] && { log "ERROR: ungültige share_id"; exit 1; }
    EXTRA_WHERE="AND share_id = $FILTER_ID"
else
    EXTRA_WHERE=""
fi

# Spalten per ASCII-Unit-Separator trennen (vermeidet Konflikte mit Passwort-Sonderzeichen)
SEP=$'\x1f'
shares="$(psql_q -F "$SEP" -c \
    "SELECT share_id, auth_type, nc_url, token, nc_path, COALESCE(password,''), localname, sync_direction \
     FROM is_shares WHERE enabled = true $EXTRA_WHERE ORDER BY share_id" 2>&1)" || {
    log "ERROR: DB-Abfrage fehlgeschlagen: $(echo "$shares" | head -1)"
    exit 1
}

if [ -z "$shares" ]; then
    log "Keine aktivierten Shares gefunden."
    exit 0
fi

failed=0
trap 'rm -f "$BISYNC_STATE_DIR"/rclone.*.conf' EXIT
while IFS="$SEP" read -r share_id auth_type nc_url token nc_path pw_b64 localname sync_direction; do
    [ -z "$share_id" ] && continue

    local_path="$WORKBASE/nc.$localname"
    mkdir -p "$local_path"

    # Passwort ist base64-kodiert gespeichert
    if [ -n "$pw_b64" ]; then
        wdpass="$(printf '%s' "$pw_b64" | base64 -d 2>/dev/null || true)"
    else
        wdpass=""
    fi

    # WebDAV-URL von Nextcloud je nach auth_type
    if [ "$auth_type" = "link" ]; then
        webdav_url="${nc_url%/}/public.php/webdav/"
    else
        nc_path_clean="${nc_path#/}"
        webdav_url="${nc_url%/}/remote.php/webdav/${nc_path_clean%/}/"
    fi
    log "Starte Sync share_id=$share_id ($localname) sync_direction=$sync_direction ← $webdav_url"

    # Verbindung als benanntes Remote nc_<share_id> in einer temporären Konfiguration (Rechte 600):
    # Das Passwort steht so nicht in der Prozessliste, und der Name bleibt bei jedem Lauf gleich,
    # sodass bisync seine Listen wiederfindet (bei ":webdav:" mit Schaltern hängt rclone einen
    # Hash der jedes Mal anders verschleierten Zugangsdaten an).
    # vendor nextcloud: Änderungszeiten und Prüfsummen von Nextcloud nutzen (bisync braucht Änderungszeiten)
    rclone_conf="$(mktemp "$BISYNC_STATE_DIR/rclone.XXXXXX.conf")"   # mktemp: Rechte 600
    {
        echo "[nc_$share_id]"
        echo "type = webdav"
        echo "url = $webdav_url"
        echo "vendor = nextcloud"
        echo "user = $token"
        echo "pass = $(rclone obscure "$wdpass" 2>/dev/null || true)"
    } > "$rclone_conf"
    remote=("nc_$share_id:" "$local_path" --config "$rclone_conf" --verbose)

    if [ "$sync_direction" = "both" ]; then
        # 2-Wege-Sync; der erste Lauf braucht --resync (Marker-Datei je Share).
        # Ohne --create-empty-src-dirs: bisync kennt den Schalter erst ab rclone 1.64
        resync_marker="$BISYNC_STATE_DIR/resync_done_${share_id}"
        resync_flag=()
        if [ ! -f "$resync_marker" ]; then
            resync_flag=(--resync)
            log "  Erster bisync-Lauf: --resync wird verwendet"
        fi
        sync_output="$(rclone bisync "${remote[@]}" --workdir "$BISYNC_STATE_DIR" "${resync_flag[@]}" 2>&1)"
        sync_exit=$?
        if [ "$sync_exit" -eq 0 ] && [ ! -f "$resync_marker" ]; then
            touch "$resync_marker"
        fi
    else
        # 1-Wege-Sync Nextcloud → lokal
        sync_output="$(rclone sync "${remote[@]}" --create-empty-src-dirs 2>&1)"
        sync_exit=$?
    fi

    rm -f "$rclone_conf"

    ts="$(date -u '+%Y-%m-%d %H:%M:%S')"
    if [ "$sync_exit" -eq 0 ]; then
        sync_ok="true"
        log "  OK share_id=$share_id"
    else
        sync_ok="false"
        failed=$((failed + 1))
        log "  FEHLER share_id=$share_id (exit=$sync_exit)"
        log "  $(echo "$sync_output" | tail -3)"
    fi

    # Letzte 800 Zeichen der Ausgabe in die DB; Werte als psql-Variablen (keine SQL-Escapes nötig)
    sync_msg="$(printf '%s' "$sync_output" | tail -c 800)"
    psql_q -v ts="$ts" -v ok="$sync_ok" -v msg="$sync_msg" -v id="$share_id" > /dev/null <<'SQL' \
        || log "  ERROR: Status für share_id=$share_id nicht gespeichert"
UPDATE is_shares SET last_sync = :'ts', sync_ok = :'ok'::boolean, sync_msg = :'msg' WHERE share_id = :'id'::int;
SQL

done <<< "$shares"

log "nc_sync.sh abgeschlossen ($failed Fehler)."
[ "$failed" -eq 0 ]
