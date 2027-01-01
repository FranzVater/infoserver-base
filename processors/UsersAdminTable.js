/**
 * @desc  Renders a configurable admin table of user accounts with sortable columns and edit links.
 * @args  [-columns <pairs>  Space-separated field/header pairs (only columns from ALLOWED_COLS).]  [-status <n>  Only users with this status.]  [-sort <string>  Sort column.]  [-editlink 1  Edit links.]  Needs privilege group_admin.
 * @example  #[UsersAdminTable -sort nickname]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { t }         from '../lib/texts.js';
import { parseColumns, argWarnings, isGroupAdmin } from '../lib/adminTable.js';

// Spalte pid steht immer vorn; ohne -columns dazu nickname, login, is_adminmsg.sent
const pidCol      = lang => ({ cols: ['pid'], labels: [t('usersadm_col_pid', lang)] });
const defaultCols = lang => ({ cols: ['nickname', 'login', 'is_adminmsg.sent'],
   labels: [t('whitelist_col_nickname', lang), t('useredit_field_login', lang), t('usersadm_col_invited', lang)], bad: [] });

// never pw, initpw, temppw, privileges
const ALLOWED_COLS = new Set([
   'pid', 'nickname', 'login', 'entrydate', 'exitdate', 'status', 'salutation',
   'address_line1', 'address_line2', 'note', 'is_guest', 'is_adminmsg.sent',
]);

function esc(v) {
   if (v == null) return '';
   return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export default async function UsersAdminTable(ctx, argsStr) {
   if (!isGroupAdmin(ctx)) return '';
   const urlParams = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';
   const opts = parseArgs(argsStr, urlParams);

   const rest = opts.columns ? parseColumns(opts.columns, ALLOWED_COLS) : defaultCols(lang);
   const pidC = pidCol(lang);
   const cols = [...pidC.cols, ...rest.cols], labels = [...pidC.labels, ...rest.labels], bad = rest.bad;

   const allowedSort = new Set(cols);

   let sort = opts.sort ?? '';
   if (urlParams.sort) {
      sort = allowedSort.has(urlParams.sort) ? urlParams.sort : sort;
   }
   if (sort && !allowedSort.has(sort)) sort = '';

   const params = [];
   let where = '';
   if (opts.status !== undefined && /^-?\d+$/.test(String(opts.status))) {
      params.push(Number(opts.status));
      where = 'WHERE is_users.status = $1';
   }
   const orderBy = sort ? `ORDER BY ${sort}` : '';

   const selectCols = cols.map(c => c).join(', ');
   const sql = `SELECT ${selectCols}
                FROM is_users
                LEFT OUTER JOIN is_adminmsg
                  ON is_users.pid = is_adminmsg.receiver
                  AND is_adminmsg.what LIKE 'welcome%'
                ${where}
                ${orderBy}`;

   const rows = await query(sql, params);

   const hasEdit = opts.editlink === '1' || opts.editlink === 1;
   const tableId = 'uat-' + Math.random().toString(36).slice(2, 7);

   let out = argWarnings('UsersAdminTable', bad, opts);
   out += `<table id="${tableId}" class="table_fine" style="border-collapse:collapse;width:100%">\n<thead>\n<tr>`;
   for (let i = 0; i < cols.length; i++) {
      out += `<th data-col="${i}" style="cursor:pointer;user-select:none;padding:4px 8px;white-space:nowrap">`
           + `${esc(labels[i])}<span class="sort-ind" style="display:inline-block;width:1.2em;text-align:center"></span></th>`;
   }
   if (hasEdit) out += '<th></th>';
   out += '</tr>\n</thead>\n<tbody>\n';

   let prevPid = null;
   for (const row of rows) {
      const pid = row[cols[0].split('.')[0]] ?? row.pid;
      if (pid === prevPid) continue;
      prevPid = pid;

      out += '<tr>';
      for (const col of cols) {
         const key = col.includes('.') ? col.split('.')[1] : col;
         out += `<td style="padding:3px 8px">${esc(row[key])}</td>`;
      }
      if (hasEdit) {
         out += `<td style="padding:3px 8px"><a href="../portal.admin.users.edit/_wiki.html?id=${esc(pid)}">${t('table_edit', lang)}</a></td>`;
      }
      out += '</tr>\n';
   }

   out += '</tbody>\n</table>\n';

   out += `<script>
(function(){
  var tbl = document.getElementById(${JSON.stringify(tableId)});
  if (!tbl) return;
  var sortCol = ${sort ? String(cols.indexOf(sort)) : '-1'}, sortDir = 'asc';
   var ths = Array.from(tbl.querySelectorAll('thead th[data-col]'));
  function updateInds() {
    ths.forEach(function(th) {
      var ind = th.querySelector('.sort-ind');
      if (!ind) return;
      var c = +th.getAttribute('data-col');
      ind.textContent = c === sortCol ? (sortDir === 'asc' ? ' ▲' : ' ▼') : '';
    });
  }
  function doSort(col, dir) {
    var tbody = tbl.querySelector('tbody');
    var rowArr = Array.from(tbody.querySelectorAll('tr'));
    rowArr.sort(function(a, b) {
      var av = (a.cells[col] || {}).textContent || '';
      var bv = (b.cells[col] || {}).textContent || '';
      var an = parseFloat(av), bn = parseFloat(bv);
      var c = (!isNaN(an) && !isNaN(bn)) ? an - bn : av.localeCompare(bv, 'de');
      return dir === 'asc' ? c : -c;
    });
    rowArr.forEach(function(r) { tbody.appendChild(r); });
  }
  if (sortCol >= 0) { doSort(sortCol, sortDir); updateInds(); }
  ths.forEach(function(th) {
    th.addEventListener('click', function() {
      var col = +th.getAttribute('data-col');
      sortDir = (col === sortCol) ? (sortDir === 'asc' ? 'desc' : 'asc') : 'asc';
      sortCol = col;
      doSort(col, sortDir);
      updateInds();
    });
  });
})();
</script>
`;

   return out;
}
