/**
 * @desc  Manages which peergroups include a usergroup as a member (whitelist management).
 * @args  [-groups <int>  Usergroup ID.]
 * @example  #[GroupWhiteListForm -groups $(groups)]#
 */
import { parseArgs }        from '../lib/parseArgs.js';
import { query, queryOne } from '../lib/db.js';
import { esc }             from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

// Manages which peergroups include this usergroup as a member.
export default async function GroupWhiteListForm(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';
   const opts = { groups: '', nameprefix: '', action: '' };
   Object.assign(opts, parseArgs(argsStr, urlP));

   let ugid = parseInt(urlP.ugid ?? opts.groups ?? urlP.id ?? '0', 10);
   if (!ugid && urlP.uuid) {
      const row = await queryOne('SELECT ugid FROM is_usergroups WHERE uuid=$1', [urlP.uuid]);
      ugid = row?.ugid ?? 0;
   }

   if (!ugid) {
      return `<div class="info">${t('grpwl_no_group', lang, 'Whitelist nur für bestehende Gruppen verfügbar.')}</div>\n`;
   }

   const action = opts.action || urlP.action || '';
   const prefixList = opts.nameprefix ? opts.nameprefix.split(',').map(s => s.trim()).filter(s => s) : [];

   // Save peergroup memberships
   if (action === 'updatewhitelist') {
      const pgIds = Object.keys(urlP)
         .filter(k => k.startsWith('inpg_'))
         .map(k => parseInt(k.slice('inpg_'.length), 10))
         .filter(n => n > 0);

      try {
         await query('DELETE FROM is_pgmembers WHERE ugid=$1', [ugid]);
         for (const pgid of pgIds) {
            await query('INSERT INTO is_pgmembers (pgid, ugid) VALUES ($1,$2) ON CONFLICT DO NOTHING', [pgid, ugid]);
         }
      } catch (e) {
         return `<div class="error">${esc(e.message)}</div>\n`;
      }
   }

   // Load all peergroups (optionally filtered by nameprefix)
   let pgWhere = '';
   const pgParams = [];
   if (prefixList.length) {
      const conds = prefixList.map((_, i) => `name LIKE $${i + 1}`);
      pgParams.push(...prefixList.map(p => `${p}.%`));
      pgWhere = `WHERE ${conds.join(' OR ')}`;
   }
   const allPg = await query(`SELECT pgid, nickname, name FROM is_peergroups ${pgWhere} ORDER BY nickname`, pgParams);

   // Current memberships
   const memberRows = await query('SELECT pgid FROM is_pgmembers WHERE ugid=$1', [ugid]);
   const memberSet  = new Set(memberRows.map(r => r.pgid));

   let out = `<h4>${t('grpwl_title', lang, 'PeerGroup-Mitgliedschaften (Whitelist):')}</h4>\n`
           + `<form action="edit.html?ugid=${ugid}&action=updatewhitelist" method="post" accept-charset="UTF-8">\n`
           + `<div style="margin-left:10px">\n`
           + `<table class="table_fine">\n`
           + `<tr><th>${t('grpwl_col_id', lang, 'ID')}</th><th>${t('grpwl_col_nick', lang, 'Spitzname')}</th><th>${t('grpwl_col_name', lang, 'Name')}</th><th>${t('grpwl_col_member', lang, 'Mitglied')}</th></tr>\n`;

   for (const pg of allPg) {
      const isMem = memberSet.has(pg.pgid);
      out += `<tr>`
           + `<td>${pg.pgid}</td>`
           + `<td>${esc(pg.nickname)}</td>`
           + `<td>${esc(pg.name)}</td>`
           + `<td><input type="checkbox" name="inpg_${pg.pgid}" value="1"${isMem ? ' checked' : ''}></td>`
           + `</tr>\n`;
   }

   out += `<tr><td colspan="4"><div class="form_in">\n`
        + `<input type="submit" value="${esc(t('but_submit', lang, 'Abschicken'))}">\n`
        + `<input type="reset"  value="${esc(t('but_reset', lang, 'Zurücksetzen'))}">\n`
        + `</div></td></tr>\n`
        + `</table>\n</div>\n</form>\n`;

   return out;
}
