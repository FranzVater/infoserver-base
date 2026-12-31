/**
 * @desc  Lists submitted Windows-to-Linux checklist entries (is_linux_checklist) with email/status filter.
 * @args  –
 * @example  #[LinuxChecklistList]#
 */
import { query }     from '../lib/db.js';
import { esc }       from '../lib/formHelper.js';

function fmtDate(d) {
   if (!d) return '';
   const dt = new Date(d);
   return `${String(dt.getDate()).padStart(2,'0')}.${String(dt.getMonth()+1).padStart(2,'0')}.${dt.getFullYear()} `
        + `${String(dt.getHours()).padStart(2,'0')}:${String(dt.getMinutes()).padStart(2,'0')}`;
}

export default async function LinuxChecklistList(ctx) {
   const urlP           = ctx.params ?? {};
   const filterEmail    = urlP.filter_email ?? '';
   const filterUnconfirmed = urlP.filter_unconfirmed === 'true';

   const conditions = [];
   const vals       = [];
   let p = 1;

   if (filterEmail) { conditions.push(`email ILIKE $${p++}`); vals.push(`%${filterEmail}%`); }
   if (filterUnconfirmed) conditions.push(`confirmed_at IS NULL`);

   const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

   const rows = await query(
      `SELECT id, email, confirmed_at, created_at
       FROM is_linux_checklist ${where}
       ORDER BY created_at DESC`, vals);

   let out = '';

   out += `<form method="get" action="./_wiki.html" style="margin-bottom:1em;">
<div style="display:flex;flex-wrap:wrap;gap:0.5em;align-items:flex-end;border:1px solid #aaa;border-radius:4px;padding:0.6em 0.8em;background:#f8f8f8;">
<label>E-Mail <input type="text" name="filter_email" value="${esc(filterEmail)}" style="margin-left:0.3em;width:16em;"></label>
<label style="font-weight:normal;"><input type="checkbox" name="filter_unconfirmed" value="true"${filterUnconfirmed?' checked':''}> nur unbestätigte</label>
<button type="submit" class="btn">Filtern</button>
<a href="./_wiki.html"><button type="button" class="btn">Zurücksetzen</button></a>
</div></form>\n`;

   out += `<div style="margin-bottom:0.75em;color:#666;">${rows.length} Eintrag${rows.length!==1?'e':''}</div>\n`;

   out += `<table class="table_fine" style="width:100%;">
<tr>
  <th>E-Mail</th><th>Eingegangen</th><th>Status</th><th></th>
</tr>\n`;

   for (const r of rows) {
      const status = r.confirmed_at
         ? `<span style="color:#2a7;">bestätigt ${esc(fmtDate(r.confirmed_at))}</span>`
         : `<span style="color:#888;">unbestätigt</span>`;
      out += `<tr>
  <td>${esc(r.email)}</td>
  <td style="white-space:nowrap;">${esc(fmtDate(r.created_at))}</td>
  <td style="white-space:nowrap;">${status}</td>
  <td><a href="./edit.html?action=editChecklist&amp;id=${esc(r.id)}">Ansehen/Bearbeiten</a></td>
</tr>\n`;
   }

   out += `</table>\n`;
   return out;
}
