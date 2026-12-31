/**
 * @desc  Manages group membership: lists current members and lets admins add or remove users.
 * @args  [-groups <int>  Usergroup ID.]
 * @example  #[GroupMembersForm -groups $(groups)]#
 */
import { parseArgs }        from '../lib/parseArgs.js';
import { query, queryOne } from '../lib/db.js';
import { esc }             from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

export default async function GroupMembersForm(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';
   const opts = { groups: '', nameprefix: '', action: '' };
   Object.assign(opts, parseArgs(argsStr, urlP));

   // Group identifier: ugid from URL, or groups param, or uuid lookup
   let ugid = parseInt(urlP.ugid ?? opts.groups ?? urlP.id ?? '0', 10);
   if (!ugid && urlP.uuid) {
      const row = await queryOne('SELECT ugid FROM is_usergroups WHERE uuid=$1', [urlP.uuid]);
      ugid = row?.ugid ?? 0;
   }

   if (!ugid) {
      return `<div class="info">${t('grpmem_no_group', lang, 'Mitglieder können nur für bestehende Gruppen verwaltet werden.')}</div>\n`;
   }

   const action = opts.action || urlP.action || '';

   // Save: update is_ugmembers based on checkbox submissions
   if (action === 'updatemembers') {
      const memberIds = Object.keys(urlP)
         .filter(k => k.startsWith('ismember_'))
         .map(k => parseInt(k.slice('ismember_'.length), 10))
         .filter(n => n > 0);
      const fettIds = new Set(
         Object.keys(urlP)
            .filter(k => k.startsWith('isfett_'))
            .map(k => parseInt(k.slice('isfett_'.length), 10))
            .filter(n => n > 0)
      );

      try {
         await query('DELETE FROM is_ugmembers WHERE ugid=$1', [ugid]);
         for (const pid of memberIds) {
            const role = fettIds.has(pid) ? 'fett' : '';
            await query('INSERT INTO is_ugmembers (ugid, userid, roles) VALUES ($1,$2,$3)', [ugid, pid, role]);
         }
      } catch (e) {
         return `<div class="error">${esc(e.message)}</div>\n`;
      }
   }

   // Load all users and current members
   const allUsers = await query(
      `SELECT p.pid, p.firstname, p.name
         FROM is_persons p
         JOIN is_users u ON u.pid = p.pid
        WHERE u.status = 1
        ORDER BY p.name, p.firstname`
   );

   const memberRows = await query(
      'SELECT userid, roles FROM is_ugmembers WHERE ugid=$1', [ugid]
   );
   const memberSet = new Map(memberRows.map(r => [r.userid, r.roles]));

   let out = `<h4>${t('grpmem_title', lang, 'Persönliche Mitglieder:')}</h4>\n`
           + `<form action="edit.html?ugid=${ugid}&action=updatemembers" method="post" accept-charset="UTF-8">\n`
           + `<div style="margin-left:10px">\n`
           + `<table class="table_fine">\n`
           + `<tr><th>${t('grpmem_col_id', lang, 'ID')}</th><th>${t('grpmem_col_first', lang, 'Vorname')}</th><th>${t('grpmem_col_last', lang, 'Name')}</th><th>${t('grpmem_col_member', lang, 'Mitglied')}</th><th>${t('grpmem_col_fett', lang, 'Fett')}</th></tr>\n`;

   for (const u of allUsers) {
      const pid    = u.pid;
      const isMem  = memberSet.has(pid);
      const isFett = memberSet.get(pid) === 'fett';
      out += `<tr>`
           + `<td>${pid}</td>`
           + `<td>${esc(u.firstname)}</td>`
           + `<td>${esc(u.name)}</td>`
           + `<td><input type="checkbox" name="ismember_${pid}" value="1"${isMem ? ' checked' : ''}></td>`
           + `<td><input type="checkbox" name="isfett_${pid}"   value="1"${isFett ? ' checked' : ''}></td>`
           + `</tr>\n`;
   }

   out += `<tr><td colspan="5"><div class="form_in">\n`
        + `<input type="submit" value="${esc(t('but_submit', lang, 'Abschicken'))}">\n`
        + `<input type="reset"  value="${esc(t('but_reset', lang, 'Zurücksetzen'))}">\n`
        + `</div></td></tr>\n`
        + `</table>\n</div>\n</form>\n`;

   return out;
}
