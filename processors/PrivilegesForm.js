/**
 * @desc  Create/edit form for a privilege definition (name and description).
 * @args  –
 * @example  #[PrivilegesForm]#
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
function textarea(name, val, rows = 4) {
   return `<textarea name="${name}" rows="${rows}" style="width:100%;">${esc(val ?? '')}</textarea>`;
}
function frow(label, input) {
   return `<tr><td style="width:10em;padding:0.25em 0.5em;vertical-align:top;">${esc(label)}</td>`
        + `<td style="padding:0.25em 0.5em;">${input}</td></tr>\n`;
}

export default async function PrivilegesForm(ctx, argsStr) {
   const urlP   = ctx.params ?? {};
   const action = urlP.action ?? 'new';
   const name   = String(urlP.name ?? '').trim();
   const backto = urlP.backto ?? './_wiki.html';
   const lang   = ctx.lang   ?? 'de';

   // ── delete confirmation ────────────────────────────────────────────────────
   if (action === 'delete' && name) {
      return `<form id="delForm" action="./edit.html" method="post">
<input type="hidden" name="name"   value="${escA(name)}">
<input type="hidden" name="backto" value="${escA(backto)}">
<input type="hidden" name="action" value="deleteConfirmed">
</form>
<script>if(confirm('${t('procform_priv', lang)} "${escA(name)}" ${t('ui_confirm_delete', lang)}'))document.getElementById('delForm').submit();
else history.back();</script>`;
   }

   // ── delete confirmed ───────────────────────────────────────────────────────
   if (action === 'deleteConfirmed' && name) {
      await query(`DELETE FROM is_privileges WHERE name = $1`, [name]).catch(() => {});
      ctx.redirect = backto;
      return '';
   }

   // ── load existing record ───────────────────────────────────────────────────
   let row    = { name: '', descr: '' };
   let isEdit = false;

   if ((action === 'edit' || action === 'save') && name) {
      const dbRow = await queryOne(`SELECT name, descr FROM is_privileges WHERE name = $1`, [name]);
      if (dbRow) { row = dbRow; isEdit = true; }
   }

   // ── save ───────────────────────────────────────────────────────────────────
   if (action === 'save') {
      const newName  = String(urlP.name ?? '').trim();
      const newDescr = String(urlP.descr ?? '').trim() || null;

      if (!newName) {
         return `<div class="error">${t('ui_name_empty', lang)}</div>`;
      }

      try {
         if (isEdit) {
            await query(
               `UPDATE is_privileges SET name=$1, descr=$2 WHERE name=$3`,
               [newName, newDescr, name]);
         } else {
            await query(
               `INSERT INTO is_privileges (name, descr) VALUES ($1, $2)`,
               [newName, newDescr]);
         }
      } catch (e) {
         return `<div class="error">${t('ui_db_error', lang)} ${esc(e.message)}</div>`;
      }
      ctx.redirect = backto;
      return '';
   }

   // ── render form ────────────────────────────────────────────────────────────
   const title = isEdit ? `${t('priv_edit', lang)}: ${esc(row.name)}` : t('priv_new', lang);
   let out = `<h3>${title}</h3>\n`;

   out += `<form action="./edit.html" method="post">\n`;
   out += `<input type="hidden" name="action" value="save">\n`;
   out += `<input type="hidden" name="backto" value="${escA(backto)}">\n`;
   if (isEdit)
      out += `<input type="hidden" name="name" value="${escA(row.name)}">\n`;

   out += `<table border="0" cellspacing="0" cellpadding="0" style="width:100%;">\n`;
   out += frow(`${t('ui_col_name', lang)} *`, isEdit
      ? `<span style="font-family:monospace;">${esc(row.name)}</span>`
      : inp('name', row.name));
   out += frow(t('ui_col_descr', lang), textarea('descr', row.descr));
   out += `<tr><td colspan="2" style="padding:0.75em 0.5em;">
  <button type="submit" class="action_button">${t('ui_save', lang)}</button>
  &nbsp;
  <a href="${escA(backto)}"><button type="button" class="btn">${t('ui_cancel', lang)}</button></a>`;
   if (isEdit)
      out += ` &nbsp; <a href="./edit.html?action=delete&name=${encodeURIComponent(row.name)}&backto=${escA(backto)}" style="color:#c33;margin-left:2em;">${t('ui_delete', lang)}</a>`;
   out += `\n</td></tr>\n</table>\n</form>\n`;

   return out;
}
