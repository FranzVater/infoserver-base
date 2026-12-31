/**
 * @desc  View/edit/delete a single is_linux_checklist submission (reuses the field
 *        list and rendering from LinuxChecklist.js so both forms stay in sync).
 * @args  –
 * @example  #[LinuxChecklistForm]#
 */
import { query, queryOne } from '../lib/db.js';
import { esc }             from '../lib/formHelper.js';
import { SECTIONS, DEVICES, renderField, renderDevice, buildAnswers } from './LinuxChecklist.js';

function escA(s) {
   return String(s ?? '').replace(/&/g,'&amp;').replace(/"/g,'&quot;');
}

function fmtDate(d) {
   if (!d) return '';
   const dt = new Date(d);
   return `${String(dt.getDate()).padStart(2,'0')}.${String(dt.getMonth()+1).padStart(2,'0')}.${dt.getFullYear()} `
        + `${String(dt.getHours()).padStart(2,'0')}:${String(dt.getMinutes()).padStart(2,'0')}`;
}

export default async function LinuxChecklistForm(ctx) {
   const urlP   = ctx.params ?? {};
   const action = urlP.action ?? 'editChecklist';
   const id     = urlP.id     ?? '';
   const backto = urlP.backto ?? './_wiki.html';

   let out = '';

   // ── deleteChecklist ───────────────────────────────────────────────────────
   if (action === 'deleteChecklist' && id) {
      out += `<form id="delForm" action="./edit.html" method="post">
<input type="hidden" name="id"     value="${escA(id)}">
<input type="hidden" name="backto" value="${escA(backto)}">
<input type="hidden" name="action" value="deleteConfirmedChecklist">
</form>
<script>if(confirm('Diesen Eintrag wirklich löschen?'))document.getElementById('delForm').submit();
else history.back();</script>`;
      return out;
   }

   // ── deleteConfirmedChecklist ──────────────────────────────────────────────
   if (action === 'deleteConfirmedChecklist' && id) {
      await query(`DELETE FROM is_linux_checklist WHERE id = $1`, [id]).catch(() => {});
      ctx.redirect = backto;
      return '';
   }

   // ── Load entry ────────────────────────────────────────────────────────────
   const row = id ? await queryOne(`SELECT * FROM is_linux_checklist WHERE id = $1`, [id]) : null;
   if (!row) {
      return `<div class="error">Eintrag nicht gefunden.</div><p><a href="${escA(backto)}">Zurück</a></p>`;
   }
   let values = typeof row.answers === 'string' ? JSON.parse(row.answers) : (row.answers ?? {});

   // ── saveChecklist ─────────────────────────────────────────────────────────
   if (action === 'saveChecklist') {
      const email = String(urlP.email ?? '').trim();
      values = buildAnswers(urlP);
      const confirmNow = urlP.confirmed === 'true';

      try {
         await query(
            `UPDATE is_linux_checklist
             SET email = $1, answers = $2,
                 confirmed_at = CASE WHEN $3 THEN COALESCE(confirmed_at, now()) ELSE NULL END
             WHERE id = $4`,
            [email, JSON.stringify(values), confirmNow, id]);
         out += `<div class="success">Gespeichert.</div>`;
         const fresh = await queryOne(`SELECT * FROM is_linux_checklist WHERE id = $1`, [id]);
         if (fresh) {
            row.email = fresh.email;
            row.confirmed_at = fresh.confirmed_at;
            values = typeof fresh.answers === 'string' ? JSON.parse(fresh.answers) : (fresh.answers ?? {});
         }
      } catch (e) {
         out += `<div class="error">Datenbankfehler: ${esc(e.message)}</div>`;
      }
   }

   // ── Render form ───────────────────────────────────────────────────────────
   out += `<form action="./edit.html" method="post" accept-charset="UTF-8">\n`;
   out += `<input type="hidden" name="id"     value="${escA(id)}">\n`;
   out += `<input type="hidden" name="backto" value="${escA(backto)}">\n`;
   out += `<input type="hidden" name="action" value="saveChecklist">\n`;
   out += `<table border="0" cellspacing="0" cellpadding="4">\n`;

   out += `<tr><td>E-Mail</td><td><input type="text" name="email" value="${escA(row.email)}" size="40"></td></tr>\n`;
   out += `<tr><td>Eingegangen</td><td>${esc(fmtDate(row.created_at))}</td></tr>\n`;
   out += `<tr><td>Bestätigt</td><td>
     <label><input type="checkbox" name="confirmed" value="true"${row.confirmed_at ? ' checked' : ''}> bestätigt</label>
     ${row.confirmed_at ? `<span style="color:#666;margin-left:0.5em;">(${esc(fmtDate(row.confirmed_at))})</span>` : ''}
   </td></tr>\n`;

   for (const section of SECTIONS) {
      out += `<tr><td colspan="2" style="padding-top:20px"><h4>${esc(section.title)}</h4></td></tr>\n`;
      for (const f of section.fields) out += renderField(f, values) + '\n';
      if (section.title === 'Was wollen Sie machen') {
         out += `<tr><td colspan="2" style="padding-top:20px"><h4>Welche Geräte benutzen Sie</h4></td></tr>\n`;
         for (const d of DEVICES) out += renderDevice(d, values) + '\n';
      }
   }

   out += `<tr><td></td><td style="padding-top:1em;">
  <button type="submit" class="action_button">Speichern</button>
  &nbsp;
  <a href="${escA(backto)}"><button type="button" class="btn">Abbrechen</button></a>
  &nbsp; <a href="./edit.html?action=deleteChecklist&amp;id=${escA(id)}&amp;backto=${escA(backto)}" style="color:#c33;margin-left:2em;">Eintrag löschen</a>
</td></tr>\n`;
   out += `</table>\n</form>\n`;
   return out;
}
