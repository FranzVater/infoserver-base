/**
 * @desc  Renders a configurable admin table of person records with sortable columns and edit links.
 * @args  [-columns <pairs>  Space-separated field/header pairs (only columns from ALLOWED_COLS).]  [-sort <string>  Sort column.]  [-editlink 1  Edit links.]  Needs privilege group_admin.
 * @example  #[PersonsAdminTable -sort name]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { t }        from '../lib/texts.js';
import { parseColumns, argWarnings, isGroupAdmin } from '../lib/adminTable.js';

const DEFAULT_COLS = [
   'pid', 'ID',
   'name', 'Vorname',
   'firstname', 'Name',
   'middlename', 'Mittelname',
   'title', 'Titel',
   'displayname', 'Anzeigename',
   'postbox', 'Postfach',
   'birthdate', 'Geburtstag',
   'phone1', 'Telefon1',
   'mobile1', 'Handy1',
   'fax1', 'Fax1',
   'email1', 'eMail1',
   'www', 'WWW',
   'note', 'Notiz',
   'street', 'Straße',
   'zipcode', 'PLZ',
   'city', 'Stadt',
   'country', 'Land',
   'phone2', 'Telefon2',
   'mobile2', 'Handy2',
   'email2', 'eMail2',
   'sex', 'Geschlecht',
];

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

   const spec = opts.columns ? `pid ID ${opts.columns}` : DEFAULT_COLS.join(' ');
   const { cols, labels, bad } = parseColumns(spec, ALLOWED_COLS);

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
         out += `<td><a href="../portal.admin.persons.edit/_wiki.html?id=${esc(row.pid)}">${t('table_edit', lang, 'Bearbeiten')}</a></td>`;
      }
      out += '</tr>\n';
   }

   out += '</table>\n';
   return out;
}
