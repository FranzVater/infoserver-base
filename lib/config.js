import { readFileSync, writeFileSync, mkdirSync, chownSync, statSync, unlinkSync, realpathSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// SERVER_DIR = launch directory; systemd sets WorkingDirectory=/home/portal/infoserver-node
const SERVER_DIR = process.cwd();

// Read key=value pairs from a file, ignoring comments and export lines
function readKeyValues(file) {
   const out = {};
   try {
      for (const line of readFileSync(file, 'utf8').split('\n')) {
         const s = line.trim();
         if (!s || s.startsWith('#') || s.startsWith('export ')) continue;
         const eq = s.indexOf('=');
         if (eq > 0) out[s.slice(0, eq).trim()] = s.slice(eq + 1).trim();
      }
   } catch { /* file absent: use defaults */ }
   return out;
}

// 1) INSTANCE_DIR from env, or from instance.conf in the server directory
const localConf  = readKeyValues(path.join(SERVER_DIR, 'instance.conf'));
// No default: guessing an instance would silently serve (or let a tool modify) the wrong one
const instanceDir = process.env.INSTANCE_DIR ?? localConf.INSTANCE_DIR;
if (!instanceDir) {
   console.error(`INSTANCE_DIR missing: set it in ${path.join(SERVER_DIR, 'instance.conf')} or in the environment`);
   process.exit(1);
}

// 2) Additional values from the instance config (PWSalt etc.)
const tclConf = readKeyValues(path.join(instanceDir, 'siteadmin', 'config', 'instance'));

// 3) Privileges section from server.ini (read synchronously)
const serverIniPath = path.join(instanceDir, 'siteadmin', 'config', 'server.ini');
const siteConf = (() => {
   const out = {};
   let section = '';
   try {
      for (const line of readFileSync(serverIniPath, 'utf8').split('\n')) {
         const s = line.trim();
         const m = s.match(/^\[(.+)\]$/);
         if (m) { section = m[1]; out[section] ??= {}; continue; }
         const kv = s.match(/^([^=]+)=(.*)$/);
         if (kv) (out[section] ??= {})[kv[1].trim()] = kv[2].trim();
      }
   } catch { /* server.ini absent: use defaults */ }
   return out;
})();

// Only the server process generates the random SuperPass and noauth token and writes
// them to tmp/. Tools (tools/*.js) import this module too and must not overwrite the
// files of the running server.
const isServer = path.basename(process.argv[1] ?? '') === 'server.js';

// SuperPass: master password that logs in as any account (lib/session.js checkLogin,
// every use goes to is_journal). Off unless server.ini [Auth] SuperPass=on; then the
// server generates a fresh random password on each start and writes it to tmp/superpass.
// There is no fixed value; when off, a leftover tmp/superpass is removed.
const superPassFile = path.join(instanceDir, 'tmp', 'superpass');
const superPassIni  = siteConf.Auth?.SuperPass ?? '';
const superPassOn   = /^(on|1|yes|true)$/i.test(superPassIni);
let superPass = '';
if (isServer) {
   if (superPassIni && !superPassOn)
      process.stderr.write('Warning: server.ini [Auth] SuperPass only accepts "on" (no fixed password); SuperPass is off\n');
   if (superPassOn) {
      superPass = randomBytes(16).toString('hex');
      try {
         mkdirSync(path.join(instanceDir, 'tmp'), { recursive: true });
         writeFileSync(superPassFile, superPass + '\n', { mode: 0o640 });
      } catch (e) {
         process.stderr.write(`Warning: could not write superpass file: ${e.message}\n`);
      }
   } else {
      try { unlinkSync(superPassFile); } catch { /* not there */ }
   }
}

// Noauth token: fresh token on every server start, written to tmp/noauth.
const noauthFile = path.join(instanceDir, 'tmp', 'noauth');
const noauthToken = isServer ? randomBytes(16).toString('hex') : '';
if (isServer) {
   try {
      mkdirSync(path.join(instanceDir, 'tmp'), { recursive: true });
      writeFileSync(noauthFile, noauthToken + '\n', { mode: 0o640 });
   } catch (e) {
      process.stderr.write(`Warning: could not write noauth file: ${e.message}\n`);
   }
}

// PWSalt (siteadmin/config/instance) salts the password hashes; without it every
// login would fail or be hashed without salt, so the server does not start.
const pWSalt = tclConf.PWSalt ?? '';
if (!/^[0-9a-fA-F]{16,}$/.test(pWSalt)) {
   const m = `PWSalt missing or invalid in ${path.join(instanceDir, 'siteadmin', 'config', 'instance')} (create: openssl rand -hex 8)`;
   if (isServer) { console.error(m); process.exit(1); }
   process.stderr.write(`Warning: ${m}\n`);
}

// Server secret: key material for signed image URLs (/node/imgserve), WOPI doc IDs and
// the encrypted copies of share links (lib/fileAccess.js). Never derived from PWSalt.
// server.ini [Auth] ServerSecret if set, else siteadmin/config/server_secret, created
// on first use (64 hex characters, mode 640, owner of siteadmin/config).
const serverSecretFile = path.join(instanceDir, 'siteadmin', 'config', 'server_secret');
function loadServerSecret() {
   const ini = siteConf.Auth?.ServerSecret ?? '';
   if (ini) return ini;
   try { return readFileSync(serverSecretFile, 'utf8').trim(); } catch { /* create below */ }
   const secret = randomBytes(32).toString('hex');
   try {
      writeFileSync(serverSecretFile, secret + '\n', { mode: 0o640, flag: 'wx' });
      try {
         const d = statSync(path.dirname(serverSecretFile));
         chownSync(serverSecretFile, d.uid, d.gid);
      } catch { /* not root: file belongs to this user already */ }
      return secret;
   } catch (e) {
      if (e.code === 'EEXIST') return readFileSync(serverSecretFile, 'utf8').trim();   // created concurrently
      console.error(`Cannot create ${serverSecretFile}: ${e.message}`);
      process.exit(1);
   }
}
const serverSecret = loadServerSecret();
if (serverSecret.length < 32) {
   console.error(`ServerSecret too short (min. 32 characters): server.ini [Auth] ServerSecret or ${serverSecretFile}`);
   process.exit(1);
}

export const config = {
   instanceDir,
   serverIni:     serverIniPath,
   workbase:      path.join(instanceDir, 'works',       'content'),
   // tools/ of infoserver-base (lib/ is a symlink there, so resolve the real path)
   ncSyncScript:  path.join(realpathSync(path.dirname(fileURLToPath(import.meta.url))), '..', 'tools', 'nc_sync.sh'),
   pWSalt,
   serverSecret,
   adminAccounts: tclConf.AdminAccounts ?? (siteConf.Privileges?.AdminAccounts ?? '2005000'),
   thisDomain:    tclConf.ThisDomain    ?? '',
   urlBase:       tclConf.URLBase       ?? 'coop',
   ownerAccount:  siteConf.Privileges?.OwnerAccount ?? '',
   upload:        siteConf.Upload ?? {},
   superPass,
   noauthToken,
};
