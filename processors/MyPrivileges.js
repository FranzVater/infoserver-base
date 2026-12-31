/**
 * @desc  Lists the privileges assigned to a user (directly and via groups).
 * @args  [-userid <int>  User ID to show (defaults to the session user).]
 * @example  #[MyPrivileges -userid $(user)]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { esc }       from '../lib/formHelper.js';

function pgArrayToJs(val) {
   if (Array.isArray(val)) return val;
   if (!val) return [];
   const s = String(val).trim().replace(/^\{/, '').replace(/\}$/, '');
   return s ? s.split(',').map(x => x.trim()).filter(x => x) : [];
}

export default async function MyPrivileges(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const opts = { userid: '' };
   Object.assign(opts, parseArgs(argsStr, urlP));

   const rawId  = opts.userid || urlP.id || urlP.userid || urlP.uid || ctx.session?.userid || '';
   const userid = parseInt(rawId || '0', 10);
   if (!userid || userid <= 0) return '';

   // All known privilege descriptions
   const privRows = await query('SELECT name, descr FROM is_privileges');
   const desc = {};
   for (const r of privRows) desc[r.name] = r.descr || r.name;

   const privSet = new Set();

   // From is_users directly
   const userRows = await query('SELECT privileges FROM is_users WHERE pid = $1', [userid]);
   if (userRows.length > 0) {
      for (const p of pgArrayToJs(userRows[0].privileges)) if (p) privSet.add(p);
   }

   // From usergroups
   const ugRows = await query(
      `SELECT ug.privileges
         FROM is_ugmembers um
         JOIN is_usergroups ug ON ug.ugid = um.ugid
        WHERE um.userid = $1`,
      [userid]
   );
   for (const r of ugRows) for (const p of pgArrayToJs(r.privileges)) if (p) privSet.add(p);

   // PeerGroups vergeben keine Privilegien (lib/session.js, PeergroupEditForm), nur Zugriff

   let out = '<ul>\n';
   for (const priv of [...privSet].sort()) {
      out += `<li>${esc(desc[priv] ?? priv)}</li>\n`;
   }
   out += '</ul>\n';
   return out;
}
