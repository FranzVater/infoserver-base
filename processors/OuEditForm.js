/**
 * @desc  Create/edit form for an organisational unit with full address, contact, and hierarchy fields.
 * @args  –
 * @example  #[OuEditForm]#
 */
import { parseArgs }                    from '../lib/parseArgs.js';
import { query, queryOne }              from '../lib/db.js';
import { esc, makeRow, toArray, makeHelpGetter } from '../lib/formHelper.js';
import { randomUUID }                   from 'node:crypto';
import { t }                           from '../lib/texts.js';

const COLS = [
   'ouid', 'name', 'name2', 'nickname', 'symbol', 'oukind', 'descr',
   'street', 'zipcode', 'city', 'country', 'postbox',
   'phone1', 'mobile1', 'fax1', 'email1', 'www', 'note',
   'parentunit', 'tags',
];

const MANDATORY = new Set(['name', 'nickname', 'symbol']);

function toDbVal(col, val) {
   if (col === 'tags') return Array.isArray(val) ? val : (val ? [val] : []);
   const s = String(val ?? '').trim();
   if (col === 'parentunit') return s ? parseInt(s, 10) : null;
   return s || null;
}

export default async function OuEditForm(ctx, argsStr) {
   const urlP   = ctx.params ?? {};
   const id     = parseInt(urlP.id ?? '-1', 10);
   const action = String(urlP.action ?? '');
   const lang   = ctx.lang ?? 'de';

   if (action === 'remove' && id > 0) {
      try {
         await query('DELETE FROM is_ou WHERE ouid = $1', [id]);
      } catch (e) {
         return `<div class="error">${esc(e.message)}</div>\n`;
      }
      ctx.redirect = `/coop/works/${ctx.lang ?? 'de'}/wikipage/portal.admin.ou/_wiki.html`;
      return '';
   }

   // Parent-OU options
   const ouRows = await query('SELECT ouid, name FROM is_ou ORDER BY name');
   const parentOptions = ouRows
      .filter(r => r.ouid !== id)
      .map(r => [r.ouid, r.name]);

   // oukind options from is_symbols
   const kindRows = await query(
      `SELECT textvalue, text FROM is_symbols WHERE realm='ou' AND symbol='kind' ORDER BY position`);
   const kindOptions = [['', '---'], ...kindRows.map(r => [r.textvalue, r.text])];

   // Tags, gruppiert nach Kategorie
   const tagRows = await query(
      `SELECT t.tag_id, t.label, t.category, c.label AS cat_label
       FROM is_tags t LEFT JOIN is_tag_categories c ON t.category = c.category_id
       ORDER BY t.category, t.sortkey, t.label`);
   const tagsOptions = [];
   { let lastCat = null;
     for (const r of tagRows) {
        if (r.category !== lastCat) { tagsOptions.push([null, r.cat_label || r.category]); lastCat = r.category; }
        tagsOptions.push([r.tag_id, r.label]);
     }
   }

   let dbdata = null;
   if (id > 0) {
      dbdata = await queryOne(`SELECT ${COLS.join(',')} FROM is_ou WHERE ouid = $1`, [id]);
   }

   const isNew  = dbdata == null;
   const filled = action === 'update';

   const formdata = {};
   for (const col of COLS) {
      if (col === 'tags') { formdata.tags = isNew ? [] : (Array.isArray(dbdata.tags) ? dbdata.tags : []); continue; }
      formdata[col] = isNew ? '' : String(dbdata[col] ?? '');
   }

   if (filled) {
      for (const col of COLS) {
         if (col === 'ouid') continue;
         if (col === 'tags') { formdata.tags = toArray(urlP.tags); continue; }
         formdata[col] = String(urlP[col] ?? '').trim();
      }
   }

   const miss = {};
   let somethingmissing = false;
   if (filled) {
      for (const f of MANDATORY) {
         if (!formdata[f]) { miss[f] = true; somethingmissing = true; }
      }
   }

   if (filled && !somethingmissing) {
      try {
         const saveCols = COLS.filter(c => c !== 'ouid');
         if (isNew) {
            const vals = [randomUUID(), ...saveCols.map(c => toDbVal(c, formdata[c]))];
            await query(
               `INSERT INTO is_ou (uuid, ${saveCols.join(',')}) VALUES ($1, ${saveCols.map((_, i) => `$${i + 2}`).join(',')})`,
               vals
            );
         } else {
            const vals = [...saveCols.map(c => toDbVal(c, formdata[c])), id];
            await query(
               `UPDATE is_ou SET ${saveCols.map((c, i) => `${c}=$${i + 1}`).join(',')} WHERE ouid=$${saveCols.length + 1}`,
               vals
            );
         }
      } catch (e) {
         return `<div class="error">${esc(e.message)}</div>\n`;
      }
      ctx.redirect = `/coop/works/${ctx.lang ?? 'de'}/wikipage/portal.admin.ou/_wiki.html`;
      return '';
   }

   let out = `<h3>${isNew ? 'Neue Organisation' : 'Organisation bearbeiten'}</h3>\n`;
   if (filled && somethingmissing) {
      out += `<div class="form_label_undef">${t('form_pleasecomplete', lang)}</div>\n`;
   }

   out += `<form action="_wiki.html?id=${esc(String(id))}&amp;action=update" method="post" accept-charset="UTF-8">\n`
        + `<div style="margin-left:10px">\n`
        + `<table border="0" cellspacing="0" cellpadding="0">\n`
        + `<tr><td colspan="2">* = ${t('form_mustfill', lang)}</td></tr>\n`;

   const help = makeHelpGetter('ou', lang);

   out += makeRow({ datasym: 'ouid',       label: 'ID',              mandatory: false, editable: false, type: 'text',          value: formdata.ouid, helptext: help('ouid') });
   out += makeRow({ datasym: 'name',        label: t('ui_col_name', lang),            mandatory: true,  editable: true,  type: 'text',          value: formdata.name,     missing: miss.name, helptext: help('name') });
   out += makeRow({ datasym: 'name2',       label: t('ouedit_f_name2', lang),      mandatory: false, editable: true,  type: 'text',          value: formdata.name2, helptext: help('name2') });
   out += makeRow({ datasym: 'nickname',    label: t('ouedit_f_nickname', lang),        mandatory: true,  editable: true,  type: 'text',          value: formdata.nickname,  missing: miss.nickname, helptext: help('nickname') });
   out += makeRow({ datasym: 'symbol',      label: 'Symbol',          mandatory: true,  editable: true,  type: 'text',          value: formdata.symbol,    missing: miss.symbol, helptext: help('symbol') });
   out += makeRow({ datasym: 'oukind',      label: t('ouedit_f_oukind', lang),             mandatory: false, editable: true,  type: 'select_single', value: formdata.oukind, options: kindOptions, helptext: help('oukind') });
   out += makeRow({ datasym: 'descr',       label: t('ui_col_descr', lang),    mandatory: false, editable: true,  type: 'textarea',      value: formdata.descr, helptext: help('descr') });
   out += makeRow({ datasym: 'parentunit',  label: t('ouedit_f_parentunit', lang), mandatory: false, editable: true, type: 'select_single', value: formdata.parentunit, options: parentOptions, helptext: help('parentunit') });
   out += `<tr><td colspan="2"><strong>${t('ouedit_sec_address', lang)}</strong></td></tr>\n`;
   out += makeRow({ datasym: 'street',      label: t('ouedit_f_street', lang),          mandatory: false, editable: true,  type: 'text',          value: formdata.street, helptext: help('street') });
   out += makeRow({ datasym: 'zipcode',     label: t('ouedit_f_zipcode', lang),    mandatory: false, editable: true,  type: 'text',          value: formdata.zipcode, helptext: help('zipcode') });
   out += makeRow({ datasym: 'city',        label: t('ouedit_f_city', lang),             mandatory: false, editable: true,  type: 'text',          value: formdata.city, helptext: help('city') });
   out += makeRow({ datasym: 'country',     label: t('ouedit_f_country', lang),            mandatory: false, editable: true,  type: 'text',          value: formdata.country, helptext: help('country') });
   out += makeRow({ datasym: 'postbox',     label: t('ouedit_f_postbox', lang),        mandatory: false, editable: true,  type: 'text',          value: formdata.postbox, helptext: help('postbox') });
   out += `<tr><td colspan="2"><strong>${t('contact_title', lang)}</strong></td></tr>\n`;
   out += makeRow({ datasym: 'phone1',      label: t('ouedit_f_phone1', lang),         mandatory: false, editable: true,  type: 'text',          value: formdata.phone1, helptext: help('phone1') });
   out += makeRow({ datasym: 'mobile1',     label: t('ouedit_f_mobile1', lang),    mandatory: false, editable: true,  type: 'text',          value: formdata.mobile1, helptext: help('mobile1') });
   out += makeRow({ datasym: 'fax1',        label: t('ouedit_f_fax1', lang),             mandatory: false, editable: true,  type: 'text',          value: formdata.fax1, helptext: help('fax1') });
   out += makeRow({ datasym: 'email1',      label: t('ouedit_f_email1', lang),           mandatory: false, editable: true,  type: 'text',          value: formdata.email1, helptext: help('email1') });
   out += makeRow({ datasym: 'www',         label: 'WWW',             mandatory: false, editable: true,  type: 'text',          value: formdata.www, helptext: help('www') });
   out += makeRow({ datasym: 'note',        label: t('ouedit_f_note', lang),       mandatory: false, editable: true,  type: 'textarea',      value: formdata.note, helptext: help('note') });
   out += makeRow({ datasym: 'tags',        label: t('todo_field_tags', lang),            mandatory: false, editable: true,  type: 'select',        value: formdata.tags,   options: tagsOptions, helptext: help('tags') });

   out += `<tr><td colspan="2"></td></tr>\n`
        + `<tr><td></td><td><div class="form_in">\n`
        + `<input type="submit" value="${esc(t('but_submit', lang))}">\n`
        + `<input type="reset"  value="${esc(t('but_reset',  lang))}">\n`;
   if (id > 0) {
      out += `<button type="button" id="remove_ou" class="btn btn-danger">${t('ou_but_delete', lang)}</button>\n`;
   }
   out += `</div></td></tr>\n</table>\n</div>\n</form>\n`;

   if (id > 0) {
      out += `<div id="dialog" style="display:none" title="${esc(t('ui_caution', lang))}">\n`
           + `<p>${t('ouedit_confirm_delete', lang)} <strong>"${esc(formdata.name)}"</strong></p>\n`
           + `<p>${t('confirm_irreversible', lang)}</p>\n`
           + `<form id="delete_ou_form" action="_wiki.html" method="post" accept-charset="UTF-8">\n`
           + `<input name="id" type="hidden" value="${esc(String(id))}">\n`
           + `<input name="action" type="hidden" value="remove">\n`
           + `</form>\n</div>\n`;
      out += `<script>
$(function(){
   var dlg = $('#dialog').dialog({
      autoOpen: false, resizable: false, modal: true,
      buttons: {
         '${t('person_confirm_delete_yes', lang)}': function(){ document.getElementById('delete_ou_form').submit(); },
         '${t('but_cancel',               lang)}':         function(){ $(this).dialog('close'); }
      }
   });
   $('#remove_ou').on('click', function(){ dlg.dialog('open'); });
});
</script>\n`;
   }

   return out;
}
