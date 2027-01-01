/**
 * @desc  Renders an admin table of all peergroups with configurable columns and edit links.
 * @args  [-editlink <url>  Edit link target.]  [-columns <pairs>  Space-separated field/header pairs (only columns from ALLOWED_COLS).]  [-nameprefix <a,b>  Only groups named a.* or b.*.]  [-sort <col>]  Needs privilege group_admin.
 * @example  #[PeergroupsAdminTable -editlink edit.html]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { parseColumns, argWarnings, isGroupAdmin } from '../lib/adminTable.js';
import { t }               from '../lib/texts.js';

// Standardspalten ohne -columns: pgid, name, email, descr
const defaultCols = lang => ({ cols: ['pgid', 'name', 'email', 'descr'],
   labels: ['ID', t('ui_col_name', lang), t('ps_col_email1', lang), t('ui_col_descr', lang)], bad: [] });

function esc(v) {
   if (v == null) return '';
   return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const ALLOWED_COLS = new Set(['pgid', 'uuid', 'name', 'nickname', 'descr', 'email', 'admin', 'tags']);

export default async function PeergroupsAdminTable(ctx, argsStr) {
   if (!isGroupAdmin(ctx)) return '';
   const urlParams = ctx.params ?? {};
   const opts = parseArgs(argsStr, urlParams);

   const lang = ctx.lang ?? 'de';
   const { cols, labels, bad } = opts.columns ? parseColumns(opts.columns, ALLOWED_COLS) : defaultCols(lang);
   if (!cols.length) return argWarnings('PeergroupsAdminTable', bad, opts);

   const allowedSort = new Set(['pgid', 'uuid', ...cols]);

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

   const userColNames = cols.join(', ');
   const sql = `SELECT pgid, uuid, ${userColNames} FROM is_peergroups ${whereClause} ${orderBy}`;

   const rows = await query(sql, params);

   const editlink = opts.editlink !== undefined ? opts.editlink : 'edit.html';

   let out = argWarnings('PeergroupsAdminTable', bad, opts);
   out += '<table class="table_fine">\n<tr>';
   for (let i = 0; i < cols.length; i++) {
      out += `<th><a href="?sort=${esc(cols[i])}">${esc(labels[i])}</a></th>`;
   }
   if (editlink) out += '<th></th>';
   out += '</tr>\n';

   for (const row of rows) {
      out += '<tr>';
      for (const col of cols) {
         out += `<td>${esc(row[col])}</td>`;
      }
      if (editlink) {
         let href = `${esc(editlink)}?uuid=${esc(row.uuid)}&pgid=${esc(row.pgid)}`;
         if (opts.backto) href += `&backto=${encodeURIComponent(opts.backto)}`;
         out += `<td><a href="${href}">${t('table_edit', lang)}</a></td>`;
      }
      out += '</tr>\n';
   }

   out += '</table>\n';
   return out;
}
