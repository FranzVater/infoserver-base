/**
 * @desc  Lists the groups a user belongs to with optional leave actions.
 * @args  [-userid <int>  User ID to show (defaults to the session user).]
 * @example  #[MyGroups -userid $(user)]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { esc, postOnClick } from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

export default async function MyGroups(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';
   const opts = { userid: '' };
   Object.assign(opts, parseArgs(argsStr, urlP));

   const rawId = opts.userid || urlP.id || urlP.userid || urlP.uid || ctx.session?.userid || '';
   const userid = parseInt(rawId || '0', 10);
   if (!userid || userid <= 0) return '';

   const pageurl = ctx.url ?? '';
   const action  = urlP.action ?? '';

   // Handle leave actions — only allowed for the session user themselves
   if (userid === parseInt(ctx.session?.userid || '0', 10)) {
      if (action === 'leaveug' && urlP.ugid) {
         await query('DELETE FROM is_ugmembers WHERE userid = $1 AND ugid = $2',
            [userid, urlP.ugid]);
         ctx.redirect = pageurl;
         return '';
      }
      if (action === 'leavepg' && urlP.pgid) {
         await query('DELETE FROM is_pgmembers WHERE ugid = $1 AND pgid = $2',
            [userid, urlP.pgid]);
         ctx.redirect = pageurl;
         return '';
      }
   }

   // Usergroups the user belongs to directly
   const ugRows = await query(
      `SELECT ug.ugid, ug.nickname, ug.name
         FROM is_ugmembers um
         JOIN is_usergroups ug ON ug.ugid = um.ugid
        WHERE um.userid = $1`,
      [userid]
   );

   // Peergroups the user belongs to directly (ugid column = userid for personal membership)
   const pgDirectRows = await query(
      `SELECT pg.pgid, pg.nickname
         FROM is_pgmembers pm
         JOIN is_peergroups pg ON pg.pgid = pm.pgid
        WHERE pm.ugid = $1`,
      [userid]
   );

   // Peergroups via usergroup memberships
   const ugids = ugRows.map(r => r.ugid);
   let pgViaUgRows = [];
   if (ugids.length > 0) {
      pgViaUgRows = await query(
         `SELECT DISTINCT pg.pgid, pg.nickname, ug.nickname AS via_name
            FROM is_pgmembers pm
            JOIN is_peergroups  pg ON pg.pgid = pm.pgid
            JOIN is_usergroups  ug ON ug.ugid  = pm.ugid
           WHERE pm.ugid = ANY($1)`,
         [ugids]
      );
   }

   const leaveLink = (action, idParam, idVal) =>
      `<a href="${esc(pageurl)}?action=${action}&amp;${idParam}=${idVal}"
          onclick="${postOnClick(t('mygroups_confirm_leave', lang))}"
          style="font-size:0.85em;color:#c00;">${t('mygroups_leave', lang)}</a>`;

   let out = `<table class="table_fine">\n`
           + `<tr><th>${t('appt_col_kind', lang)}</th><th>${t('ui_col_name', lang)}</th><th>ID</th><th>${t('mygroups_col_via', lang)}</th><th></th></tr>\n`;
   for (const r of ugRows)
      out += `<tr><td>ug</td><td>${esc(r.nickname)}</td><td>${r.ugid}</td><td></td>`
           + `<td>${leaveLink('leaveug', 'ugid', r.ugid)}</td></tr>\n`;
   for (const r of pgDirectRows)
      out += `<tr><td>pg</td><td>${esc(r.nickname)}</td><td>${r.pgid}</td><td>${t('mygroups_direct', lang)}</td>`
           + `<td>${leaveLink('leavepg', 'pgid', r.pgid)}</td></tr>\n`;
   for (const r of pgViaUgRows)
      out += `<tr><td>pg</td><td>${esc(r.nickname)}</td><td>${r.pgid}</td><td>${esc(r.via_name)}</td><td></td></tr>\n`;
   out += `</table>\n`;
   return out;
}
