/**
 * @desc  Create/edit form for a processor privilege mapping (processor name → required privilege).
 * @args  –
 * @example  #[ProcessorsForm]#
 */
import { query, queryOne }    from '../lib/db.js';
import { esc }                from '../lib/formHelper.js';
import { loadProcessorPrivs } from '../lib/processorPrivs.js';
import { t, tf }               from '../lib/texts.js';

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
   const lang = ctx.lang ?? 'de';
   if (!(ctx.session?.privileges?.includes('content_admin'))) {
      return `<div class="error">${t('ui_access_denied', lang)}</div>`;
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
<script>if(confirm('${escA(tf('procform_confirm_delete', lang, { name: procParam }))}'))document.getElementById('delForm').submit();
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
         out += `<div class="error">${t('procform_name_required', lang)}</div>`;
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
            out += `<div class="error">${t('pf_dlg_error', lang)}: ${esc(e.message)}</div>`;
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
      out += frow(t('procdocs_col_processor', lang), `<span style="font-family:monospace;color:#444;">${esc(rec.processor)}</span>`);
   } else {
      out += frow(t('procdocs_col_processor', lang), inp('processor_name', rec.processor, `placeholder="${escA(t('procform_placeholder', lang))}"`), true);
   }

   const curPriv = rec.needpriv ?? '';
   let privSel = `<select name="needpriv" class="chosen-select" style="width:100%;">\n`;
   privSel += `<option value="">${t('procform_no_priv', lang)}</option>\n`;
   for (const p of privRows) {
      const sel = p.name === curPriv ? ' selected' : '';
      const label = p.descr ? `${esc(p.name)} — ${esc(p.descr)}` : esc(p.name);
      privSel += `<option value="${escA(p.name)}"${sel}>${label}</option>\n`;
   }
   privSel += `</select>`;
   out += frow(t('procform_priv', lang), privSel);
   out += frow(t('ui_col_descr', lang),
      `<input type="text" name="description" value="${escA(rec.description ?? '')}" style="width:100%;">`
   );

   out += `<tr><td colspan="2" style="padding:0.75em 0.5em;">
  <button type="submit" class="action_button">${t('ui_save', lang)}</button>
  &nbsp;
  <a href="${escA(backto)}"><button type="button" class="btn">${t('ui_cancel', lang)}</button></a>`;

   if (isEdit) {
      out += ` &nbsp; <a href="./edit.html?action=delete&processor=${encodeURIComponent(rec.processor)}" style="color:#c33;margin-left:2em;">${t('ui_delete', lang)}</a>`;
   }

   out += `\n</td></tr>\n</table>\n</form>\n`;
   return out;
}
