/**
 * @desc  Create/edit form for a processor privilege mapping (processor name → required privilege).
 * @args  –
 * @example  #[ProcessorsForm]#
 */
import { query, queryOne }    from '../lib/db.js';
import { esc }                from '../lib/formHelper.js';
import { loadProcessorPrivs } from '../lib/processorPrivs.js';

function escA(s) {
   return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}
function inp(name, val, extra = '') {
   return `<input type="text" name="${name}" value="${escA(val ?? '')}" ${extra} style="width:100%;">`;
}
function frow(label, input, required = false) {
   const star = required ? ' <span style="color:#c33;">*</span>' : '';
   return `<tr><td style="width:10em;padding:0.25em 0.5em;vertical-align:top;">${esc(label)}${star}</td>`
        + `<td style="padding:0.25em 0.5em;">${input}</td></tr>\n`;
}

export default async function ProcessorsForm(ctx, argsStr) {
   if (!(ctx.session?.privileges?.includes('content_admin'))) {
      return `<div class="error">Zugriff verweigert.</div>`;
   }

   const urlP       = ctx.params ?? {};
   const action     = urlP.action    ?? 'new';
   const procParam  = urlP.processor ?? '';
   const backto     = './_wiki.html';

   let out = '';

   // ── delete ────────────────────────────────────────────────────────────────
   if (action === 'delete' && procParam) {
      out += `<form id="delForm" action="./edit.html" method="post">
<input type="hidden" name="processor" value="${escA(procParam)}">
<input type="hidden" name="action" value="deleteConfirmed">
</form>
<script>if(confirm('Prozessor-Eintrag "${escA(procParam)}" löschen?'))document.getElementById('delForm').submit();
else history.back();</script>`;
      return out;
   }

   if (action === 'deleteConfirmed' && procParam) {
      await query(`DELETE FROM is_processors WHERE processor = $1`, [procParam]).catch(() => {});
      await loadProcessorPrivs();
      ctx.redirect = backto;
      return '';
   }

   // ── load or init ──────────────────────────────────────────────────────────
   let rec    = { processor: '', needpriv: '', description: '' };
   let isEdit = false;

   if ((action === 'edit' || action === 'save') && procParam) {
      const row = await queryOne(
         `SELECT processor, needpriv, description FROM is_processors WHERE processor = $1`, [procParam]
      );
      if (row) { rec = row; isEdit = true; }
   }

   // ── save ──────────────────────────────────────────────────────────────────
   if (action === 'save') {
      const newProc  = (urlP.processor_name ?? procParam ?? '').trim();
      const newPriv  = (urlP.needpriv       ?? '').trim();
      const newDescr = (urlP.description    ?? '').trim();

      if (!newProc) {
         out += `<div class="error">Prozessor-Name ist ein Pflichtfeld.</div>`;
      } else {
         try {
            if (isEdit) {
               await query(
                  `UPDATE is_processors SET needpriv = $1, description = $2 WHERE processor = $3`,
                  [newPriv, newDescr || null, procParam]
               );
            } else {
               await query(
                  `INSERT INTO is_processors (processor, needpriv, description) VALUES ($1, $2, $3)`,
                  [newProc, newPriv, newDescr || null]
               );
            }
            await loadProcessorPrivs();
            ctx.redirect = backto;
            return '';
         } catch (e) {
            out += `<div class="error">Fehler: ${esc(e.message)}</div>`;
         }
      }
   }

   // ── load privilege list ───────────────────────────────────────────────────
   const privRows = await query(`SELECT name, descr FROM is_privileges ORDER BY name`);

   // ── render form ───────────────────────────────────────────────────────────
   out += `<form action="./edit.html" method="post">\n`;
   out += `<input type="hidden" name="action" value="save">\n`;
   if (isEdit) {
      out += `<input type="hidden" name="processor" value="${escA(rec.processor)}">\n`;
   }

   out += `<table border="0" cellspacing="0" cellpadding="0" style="width:100%;max-width:40em;">\n`;

   if (isEdit) {
      out += frow('Prozessor', `<span style="font-family:monospace;color:#444;">${esc(rec.processor)}</span>`);
   } else {
      out += frow('Prozessor', inp('processor_name', rec.processor, 'placeholder="z.B. MyProcessor"'), true);
   }

   const curPriv = rec.needpriv ?? '';
   let privSel = `<select name="needpriv" class="chosen-select" style="width:100%;">\n`;
   privSel += `<option value="">– kein Privileg erforderlich –</option>\n`;
   for (const p of privRows) {
      const sel = p.name === curPriv ? ' selected' : '';
      const label = p.descr ? `${esc(p.name)} — ${esc(p.descr)}` : esc(p.name);
      privSel += `<option value="${escA(p.name)}"${sel}>${label}</option>\n`;
   }
   privSel += `</select>`;
   out += frow('Privileg', privSel);
   out += frow('Beschreibung',
      `<input type="text" name="description" value="${escA(rec.description ?? '')}" style="width:100%;">`
   );

   out += `<tr><td colspan="2" style="padding:0.75em 0.5em;">
  <button type="submit" class="action_button">Speichern</button>
  &nbsp;
  <a href="${escA(backto)}"><button type="button" class="btn">Abbrechen</button></a>`;

   if (isEdit) {
      out += ` &nbsp; <a href="./edit.html?action=delete&processor=${encodeURIComponent(rec.processor)}" style="color:#c33;margin-left:2em;">Löschen</a>`;
   }

   out += `\n</td></tr>\n</table>\n</form>\n`;
   return out;
}
