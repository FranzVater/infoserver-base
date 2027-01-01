/**
 * @desc  Create/edit form for a docpath entry that maps a doctype to path segments p1–p5.
 * @args  –
 * @example  #[DocpathsForm]#
 */
import { query, queryOne } from '../lib/db.js';
import { esc }             from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

function escA(s) {
   return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}
function inp(name, val, extra = '') {
   return `<input type="text" name="${name}" value="${escA(val ?? '')}" ${extra} style="width:100%;">`;
}
function frow(label, input) {
   return `<tr><td style="width:10em;padding:0.25em 0.5em;vertical-align:top;">${esc(label)}</td>`
        + `<td style="padding:0.25em 0.5em;">${input}</td></tr>\n`;
}

export default async function DocpathsForm(ctx, argsStr) {
   const urlP    = ctx.params ?? {};
   const action  = urlP.action  ?? 'new';
   const doctype = String(urlP.doctype ?? '').trim();
   const backto  = urlP.backto  ?? './_wiki.html';
   const lang    = ctx.lang    ?? 'de';

   // ── delete confirmation ────────────────────────────────────────────────────
   if (action === 'delete' && doctype) {
      return `<form id="delForm" action="./edit.html" method="post">
<input type="hidden" name="doctype" value="${escA(doctype)}">
<input type="hidden" name="backto"  value="${escA(backto)}">
<input type="hidden" name="action"  value="deleteConfirmed">
</form>
<script>if(confirm('Docpath "${escA(doctype)}" ${t('ui_confirm_delete', lang)}'))document.getElementById('delForm').submit();
else history.back();</script>`;
   }

   // ── delete confirmed ───────────────────────────────────────────────────────
   if (action === 'deleteConfirmed' && doctype) {
      await query(`DELETE FROM is_docpaths WHERE doctype = $1`, [doctype]).catch(() => {});
      ctx.redirect = backto;
      return '';
   }

   // ── load existing record ───────────────────────────────────────────────────
   let row    = { doctype: '', p1: '', p2: '', p3: '', p4: '', p5: '' };
   let isEdit = false;

   if ((action === 'edit' || action === 'save') && doctype) {
      const dbRow = await queryOne(
         `SELECT doctype, p1, p2, p3, p4, p5 FROM is_docpaths WHERE doctype = $1`, [doctype]);
      if (dbRow) { row = dbRow; isEdit = true; }
   }

   // ── save ───────────────────────────────────────────────────────────────────
   if (action === 'save') {
      const newDoctype = isEdit ? doctype : String(urlP.doctype ?? '').trim();
      const newP1      = String(urlP.p1 ?? '').trim() || null;
      const newP2      = String(urlP.p2 ?? '').trim() || null;
      const newP3      = String(urlP.p3 ?? '').trim() || null;
      const newP4      = String(urlP.p4 ?? '').trim() || null;
      const newP5      = String(urlP.p5 ?? '').trim() || null;

      if (!newDoctype) {
         return `<div class="error">${t('doctype_empty', lang)}</div>`;
      }
      if (!newP1) {
         return `<div class="error">${t('docpath_p1_empty', lang)}</div>`;
      }

      try {
         if (isEdit) {
            await query(
               `UPDATE is_docpaths SET p1=$1, p2=$2, p3=$3, p4=$4, p5=$5 WHERE doctype=$6`,
               [newP1, newP2, newP3, newP4, newP5, newDoctype]);
         } else {
            await query(
               `INSERT INTO is_docpaths (doctype, p1, p2, p3, p4, p5) VALUES ($1, $2, $3, $4, $5, $6)`,
               [newDoctype, newP1, newP2, newP3, newP4, newP5]);
         }
      } catch (e) {
         return `<div class="error">${t('ui_db_error', lang)} ${esc(e.message)}</div>`;
      }
      ctx.redirect = backto;
      return '';
   }

   // ── render form ────────────────────────────────────────────────────────────
   const title = isEdit ? `${t('docpath_edit', lang)}: ${esc(row.doctype)}` : t('docpath_new', lang);
   let out = `<h3>${title}</h3>\n`;

   out += `<form action="./edit.html" method="post">\n`;
   out += `<input type="hidden" name="action" value="save">\n`;
   out += `<input type="hidden" name="backto" value="${escA(backto)}">\n`;
   if (isEdit)
      out += `<input type="hidden" name="doctype" value="${escA(row.doctype)}">\n`;

   out += `<table border="0" cellspacing="0" cellpadding="0" style="width:100%;">\n`;
   out += frow('Doctype *', isEdit
      ? `<span style="font-family:monospace;">${esc(row.doctype)}</span>`
      : inp('doctype', row.doctype));
   out += frow('p1 *', inp('p1', row.p1));
   out += frow('p2',   inp('p2', row.p2));
   out += frow('p3',   inp('p3', row.p3));
   out += frow('p4',   inp('p4', row.p4));
   out += frow('p5',   inp('p5', row.p5));
   out += `<tr><td colspan="2" style="padding:0.75em 0.5em;">
  <button type="submit" class="action_button">${t('ui_save', lang)}</button>
  &nbsp;
  <a href="${escA(backto)}"><button type="button" class="btn">${t('ui_cancel', lang)}</button></a>`;
   if (isEdit)
      out += ` &nbsp; <a href="./edit.html?action=delete&doctype=${encodeURIComponent(row.doctype)}&backto=${escA(backto)}" style="color:#c33;margin-left:2em;">${t('ui_delete', lang)}</a>`;
   out += `\n</td></tr>\n</table>\n</form>\n`;

   return out;
}
