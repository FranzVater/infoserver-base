/**
 * @desc  Create/edit form for a tag (label, category, description, sort key).
 * @args  –
 * @example  #[TagEditForm]#
 */
import { parseArgs }                      from '../lib/parseArgs.js';
import { query, queryOne }               from '../lib/db.js';
import { esc, makeRow, resolveRedirect, makeHelpGetter } from '../lib/formHelper.js';
import { t }                             from '../lib/texts.js';

const COLS = ['tag_id', 'label', 'category', 'descr', 'sortkey'];

function fromForm(key, val) {
   if (key === 'sortkey') {
      const n = parseInt(val, 10);
      return isNaN(n) ? '0' : String(n);
   }
   return String(val ?? '');
}

export default async function TagEditForm(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';

   // Defaults from URL params, then inline args
   const opts = {
      tag_id: urlP.tag_id ?? '',
      action: urlP.action ?? 'editTag',
      filled: urlP.filled ?? '0',
      backto: urlP.backto ?? '_wiki.html',
   };
   Object.assign(opts, parseArgs(argsStr, urlP));

   const actions = ['newTag', 'createTag', 'updateTag', 'editTag', 'deleteTag'];

   if (!opts.tag_id) opts.action = 'newTag';

   let action = actions.includes(opts.action) ? opts.action : 'newTag';
   const filled = opts.filled === '1' || opts.filled === 1;

   // Read from DB (if not new)
   let dbdata = null;
   if (action !== 'newTag') {
      dbdata = await queryOne(
         `SELECT ${COLS.join(',')} FROM is_tags WHERE tag_id = $1`,
         [opts.tag_id]
      );
      if (!dbdata && !['createTag'].includes(action)) {
         action = 'newTag';
         return `<div class="error">${t('tagedit_not_found', lang)} (ID: "${esc(opts.tag_id)}")</div>\n`;
      }
   }

   const exists = dbdata != null;

   // deleteTag
   if (action === 'deleteTag') {
      if (exists) {
         try {
            await query('DELETE FROM is_tags WHERE tag_id = $1', [opts.tag_id]);
         } catch (e) {
            return `<div class="error">${t('tagedit_db_error', lang)} ${esc(e.message)}</div>\n`;
         }
         ctx.redirect = resolveRedirect(ctx, opts.backto);
         return '';
      }
      return `<div class="error">${t('tagedit_not_exists', lang)}</div>\n`;
   }

   if (exists && (action === 'createTag' || action === 'newTag')) {
      return `<div class="error">${t('tagedit_id_exists2', lang)} (ID: "${esc(opts.tag_id)}")</div>\n`;
   }

   // Build formdata
   const formdata = {};
   if (action === 'newTag') {
      for (const col of COLS) formdata[col] = '';
      formdata.sortkey = '0';
   } else if (action === 'editTag') {
      for (const col of COLS) formdata[col] = dbdata[col] ?? '';
   } else if (action === 'createTag' || action === 'updateTag') {
      for (const col of COLS) {
         formdata[col] = fromForm(col, urlP[col] ?? '');
      }
   }

   const miss = {};
   let somethingmissing = false;

   if ((action === 'createTag' || action === 'updateTag') && filled) {
      for (const f of ['tag_id', 'label', 'category']) {
         if (!String(formdata[f] ?? '').trim()) {
            miss[f] = true;
            somethingmissing = true;
         }
      }
   }

   // createTag
   if (action === 'createTag' && filled && !somethingmissing) {
      const existing = await queryOne('SELECT tag_id FROM is_tags WHERE tag_id = $1', [fromForm('tag_id', formdata.tag_id)]);
      if (existing) {
         return `<div class="error"><h3>${t('tagedit_id_exists', lang)}</h3></div>\n`;
      }
      const vals = COLS.map(c => fromForm(c, formdata[c]));
      try {
         await query(`INSERT INTO is_tags (${COLS.join(',')}) VALUES ($1,$2,$3,$4,$5)`, vals);
      } catch (e) {
         return `<div class="error"><h3>${t('tagedit_db_error', lang)} ${esc(e.message)}</h3></div>\n`;
      }
      ctx.redirect = resolveRedirect(ctx, opts.backto);
      return '';
   }

   // updateTag
   if (action === 'updateTag' && filled && !somethingmissing) {
      const changes = [];
      const vals = [];
      let idx = 1;
      for (const col of COLS) {
         if (col === 'tag_id') continue;
         const newVal = fromForm(col, formdata[col]);
         const oldVal = String(dbdata[col] ?? '');
         if (newVal !== oldVal) {
            changes.push(`${col}=$${idx++}`);
            vals.push(newVal);
         }
      }
      if (changes.length) {
         vals.push(opts.tag_id);
         try {
            await query(`UPDATE is_tags SET ${changes.join(',')} WHERE tag_id=$${idx}`, vals);
         } catch (e) {
            return `<div class="error">${t('tagedit_db_error', lang)} ${esc(e.message)}</div>\n`;
         }
      }
      ctx.redirect = resolveRedirect(ctx, opts.backto);
      return '';
   }

   // Load categories for select
   const catRows = await query('SELECT category_id, label FROM is_tag_categories ORDER BY sortkey, label');
   const categoryOptions = catRows.map(r => [r.category_id, r.label]);

   const nextaction = action === 'newTag' ? 'createTag' : 'updateTag';

   let out = `<h4>${t('tagedit_title', lang)}${esc(opts.tag_id)})</h4>\n`;

   if (filled && somethingmissing) {
      out += `<div class="form_label_undef">${t('form_pleasecomplete', lang)}</div>\n`;
   }

   out += `<div class="info"><ul>`
        + `<li>${t('tagedit_hint_id', lang)}</li>`
        + `<li>${t('tagedit_hint_chars', lang)}</li>`
        + `</ul></div>\n`;

   const formAction = opts.tag_id
      ? `edit.html?tag_id=${encodeURIComponent(opts.tag_id)}&action=${nextaction}&backto=${encodeURIComponent(opts.backto)}`
      : `edit.html?action=${nextaction}&backto=${encodeURIComponent(opts.backto)}`;

   out += `<form action="${formAction}" method="post" accept-charset="UTF-8">\n`
        + `<div style="margin-left:10px">\n`
        + `<input name="filled" type="hidden" value="1">\n`
        + `<table border="0" cellspacing="0" cellpadding="0">\n`
        + `<tr><td colspan="2">* = ${t('form_mustfill', lang)}</td></tr>\n`;

   const tagIdEditable = (action === 'newTag');
   const help = makeHelpGetter('tag', lang);
   out += makeRow({ datasym: 'tag_id',  label: 'Tag-ID',        mandatory: true,  editable: tagIdEditable, type: 'text',          value: formdata.tag_id,  missing: miss.tag_id, helptext: help('tag_id') });
   out += makeRow({ datasym: 'label',   label: t('pf_sh_col_label', lang),   mandatory: true,  editable: true,          type: 'text',          value: formdata.label,   missing: miss.label, helptext: help('label') });
   out += makeRow({ datasym: 'category',label: t('tagedit_field_category', lang),     mandatory: true,  editable: true,          type: 'select_single', value: formdata.category, options: categoryOptions, missing: miss.category, helptext: help('category') });
   out += makeRow({ datasym: 'descr',   label: t('ui_col_descr', lang),  mandatory: false, editable: true,          type: 'text',          value: formdata.descr, helptext: help('descr') });
   out += makeRow({ datasym: 'sortkey', label: t('ui_col_sortkey', lang),    mandatory: false, editable: true,          type: 'text',          value: formdata.sortkey, helptext: help('sortkey') });

   out += `<tr><td colspan="2"></td></tr>\n`
        + `<tr><td></td><td><div class="form_in">\n`
        + `<input type="submit" value="${esc(t('but_submit', lang))}">\n`
        + `<input type="reset" value="${esc(t('but_reset', lang))}">\n`;
   if (exists) {
      out += `<button type="button" id="remove_tag" class="btn btn-danger">${t('tagedit_but_delete', lang)}</button>\n`;
   }
   out += `</div></td></tr>\n`
        + `</table>\n</div>\n</form>\n`;

   if (exists) {
      out += `<div id="dialog" style="display:none" title="${esc(t('ui_caution', lang))}">\n`
           + `<p>${t('tagedit_confirm_delete', lang)} <strong>"${esc(formdata.label)}"</strong> (ID: ${esc(opts.tag_id)})</p>\n`
           + `<p>${t('tagedit_confirm_noundo', lang)}</p>\n`
           + `<form id="delete_tag_form" action="edit.html" method="post" accept-charset="UTF-8">\n`
           + `<input name="tag_id" type="hidden" value="${esc(opts.tag_id)}">\n`
           + `<input name="action" type="hidden" value="deleteTag">\n`
           + `</form>\n</div>\n`;
      out += `<script>
$(function(){
   var dlg = $('#dialog').dialog({
      autoOpen: false, resizable: false, modal: true,
      buttons: {
         '${t('person_confirm_delete_yes', lang)}': function(){ document.getElementById('delete_tag_form').submit(); },
         '${t('but_cancel',               lang)}':         function(){ $(this).dialog('close'); }
      }
   });
   $('#remove_tag').on('click', function(){ dlg.dialog('open'); });
});
</script>\n`;
   }

   return out;
}
