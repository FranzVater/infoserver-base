/**
 * @desc  Create/edit form for a tag category (label, description, colour, sort key).
 * @args  –
 * @example  #[TagCategoryEditForm]#
 */
import { parseArgs }                      from '../lib/parseArgs.js';
import { query, queryOne }               from '../lib/db.js';
import { esc, makeRow, resolveRedirect, makeHelpGetter } from '../lib/formHelper.js';
import { t }                             from '../lib/texts.js';

const COLS = ['category_id', 'label', 'descr', 'color', 'sortkey'];

function fromForm(key, val) {
   if (key === 'sortkey') {
      const n = parseInt(val, 10);
      return isNaN(n) ? '0' : String(n);
   }
   if (key === 'color') {
      const v = String(val ?? '').trim();
      return /^#[0-9a-fA-F]{6}$/.test(v) ? v : '#6b7280';
   }
   return String(val ?? '');
}

export default async function TagCategoryEditForm(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';

   const opts = {
      category_id: urlP.category_id ?? '',
      action:      urlP.action ?? 'editTagCategory',
      filled:      urlP.filled ?? '0',
      backto:      urlP.backto ?? '_wiki.html',
   };
   Object.assign(opts, parseArgs(argsStr, urlP));

   const actions = ['newTagCategory', 'createTagCategory', 'updateTagCategory', 'editTagCategory', 'deleteTagCategory'];

   if (!opts.category_id) opts.action = 'newTagCategory';
   let action = actions.includes(opts.action) ? opts.action : 'newTagCategory';
   const filled = opts.filled === '1' || opts.filled === 1;

   // Read from DB
   let dbdata = null;
   if (action !== 'newTagCategory') {
      dbdata = await queryOne(
         `SELECT ${COLS.join(',')} FROM is_tag_categories WHERE category_id = $1`,
         [opts.category_id]
      );
      if (!dbdata && !['createTagCategory'].includes(action)) {
         return `<div class="error">${t('tagcat_not_found', lang, 'Eine Kategorie mit der ID ist nicht bekannt!')} (ID: "${esc(opts.category_id)}")</div>\n`;
      }
   }

   const exists = dbdata != null;

   // deleteTagCategory
   if (action === 'deleteTagCategory') {
      if (exists) {
         const cntRow = await queryOne('SELECT count(*) FROM is_tags WHERE category = $1', [opts.category_id]);
         const cnt = parseInt(cntRow?.count ?? '0', 10);
         if (cnt > 0) {
            return `<div class="error">${cnt} ${t('tagcat_in_use', lang, 'Die Kategorie wird noch von Tag(s) verwendet und kann nicht gelöscht werden.')}</div>\n`;
         }
         try {
            await query('DELETE FROM is_tag_categories WHERE category_id = $1', [opts.category_id]);
         } catch (e) {
            return `<div class="error">${t('tagcat_db_error', lang, 'Datenbankfehler:')} ${esc(e.message)}</div>\n`;
         }
         ctx.redirect = resolveRedirect(ctx, opts.backto);
         return '';
      }
      return `<div class="error">${t('tagcat_not_exists', lang, 'Eine Kategorie mit dieser ID existiert nicht')}</div>\n`;
   }

   if (exists && (action === 'createTagCategory' || action === 'newTagCategory')) {
      return `<div class="error">${t('tagcat_id_exists2', lang, 'Eine Kategorie mit der ID existiert bereits')} (ID: "${esc(opts.category_id)}")</div>\n`;
   }

   // Build formdata
   const formdata = {};
   if (action === 'newTagCategory') {
      for (const col of COLS) formdata[col] = '';
      formdata.sortkey = '0';
      formdata.color   = '#6b7280';
   } else if (action === 'editTagCategory') {
      for (const col of COLS) formdata[col] = dbdata[col] ?? '';
   } else if (action === 'createTagCategory' || action === 'updateTagCategory') {
      for (const col of COLS) {
         formdata[col] = fromForm(col, urlP[col] ?? '');
      }
   }

   const miss = {};
   let somethingmissing = false;
   if ((action === 'createTagCategory' || action === 'updateTagCategory') && filled) {
      for (const f of ['category_id', 'label']) {
         if (!String(formdata[f] ?? '').trim()) {
            miss[f] = true;
            somethingmissing = true;
         }
      }
   }

   // createTagCategory
   if (action === 'createTagCategory' && filled && !somethingmissing) {
      const existing = await queryOne('SELECT category_id FROM is_tag_categories WHERE category_id = $1', [fromForm('category_id', formdata.category_id)]);
      if (existing) {
         return `<div class="error">${t('tagcat_id_exists', lang, 'Eine Kategorie mit dieser ID gibt es schon')}</div>\n`;
      }
      const vals = COLS.map(c => fromForm(c, formdata[c]));
      try {
         await query(`INSERT INTO is_tag_categories (${COLS.join(',')}) VALUES ($1,$2,$3,$4,$5)`, vals);
      } catch (e) {
         return `<div class="error">${t('tagcat_db_error', lang, 'Datenbankfehler:')} ${esc(e.message)}</div>\n`;
      }
      ctx.redirect = resolveRedirect(ctx, opts.backto);
      return '';
   }

   // updateTagCategory
   if (action === 'updateTagCategory' && filled && !somethingmissing) {
      const changes = [];
      const vals = [];
      let idx = 1;
      for (const col of COLS) {
         if (col === 'category_id') continue;
         const newVal = fromForm(col, formdata[col]);
         const oldVal = String(dbdata[col] ?? '');
         if (newVal !== oldVal) {
            changes.push(`${col}=$${idx++}`);
            vals.push(newVal);
         }
      }
      if (changes.length) {
         vals.push(opts.category_id);
         try {
            await query(`UPDATE is_tag_categories SET ${changes.join(',')} WHERE category_id=$${idx}`, vals);
         } catch (e) {
            return `<div class="error">${t('tagcat_db_error', lang, 'Datenbankfehler:')} ${esc(e.message)}</div>\n`;
         }
      }
      ctx.redirect = resolveRedirect(ctx, opts.backto);
      return '';
   }

   const nextaction = action === 'newTagCategory' ? 'createTagCategory' : 'updateTagCategory';
   const colorPreview = /^#[0-9a-fA-F]{6}$/.test(formdata.color)
      ? `<li>Vorschau: <span style="display:inline-block;width:1.2em;height:1.2em;background:${formdata.color};border-radius:3px;vertical-align:middle;"></span> ${esc(formdata.color)}</li>`
      : '';

   let out = `<h4>${t('tagcat_title', lang, 'Tag-Kategorie: (ID=')}${esc(opts.category_id)})</h4>\n`;
   if (filled && somethingmissing) {
      out += `<div class="form_label_undef">${t('form_pleasecomplete', lang, 'Bitte vervollständige oder korrigiere die Angaben.')}</div>\n`;
   }
   out += `<div class="info"><ul>`
        + `<li>Die Kategorie-ID ist unveränderlich und eindeutig, z.B. <em>skill</em>, <em>interest</em>, <em>org</em></li>`
        + `<li>Sie darf nur Kleinbuchstaben, Ziffern, Punkte und Bindestriche enthalten</li>`
        + `<li>Farbe als Hex-Wert, z.B. <em>#3b82f6</em> (Blau), <em>#10b981</em> (Grün), <em>#f59e0b</em> (Gelb)</li>`
        + colorPreview
        + `</ul></div>\n`;

   const formAction = opts.category_id
      ? `edit_category.html?category_id=${encodeURIComponent(opts.category_id)}&action=${nextaction}&backto=${encodeURIComponent(opts.backto)}`
      : `edit_category.html?action=${nextaction}&backto=${encodeURIComponent(opts.backto)}`;

   out += `<form action="${formAction}" method="post" accept-charset="UTF-8">\n`
        + `<div style="margin-left:10px">\n`
        + `<input name="filled" type="hidden" value="1">\n`
        + `<table border="0" cellspacing="0" cellpadding="0">\n`
        + `<tr><td colspan="2">* = ${t('form_mustfill', lang, 'Pflichtfelder')}</td></tr>\n`;

   const catIdEditable = (action === 'newTagCategory');
   const help = makeHelpGetter('tagcategory', lang);
   out += makeRow({ datasym: 'category_id', label: 'Kategorie-ID',  mandatory: true,  editable: catIdEditable, type: 'text', value: formdata.category_id, missing: miss.category_id, helptext: help('category_id') });
   out += makeRow({ datasym: 'label',       label: 'Bezeichnung',   mandatory: true,  editable: true,          type: 'text', value: formdata.label,       missing: miss.label, helptext: help('label') });
   out += makeRow({ datasym: 'descr',       label: 'Beschreibung',  mandatory: false, editable: true,          type: 'text', value: formdata.descr, helptext: help('descr') });
   out += makeRow({ datasym: 'color',       label: 'Farbe (Hex)',   mandatory: false, editable: true,          type: 'text', value: formdata.color, helptext: help('color') });
   out += makeRow({ datasym: 'sortkey',     label: 'Sortierung',    mandatory: false, editable: true,          type: 'text', value: formdata.sortkey, helptext: help('sortkey') });

   out += `<tr><td colspan="2"></td></tr>\n`
        + `<tr><td></td><td><div class="form_in">\n`
        + `<input type="submit" value="${esc(t('but_submit', lang, 'Abschicken'))}">\n`
        + `<input type="reset" value="${esc(t('but_reset', lang, 'Zurücksetzen'))}">\n`;
   if (exists) {
      out += `<button type="button" id="remove_category" class="btn btn-danger">${t('tagcat_but_delete', lang, 'Kategorie löschen')}</button>\n`;
   }
   out += `</div></td></tr>\n`
        + `</table>\n</div>\n</form>\n`;

   if (exists) {
      out += `<div id="dialog" style="display:none" title="VORSICHT!">\n`
           + `<p>${t('tagcat_confirm_delete', lang, 'Soll die Kategorie wirklich gelöscht werden?')} <strong>"${esc(formdata.label)}"</strong> (ID: ${esc(opts.category_id)})</p>\n`
           + `<p>${t('tagcat_confirm_cond', lang, 'Dies ist nur möglich wenn keine Tags mehr dieser Kategorie zugeordnet sind.')}</p>\n`
           + `<form id="delete_tagcat_form" action="edit_category.html" method="post" accept-charset="UTF-8">\n`
           + `<input name="category_id" type="hidden" value="${esc(opts.category_id)}">\n`
           + `<input name="action" type="hidden" value="deleteTagCategory">\n`
           + `</form>\n</div>\n`;
      out += `<script>
$(function(){
   var dlg = $('#dialog').dialog({
      autoOpen: false, resizable: false, modal: true,
      buttons: {
         '${t('person_confirm_delete_yes', lang, 'Wirklich löschen')}': function(){ document.getElementById('delete_tagcat_form').submit(); },
         '${t('but_cancel',               lang, 'Abbrechen')}':         function(){ $(this).dialog('close'); }
      }
   });
   $('#remove_category').on('click', function(){ dlg.dialog('open'); });
});
</script>\n`;
   }

   return out;
}
