import { pbkdf2 as _pbkdf2, timingSafeEqual } from 'node:crypto';
import { promisify }           from 'node:util';
import { query, queryOne }     from './db.js';
import { config }              from './config.js';

const pbkdf2 = promisify(_pbkdf2);

// PBKDF2-SHA256, 20000 iterations, 64 bytes — same as Tcl's nettle-pbkdf2
export async function hashPassword(password) {
   const salt = Buffer.from(config.pWSalt, 'hex');
   const dk   = await pbkdf2(password, salt, 20000, 64, 'sha256');
   return dk.toString('hex');
}

// Authenticate login+password against is_users/is_persons.
// Returns the user row on success, null on failure.
export async function checkLogin(login, password) {
   if (!login || !password) return null;

   const row = await queryOne(`
      SELECT u.pid, u.pw, u.temppw, u.privileges, u.nickname, u.login, u.is_guest,
             p.name, p.firstname, p.email1
      FROM is_users u
      JOIN is_persons p ON p.pid = u.pid
      WHERE u.login = $1`, [login]);

   if (!row) return null;

   // SuperPass (only with server.ini [Auth] SuperPass=on): logs in as any account;
   // the caller writes a journal entry for row.viaSuperPass (routes/auth.js)
   if (config.superPass) {
      const a = Buffer.from(String(password)), b = Buffer.from(config.superPass);
      if (a.length === b.length && timingSafeEqual(a, b)) return { ...row, viaSuperPass: true };
   }

   const hash   = await hashPassword(password);
   const storedPw    = (row.pw     ?? '').replace(/\s+/g, '');
   const storedTmpPw = (row.temppw ?? '').replace(/\s+/g, '');

   if (hash === storedPw) {
      // Clear temppw if any
      if (row.temppw) {
         await query('UPDATE is_users SET temppw = $1 WHERE pid = $2', ['', row.pid]);
      }
      return row;
   }

   if (storedTmpPw && hash === storedTmpPw) {
      // Promote temppw to pw. initpw is cleared too: once a temppw has been
      // used to log in, it has become the real password, so any previously
      // displayed initial password (is_users.initpw) is no longer valid.
      await query("UPDATE is_users SET pw = temppw, temppw = $1, initpw = $1 WHERE pid = $2", ['', row.pid]);
      return row;
   }

   return null;
}

// Fetch the user's group memberships (ugmembers + pgmembers + base pseudo-groups + uid).
// Pseudo-groups: 1 = public, 2 = alle Benutzer (ohne Gäste), 3 = alle Benutzer und Gäste.
export async function fetchGroups(userid, isGuest = false) {
   const base   = isGuest ? [1n, 3n, BigInt(userid)] : [1n, 2n, 3n, BigInt(userid)];
   const ugRows = await query('SELECT ugid FROM is_ugmembers WHERE userid = $1', [userid]);
   const ugids  = ugRows.map(r => r.ugid);
   const pgRows = ugids.length
      ? await query('SELECT DISTINCT pgid FROM is_pgmembers WHERE ugid = ANY($1::bigint[])', [ugids])
      : [];
   return [
      ...base,
      ...ugids,
      ...pgRows.map(r => r.pgid),
   ].map(String);
}

const SESSION_TTL = 86400; // 24 h in seconds

// Write a new session to is_sessions after successful login.
export async function createSession(sid, row) {
   const groups   = await fetchGroups(row.pid, row.is_guest === true);

   // Aggregate privileges: user's own + from all member groups
   const ugRows   = await query('SELECT ugid FROM is_ugmembers WHERE userid = $1', [row.pid]);
   const ugids    = ugRows.map(r => r.ugid);
   const gpRows   = ugids.length
      ? await query(
           `SELECT unnest(privileges) AS priv
            FROM is_usergroups
            WHERE ugid = ANY($1::bigint[]) AND privileges IS NOT NULL`,
           [ugids])
      : [];
   const userPrivs  = Array.isArray(row.privileges)
      ? row.privileges
      : (row.privileges ?? '').split(' ').filter(Boolean);
   const groupPrivs = gpRows.map(r => r.priv).filter(Boolean);
   const allPrivs   = [...new Set([...userPrivs, ...groupPrivs])];
   const privText   = allPrivs.join(' ');

   const fullname  = `${row.firstname ?? ''} ${row.name ?? ''}`.trim();
   const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL;

   await query(`
      INSERT INTO is_sessions (sid, userid, lang, fullname, nickname, email1, groups, privileges, expires_at)
      VALUES ($1,$2,'de',$3,$4,$5,$6,$7,$8)
      ON CONFLICT (sid) DO UPDATE SET
         userid=$2, fullname=$3, nickname=$4, email1=$5,
         groups=$6, privileges=$7, expires_at=$8`,
      [sid, row.pid, fullname, row.nickname ?? '', row.email1 ?? '',
       groups.join(' '), privText, expiresAt]);

   return {
      sid, userid: String(row.pid), fullname,
      nickname: row.nickname ?? '', email1: row.email1 ?? '',
      groups, privileges: allPrivs,
      expiresAt,
   };
}

// Read a session from is_sessions. Returns null if not found or expired.
export async function readSession(sid) {
   if (!sid) return null;
   const row = await queryOne(
      'SELECT * FROM is_sessions WHERE sid = $1', [sid]);
   if (!row) return null;

   const now = Math.floor(Date.now() / 1000);
   if (row.expires_at < now) {
      await deleteSession(sid);
      return null;
   }

   // Refresh TTL
   await query('UPDATE is_sessions SET expires_at = $1 WHERE sid = $2',
      [now + SESSION_TTL, sid]);

   return {
      sid,
      userid:     String(row.userid),
      fullname:   row.fullname ?? '',
      nickname:   row.nickname ?? '',
      email1:     row.email1  ?? '',
      groups:     row.groups  ? row.groups.split(' ').filter(Boolean) : [],
      privileges: row.privileges ? row.privileges.split(' ').filter(Boolean) : [],
      expiresAt:  row.expires_at,
      memory:     row.memory  ?? {},
   };
}

// ── Session memory (cross-request key-value store per session) ───────────────

// Set a key in session memory.
export async function sessionMemorySet(sid, key, value) {
   if (!sid) return;
   await query(
      `UPDATE is_sessions SET memory = COALESCE(memory, '{}') || jsonb_build_object($1::text, $2::text) WHERE sid = $3`,
      [key, String(value), sid]);
}

// Get a key from session memory (reads DB directly for up-to-date value).
export async function sessionMemoryGet(sid, key, defaultVal = '') {
   if (!sid) return defaultVal;
   const row = await queryOne(
      `SELECT memory->$1 AS val FROM is_sessions WHERE sid = $2`, [key, sid]);
   if (!row || row.val === null || row.val === undefined) return defaultVal;
   // JSONB returns text as a JSON string "\"value\"" — unquote if needed
   const raw = String(row.val);
   try { return JSON.parse(raw); } catch { return raw; }
}

// Delete a key from session memory.
export async function sessionMemoryDelete(sid, key) {
   if (!sid) return;
   await query(
      `UPDATE is_sessions SET memory = COALESCE(memory, '{}') - $1 WHERE sid = $2`,
      [key, sid]);
}

// Get a key and immediately delete it (one-shot, e.g. flash messages).
export async function sessionMemoryRecall(sid, key, defaultVal = '') {
   const val = await sessionMemoryGet(sid, key, defaultVal);
   if (val !== defaultVal) await sessionMemoryDelete(sid, key);
   return val;
}

// Delete a session (logout).
export async function deleteSession(sid) {
   if (!sid) return;
   await query('DELETE FROM is_sessions WHERE sid = $1', [sid]).catch(() => {});
}

// Check whether the session user has read access to a given is_docs path.
// Returns:
//   'nosession'     — no valid session and doc requires login
//   'nopermission'  — logged in but not in the audience group
//   number > 0      — permission bitmask (access granted)
//
// Admin group (AdminAccounts) always gets full access.
const PERM_BITS = {
   audience:   1,
   publisher:  2 + 1 + 8,
   contribute: 4 + 1,
   upload:     8 + 1,
   owner:      16 + 1 + 8 + 2 + 4,
   observer:   32 + 1,
};
const ADMIN_GROUPS = (config.adminAccounts ?? '2005000').split(',').map(s => s.trim());

export async function checkAccess(docPath, session) {
   const row = await queryOne(
      'SELECT audience, contribute, upload, owner, publisher, observer FROM is_docs WHERE path = $1',
      [docPath]);

   if (!row) return 'nopermission';

   const audience = String(row.audience ?? '');

   if (!session?.userid) {
      if (audience === '1') return 1;  // public
      return 'nosession';
   }

   const groups = session.groups ?? [];

   // Admin accounts always have full Owner access
   for (const adac of ADMIN_GROUPS) {
      if (groups.includes(adac)) return PERM_BITS.owner;
   }

   // Accumulate permission bits
   let privs = 0;
   for (const [col, bits] of Object.entries(PERM_BITS)) {
      const gid = String(row[col] ?? '');
      if (gid && groups.includes(gid)) privs |= bits;
   }

   return privs || 'nopermission';
}

// Parse the sid= cookie value from a Cookie header string.
export function parseSidCookie(cookieHeader) {
   if (!cookieHeader) return null;
   const m = cookieHeader.match(/(?:^|;\s*)sid=([0-9a-fA-F]+)/i);
   return m ? m[1] : null;
}

// Build a Set-Cookie header value for the SID.
// Secure: Apache terminiert TLS auf Port 443 und proxied intern auf Node
// (seit dem Bind-Fix nur noch über 127.0.0.1 erreichbar) — die Cookie geht
// also nie unverschlüsselt über die Leitung.
export function buildSidCookie(sid, domain) {
   const expires = new Date(Date.now() + SESSION_TTL * 1000).toUTCString();
   return `sid=${sid}; Path=/; Expires=${expires}; HttpOnly; Secure; SameSite=Lax${domain ? `; Domain=${domain}` : ''}`;
}
