/**
 * @desc  Renders a configurable admin table of person records with sortable columns and edit links.
 * @args  [-columns <pairs>  Space-separated field/header pairs (only columns from ALLOWED_COLS).]  [-sort <string>  Sort column.]  [-editlink 1  Edit links.]  Needs privilege group_admin.
 * @example  #[PersonsAdminTable -sort name]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { t }        from '../lib/texts.js';
import { parseColumns, argWarnings, isGroupAdmin } from '../lib/adminTable.js';

// Standardspalten ohne -columns (pid steht immer vorn); Beschriftung: is_texts personsadm_col_<spalte>
const DEFAULT_COLS = ['name', 'firstname', 'middlename', 'title', 'displayname', 'postbox', 'birthdate', 'phone1', 'mobile1', 'fax1', 'email1', 'www', 'note', 'street', 'zipcode', 'city', 'country', 'phone2', 'mobile2', 'email2', 'sex'];
const colsWithLabels = (cols, lang) => ({ cols, labels: cols.map(c => t(`personsadm_col_${c}`, lang)), bad: [] });

function esc(v) {
   if (v == null) return '';
   return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// contact data only: never iban, ibans, photo
const ALLOWED_COLS = new Set([
   ...DEFAULT_COLS.filter((_, i) => i % 2 === 0), 'uuid', 'creditorid', 'debitorid',
]);

export default async function PersonsAdminTable(ctx, argsStr) {
   if (!isGroupAdmin(ctx)) return '';
   const urlParams = ctx.params ?? {};
   const opts = parseArgs(argsStr, urlParams);
   const lang = ctx.lang ?? 'de';

   const rest = opts.columns ? parseColumns(opts.columns, ALLOWED_COLS) : colsWithLabels(DEFAULT_COLS, lang);
   const cols = ['pid', ...rest.cols], labels = ['ID', ...rest.labels], bad = rest.bad;

   const allowedSort = new Set(cols);

   let sort = opts.sort ?? '';
   if (urlParams.sort) {
      sort = allowedSort.has(urlParams.sort) ? urlParams.sort : sort;
   }
   if (sort && !allowedSort.has(sort)) sort = '';

   const orderBy = sort ? `ORDER BY ${sort}` : '';

   const selectCols = cols.join(', ');
   const sql = `SELECT ${selectCols} FROM is_persons ${orderBy}`;

   const rows = await query(sql);

   let out = argWarnings('PersonsAdminTable', bad, opts);
   out += '<table>\n<tr>';
   for (let i = 0; i < cols.length; i++) {
      out += `<th><a href="?sort=${esc(cols[i])}">${esc(labels[i])}</a></th>`;
   }
   if (opts.editlink === '1' || opts.editlink === 1) out += '<th></th>';
   out += '</tr>\n';

   for (const row of rows) {
      out += '<tr>';
      for (const col of cols) {
         out += `<td>${esc(row[col])}</td>`;
      }
      if (opts.editlink === '1' || opts.editlink === 1) {
         out += `<td><a href="../portal.admin.persons.edit/_wiki.html?id=${esc(row.pid)}">${t('table_edit', lang)}</a></td>`;
      }
      out += '</tr>\n';
   }

   out += '</table>\n';
   return out;
}
