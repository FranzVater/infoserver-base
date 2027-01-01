/**
 * @desc  Renders an admin table of usergroups or peergroups with configurable columns and edit links.
 * @args  [-kind usergroup|peergroup  Which table to show (default: usergroup).]  [-editlink <url>  Edit link target.]  [-columns <pairs>  Space-separated field/header pairs (only columns from ALLOWED_COLS).]  [-nameprefix <a,b>  Only groups named a.* or b.*.]  [-sort <col>]  Needs privilege group_admin.
 * @example  #[GroupsAdminTable -kind usergroup -editlink edit.html]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { parseColumns, argWarnings, isGroupAdmin } from '../lib/adminTable.js';
import { t }               from '../lib/texts.js';

// Standardspalten ohne -columns: name, email, descr (gidCol + 'ID' kommt davor)
const defaultCols = lang => ({ cols: ['name', 'email', 'descr'],
   labels: [t('ui_col_name', lang), t('ps_col_email1', lang), t('ui_col_descr', lang)], bad: [] });

function esc(v) {
   if (v == null) return '';
   return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const ALLOWED_COLS = {
   usergroup: new Set(['ugid', 'uuid', 'name', 'nickname', 'descr', 'email', 'admin', 'isteam', 'notes', 'tags']),
   peergroup: new Set(['pgid', 'uuid', 'name', 'nickname', 'descr', 'email', 'admin', 'tags']),
};

export default async function GroupsAdminTable(ctx, argsStr) {
   if (!isGroupAdmin(ctx)) return '';
   const urlParams = ctx.params ?? {};
   const opts = parseArgs(argsStr, urlParams);

   const kind     = opts.kind === 'peergroup' ? 'peergroup' : 'usergroup';
   const table    = kind === 'peergroup' ? 'is_peergroups' : 'is_usergroups';
   const gidCol   = kind === 'peergroup' ? 'pgid' : 'ugid';
   const editlink = opts.editlink !== undefined ? opts.editlink : 'edit.html';

   const lang = ctx.lang ?? 'de';
   const { cols, labels, bad } = opts.columns ? parseColumns(opts.columns, ALLOWED_COLS[kind]) : defaultCols(lang);
   const userCols   = [gidCol, ...cols];
   const userLabels = ['ID', ...labels];

   const allowedSort = new Set([gidCol, 'uuid', ...userCols]);

   let sort = opts.sort ?? 'name';
   if (urlParams.sort) {
      sort = allowedSort.has(urlParams.sort) ? urlParams.sort : sort;
   }
   if (sort && !allowedSort.has(sort)) sort = 'name';

   const conditions = [];
   const params = [];

   if (opts.nameprefix) {
      const prefixes = opts.nameprefix.split(',').map(p => p.trim()).filter(Boolean);
      if (prefixes.length > 0) {
         const likeClauses = prefixes.map(p => {
            params.push(`${p}.%`);
            return `name LIKE $${params.length}`;
         });
         conditions.push(`(${likeClauses.join(' OR ')})`);
      }
   }

   const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
   const orderBy = `ORDER BY ${sort}`;

   const selectCols = ['uuid', gidCol, ...userCols].join(', ');
   const sql = `SELECT ${selectCols} FROM ${table} ${whereClause} ${orderBy}`;

   const rows = await query(sql, params);

   let out = argWarnings('GroupsAdminTable', bad, opts);
   out += '<table class="table_fine">\n<tr>';
   for (let i = 0; i < userCols.length; i++) {
      out += `<th><a href="?sort=${esc(userCols[i])}">${esc(userLabels[i])}</a></th>`;
   }
   if (editlink) out += '<th></th>';
   out += '</tr>\n';

   for (const row of rows) {
      out += '<tr>';
      for (const col of userCols) {
         out += `<td>${esc(row[col])}</td>`;
      }
      if (editlink) {
         let href = `${esc(editlink)}?uuid=${esc(row.uuid)}&${gidCol}=${esc(row[gidCol])}`;
         if (opts.backto) href += `&backto=${encodeURIComponent(opts.backto)}`;
         out += `<td><a href="${href}">${t('table_edit', lang)}</a></td>`;
      }
      out += '</tr>\n';
   }

   out += '</table>\n';
   return out;
}
