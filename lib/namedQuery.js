import { query as dbQuery, queryOne } from './db.js';

// Regex guards for safe SQL interpolation
const RE_INT  = /^-?\d+$/;
const RE_COL  = /^[a-zA-Z_][a-zA-Z0-9_.]*$/;

// Build a SQL IN-list from a comma-separated string of integer IDs.
// Falls back to (0) so the query returns nothing instead of crashing.
function intList(csv) {
   const ids = String(csv ?? '').split(',')
      .map(s => s.trim())
      .filter(s => RE_INT.test(s));
   return ids.length ? `(${ids.join(',')})` : '(0)';
}

// Fetch a named query template from is_queries, substitute $option(key) placeholders,
// and execute the result. opts keys:
//   groups / mygroups : comma-separated integer IDs  → substituted as (id1,id2,...)
//   sort / orderby    : column name (whitelisted)
//   userid            : single integer
//   status            : single-quoted string (e.g. 'Aktiv')
//   uuid              : alphanumeric string
export async function namedQuery(name, opts = {}) {
   const row = await queryOne('SELECT query FROM is_queries WHERE name = $1', [name]);
   if (!row) return [];

   let sql = row.query;

   for (const [key, val] of Object.entries(opts)) {
      const ph = `$option(${key})`;
      if (!sql.includes(ph)) continue;

      let safe;
      if (key === 'groups' || key === 'mygroups') {
         safe = intList(val);
      } else if (key === 'sort' || key === 'orderby') {
         safe = RE_COL.test(String(val)) ? val : 'name';
      } else if (key === 'userid') {
         safe = RE_INT.test(String(val)) ? String(val) : '0';
      } else if (key === 'status') {
         // e.g. "('Aktiv','Inaktiv')" already formatted, or a plain value
         safe = String(val);
      } else if (key === 'uuid') {
         safe = `'${String(val).replace(/'/g, "''")}'`;
      } else {
         safe = `'${String(val).replace(/'/g, "''")}'`;
      }
      sql = sql.replaceAll(ph, safe);
   }

   // Replace any remaining unsubstituted placeholders with safe fallbacks
   sql = sql
      .replace(/\$option\((?:groups|mygroups)\)/g, '(0)')
      .replace(/\$option\((?:sort|orderby)\)/g, 'name')
      .replace(/\$option\(userid\)/g, '0')
      .replace(/\$option\([^)]+\)/g, "''");

   return dbQuery(sql, []);
}

// Look up all group IDs (usergroups + peergroups) for a given user PID.
// Returns an array of bigint strings, always including 1 (public) and 2 (member).
export async function userGroupIds(pid) {
   const pidInt = RE_INT.test(String(pid ?? '')) ? String(pid) : null;
   const base   = ['1', '2'];
   if (!pidInt) return base;

   base.push(pidInt);

   const ugRows = await dbQuery(
      'SELECT ugid FROM is_ugmembers WHERE userid = $1', [pidInt]);
   const pgRows = await dbQuery(
      'SELECT pgid FROM is_pgmembers WHERE ugid = $1', [pidInt]);

   return [
      ...base,
      ...ugRows.map(r => String(r.ugid)),
      ...pgRows.map(r => String(r.pgid)),
   ];
}
