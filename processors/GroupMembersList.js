/**
 * @desc  Renders a configurable member list table for a usergroup with sortable columns and pagination.
 * @args  [-query <string>  Named query (default: ArbeitsgruppenMitglieder).]  [-sort <string>  Sort column.]  [-col1..col8 <string>  Column field names.]  [-colname1..colname8 <string>  Column headers.]
 * @example  #[GroupMembersList -query ArbeitsgruppenMitglieder -sort name]#
 */
import { parseArgs }   from '../lib/parseArgs.js';
import { namedQuery }  from '../lib/namedQuery.js';
import { esc }         from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

const SORT_WHITELIST = new Set(['name', 'vorname', 'telefon', 'handy', 'email1', 'role']);

export default async function GroupMembersList(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';
   const opts = {
      col1: 'name',   colname1: t('ui_col_name', lang),
      col2: 'vorname', colname2: t('group_col_firstname', lang),
      col3: '', colname3: '',
      col4: '', colname4: '',
      col5: '', colname5: '',
      col6: '', colname6: '',
      col7: '', colname7: '',
      col8: '', colname8: '',
      h2: '', h3: '', h4: '', h5: '', h6: '',
      query: 'ArbeitsgruppenMitglieder',
      sort: 'name',
      groups: '',
   };
   Object.assign(opts, parseArgs(argsStr, urlP));
   // URL params override processor args (same as Tcl SetOptions + dict loop)
   for (const k of Object.keys(opts)) {
      if (urlP[k] != null) opts[k] = urlP[k];
   }

   const groups = opts.groups || urlP.groups || '';
   if (!groups) return `<div class="error">${t('grpmembers_no_group', lang)}</div>`;

   const sort = SORT_WHITELIST.has(opts.sort) ? opts.sort : 'name';
   const rows = await namedQuery(opts.query, { groups, sort });

   let out = '';
   for (const h of ['h2', 'h3', 'h4', 'h5', 'h6']) {
      if (opts[h]) out += `<${h}>${esc(opts[h])}</${h}>\n`;
   }

   // Collect active columns
   const cols = [];
   for (let i = 1; i <= 8; i++) {
      if (!opts[`col${i}`]) break;
      cols.push({ field: opts[`col${i}`], label: opts[`colname${i}`] });
   }

   out += '<table class="table_fine">\n<tr>';
   for (const c of cols) out += `<th>${esc(c.label)}</th>`;
   out += '</tr>\n';

   for (const r of rows) {
      out += '<tr>';
      for (const c of cols) {
         const v = r[c.field] ?? '';
         if (c.field === 'telefon') {
            const tel = r.telefon ?? '';
            const mob = r.handy ?? '';
            const cell = tel ? (mob ? `${esc(tel)}<br>${esc(mob)}` : esc(tel)) : esc(mob);
            out += `<td>${cell}</td>`;
         } else if (c.field === 'email') {
            out += `<td><a href="mailto:${esc(v)}">${esc(v)}</a></td>`;
         } else {
            out += `<td>${esc(String(v))}</td>`;
         }
      }
      out += '</tr>\n';
   }
   out += '</table>\n';
   return out;
}
