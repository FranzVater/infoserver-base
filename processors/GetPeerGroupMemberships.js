/**
 * @desc  Lists the peergroups that a given usergroup (member) belongs to.
 * @args  -member <int>  Usergroup ID to look up.  [-adminlink 1  Wrap names in admin edit links.]
 * @example  #[GetPeerGroupMemberships -member $(groups)]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { esc }       from '../lib/formHelper.js';

export default async function GetPeerGroupMemberships(ctx, argsStr) {
   const urlParams = ctx.params ?? {};
   const defaults = { infolink: '0', adminlink: '0', ugid: '', member: '' };
   Object.assign(defaults, parseArgs(argsStr, urlParams));
   const opts = defaults;

   if (!opts.member) return '';

   const rows = await query(
      `SELECT uuid, is_pgmembers.pgid, name, nickname
       FROM is_pgmembers
       INNER JOIN is_peergroups ON is_peergroups.pgid = is_pgmembers.pgid
       WHERE ugid = $1`,
      [opts.member]
   );

   let out = '';
   for (const row of rows) {
      if (opts.adminlink === '1' || opts.adminlink === 1) {
         out += `<p><a href="../portal.admin.peergroups/edit.html?uuid=${esc(row.uuid)}">${esc(row.nickname)}</a></p>\n`;
      } else {
         out += `<p>${esc(row.nickname)}</p>\n`;
      }
   }
   return out;
}
