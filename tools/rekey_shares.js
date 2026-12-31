/**
 * Re-encrypts the stored copies of share links (is_page_shares.token_enc, password_enc)
 * with the key from the server secret. Until 2026-12 the key was derived from PWSalt.
 * Values that already decrypt with the new key are left alone, so the tool can run
 * again at any time (e.g. once more after the server restart).
 *
 * Aufruf aus infoserver-node:
 *   node --preserve-symlinks ../infoserver-base/tools/rekey_shares.js [--dry-run]
 */
import { createHash, createDecipheriv } from 'node:crypto';
import path                 from 'node:path';
import { pathToFileURL }    from 'node:url';

// Load lib/ via the cwd symlink (infoserver-node/lib) so that 'pg' resolves from infoserver-node/node_modules.
const lib = f => import(pathToFileURL(path.join(process.cwd(), 'lib', f)).href);
const { config }             = await lib('config.js');
const { query }              = await lib('db.js');
const { encShare, decShare } = await lib('fileAccess.js');

const dryRun = process.argv.includes('--dry-run');

// key of the old scheme (PWSalt, or the fixed fallback without PWSalt)
const legacyKey = createHash('sha256').update((config.pWSalt || 'pageshare-fallback') + '|pageshare').digest();
function decLegacy(stored) {
   try {
      const [iv, tag, enc] = String(stored).split('.').map(x => Buffer.from(x, 'base64url'));
      const d = createDecipheriv('aes-256-gcm', legacyKey, iv);
      d.setAuthTag(tag);
      return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
   } catch { return null; }
}

const rows = await query(
   `SELECT id, token_enc, password_enc FROM is_page_shares
     WHERE token_enc IS NOT NULL OR password_enc IS NOT NULL ORDER BY id`);

let done = 0, already = 0, failed = 0;
for (const r of rows) {
   const set = {};
   for (const col of ['token_enc', 'password_enc']) {
      if (!r[col]) continue;
      if (decShare(r[col]) !== null) { already++; continue; }
      const plain = decLegacy(r[col]);
      if (plain === null) { failed++; console.log(`  Freigabe ${r.id}: ${col} lässt sich nicht entschlüsseln`); continue; }
      set[col] = encShare(plain);
   }
   const cols = Object.keys(set);
   if (!cols.length) continue;
   done += cols.length;
   if (dryRun) { console.log(`  Freigabe ${r.id}: ${cols.join(', ')} würde neu verschlüsselt`); continue; }
   await query(
      `UPDATE is_page_shares SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`,
      [r.id, ...cols.map(c => set[c])]);
   console.log(`  Freigabe ${r.id}: ${cols.join(', ')} neu verschlüsselt`);
}
console.log(`${dryRun ? 'Probelauf: ' : ''}${done} neu verschlüsselt, ${already} bereits mit neuem Schlüssel, ${failed} nicht lesbar`);
process.exit(0);
