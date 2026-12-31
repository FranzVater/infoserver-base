import pg from 'pg';
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync } from 'fs';
import { config } from './config.js';

const { Pool, types } = pg;

// Return DATE columns as plain YYYY-MM-DD strings instead of Date objects.
// Without this, pg parses dates as UTC midnight, which shifts the day by one
// in timezones east of UTC (e.g. CEST = UTC+2).
types.setTypeParser(1082, v => v);

const INI_PATH = config.serverIni;

function readIni(file) {
   const cfg = {};
   let section = '';
   for (const line of readFileSync(file, 'utf8').split('\n')) {
      const s = line.trim();
      const secMatch = s.match(/^\[(.+)\]$/);
      if (secMatch) { section = secMatch[1]; cfg[section] ??= {}; continue; }
      const kvMatch = s.match(/^([^=]+)=(.*)$/);
      if (kvMatch) cfg[section][kvMatch[1].trim()] = kvMatch[2].trim();
   }
   return cfg;
}

const ini = readIni(INI_PATH);
const db  = ini['PortalDatabase'] ?? {};

const pool = new Pool({
   host:     db.host     ?? 'localhost',
   port:     parseInt(db.port ?? '5432'),
   database: db.db       ?? 'infoserver',
   user:     db.user     ?? 'infoserver',
   password: db.password ?? '',
});

// Fehler einer ruhenden Verbindung (z.B. PostgreSQL-Neustart) nur protokollieren;
// ohne Handler beendet das 'error'-Event den ganzen Prozess.
pool.on('error', e => process.stderr.write(`DB pool error: ${e.message}\n`));

// Verbindung der laufenden Transaktion (siehe beginTransaction); query() nutzt sie,
// solange sie offen ist, sonst eine beliebige freie Verbindung aus dem Pool
const txClient = new AsyncLocalStorage();

export async function query(sql, params = []) {
   const res = await (txClient.getStore() ?? pool).query(sql, params);
   return res.rows;
}

// Transaktion auf einer eigenen Verbindung: alle query()-Aufrufe derselben Anfrage
// laufen bis commit()/rollback() darüber. (BEGIN/COMMIT per pool.query landen auf
// beliebigen Verbindungen und wirken nicht.)
//    const tx = await beginTransaction();
//    try { …; await tx.commit(); } catch (e) { await tx.rollback(); … }
export async function beginTransaction() {
   const client = await pool.connect();
   try { await client.query('BEGIN'); }
   catch (e) { client.release(); throw e; }
   txClient.enterWith(client);
   let open = true;
   const end = async sql => {
      if (!open) return;
      open = false;
      try { await client.query(sql); }
      finally { txClient.enterWith(undefined); client.release(); }
   };
   return {
      commit:   () => end('COMMIT'),
      rollback: () => end('ROLLBACK').catch(() => {}),
   };
}

export async function queryOne(sql, params = []) {
   const rows = await query(sql, params);
   return rows[0] ?? null;
}

export default pool;
