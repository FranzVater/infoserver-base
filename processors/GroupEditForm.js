/**
 * @desc  Create/edit form for a usergroup (name, nickname, privileges, description).
 * @args  [-nameprefix <string>  Required name prefix for validation.]  [-backto <url>  Return URL after save.]
 * @example  #[GroupEditForm -backto _wiki.html]#
 */
import { parseArgs }              from '../lib/parseArgs.js';
import { query, queryOne }       from '../lib/db.js';
import { esc, makeRow, toArray, makeHelpGetter } from '../lib/formHelper.js';
import { randomUUID }            from 'node:crypto';
import { t }                     from '../lib/texts.js';

function pgArrayToJs(val) {
   if (Array.isArray(val)) return val;
   if (!val) return [];
   const s = String(val).trim().replace(/^\{/, '').replace(/\}$/, '');
   return s ? s.split(',').map(x => x.trim()).filter(x => x) : [];
}

export default async function GroupEditForm(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';
   const opts = { nameprefix: '', backto: '_wiki.html', tagcategories: '' };
   Object.assign(opts, parseArgs(argsStr, urlP));

   const uuid   = urlP.uuid ?? '';
   const ugid   = parseInt(urlP.ugid ?? urlP.id ?? '0', 10);
   const action = urlP.action ?? '';

   const prefixList  = opts.nameprefix ? opts.nameprefix.split(',').map(s => s.trim()).filter(s => s) : [];
   const firstPrefix = prefixList[0] ?? '';

   // deleteGroup
   if (action === 'deleteGroup' && uuid) {
      try {
         await query('DELETE FROM is_ugmembers WHERE ugid = (SELECT ugid FROM is_usergroups WHERE uuid=$1)', [uuid]);
         await query('DELETE FROM is_pgmembers WHERE ugid = (SELECT ugid FROM is_usergroups WHERE uuid=$1)', [uuid]);
         await query('DELETE FROM is_usergroups WHERE uuid = $1', [uuid]);
      } catch (e) {
         return `<div class="error">${esc(e.message)}</div>\n`;
      }
      ctx.redirect = opts.backto;
      return '';
   }

   // Load existing group
   let dbdata = null;
   if (uuid) {
      dbdata = await queryOne('SELECT ugid, uuid, name, descr, nickname, isteam, tags FROM is_usergroups WHERE uuid=$1', [uuid]);
   } else if (ugid > 0) {
      dbdata = await queryOne('SELECT ugid, uuid, name, descr, nickname, isteam, tags FROM is_usergroups WHERE ugid=$1', [ugid]);
   }

   const isNew    = dbdata == null;
   const newUuid  = isNew ? randomUUID() : (dbdata?.uuid ?? '');
   const curUgid  = dbdata?.ugid ?? 0;

   const catFilter = opts.tagcategories ? opts.tagcategories.split(',').map(s => s.trim()).filter(s => s) : [];
   const tagRows = catFilter.length
      ? await query(
           `SELECT t.tag_id, t.label, t.category, c.label AS cat_label
            FROM is_tags t LEFT JOIN is_tag_categories c ON t.category = c.category_id
            WHERE t.category = ANY($1) ORDER BY t.category, t.sortkey, t.label`,
           [catFilter])
      : await query(
           `SELECT t.tag_id, t.label, t.category, c.label AS cat_label
            FROM is_tags t LEFT JOIN is_tag_categories c ON t.category = c.category_id
            ORDER BY t.category, t.sortkey, t.label`);
   const tagOpts = [];
   let lastCat = null;
   for (const r of tagRows) {
      if (r.category !== lastCat) {
         tagOpts.push([null, r.cat_label || r.category]);
         lastCat = r.category;
      }
      tagOpts.push([r.tag_id, r.label]);
   }

   // Build formdata
   const formdata = {
      name:     '',
      descr:    '',
      nickname: '',
      isteam:   'false',
      tags:     [],
   };

   if (!isNew) {
      formdata.name     = dbdata.name     ?? '';
      formdata.descr    = dbdata.descr    ?? '';
      formdata.nickname = dbdata.nickname ?? '';
      formdata.isteam   = dbdata.isteam ? 'true' : 'false';
      formdata.tags     = pgArrayToJs(dbdata.tags);
   }

   if (action === 'createGroup' || action === 'updateGroup') {
      formdata.name     = String(urlP.name     ?? formdata.name);
      formdata.descr    = String(urlP.descr    ?? formdata.descr);
      formdata.nickname = String(urlP.nickname ?? formdata.nickname);
      const it = urlP.isteam;
      formdata.isteam   = (it === 'true' || it === '1') ? 'true' : 'false';
      formdata.tags     = urlP.tags == null ? [] : toArray(urlP.tags);
   }

   // Validate
   const miss = {};
   let somethingmissing = false;
   if (action === 'createGroup' || action === 'updateGroup') {
      for (const f of ['name', 'descr', 'nickname']) {
         if (!String(formdata[f] ?? '').trim()) { miss[f] = true; somethingmissing = true; }
      }
   }

   function nameOk(name) {
      if (!firstPrefix) return true;
      return new RegExp(`^${firstPrefix.replace(/\./g, '\\.')}\.[a-z0-9_.\\-:]+$`).test(name);
   }

   // Save
   if ((action === 'createGroup' || action === 'updateGroup') && !somethingmissing) {
      if (!nameOk(formdata.name)) {
         return `<div class="error">${t('grpedit_name_prefix', lang, 'Der Name muss mit beginnen.')} "${esc(firstPrefix)}."</div>\n`;
      }
      try {
         if (isNew) {
            await query(
               `INSERT INTO is_usergroups (uuid, name, descr, nickname, isteam, tags) VALUES ($1,$2,$3,$4,$5,$6)`,
               [newUuid, formdata.name, formdata.descr, formdata.nickname, formdata.isteam === 'true', formdata.tags]
            );
         } else {
            await query(
               `UPDATE is_usergroups SET name=$1, descr=$2, nickname=$3, isteam=$4, tags=$5 WHERE uuid=$6`,
               [formdata.name, formdata.descr, formdata.nickname, formdata.isteam === 'true', formdata.tags, newUuid]
            );
         }
      } catch (e) {
         return `<div class="error">${esc(e.message)}</div>\n`;
      }
      ctx.redirect = opts.backto;
      return '';
   }

   const nextAction = isNew ? 'createGroup' : 'updateGroup';
   const help = makeHelpGetter('group', lang);

   let out = `<h4>${t('grpedit_title', lang, 'Gruppe bearbeiten (ID=')}${esc(String(curUgid))})</h4>\n`;
   if ((action === 'createGroup' || action === 'updateGroup') && somethingmissing) {
      out += `<div class="form_label_undef">${t('form_pleasecomplete', lang, 'Bitte vervollständige oder korrigiere die Angaben.')}</div>\n`;
   }

   if (prefixList.length) {
      out += `<div class="info"><ul>`
           + `<li>Spitzname: menschenlesbar, z.B. "AG Dokumentation"</li>`
           + `<li>Gruppenname: Symbol, z.B. "${esc(firstPrefix)}.ag_docu"</li>`
           + `<li>Name muss mit "${esc(firstPrefix)}." beginnen</li>`
           + `</ul></div>\n`;
   }

   out += `<form action="edit.html?uuid=${encodeURIComponent(newUuid)}&action=${nextAction}&backto=${encodeURIComponent(opts.backto)}" method="post" accept-charset="UTF-8">\n`
        + `<div style="margin-left:10px">\n`
        + `<input name="uuid"  type="hidden" value="${esc(newUuid)}">\n`
        + `<table border="0" cellspacing="0" cellpadding="0">\n`
        + `<tr><td colspan="2">* = ${t('form_mustfill', lang, 'Pflichtfelder')}</td></tr>\n`;

   out += makeRow({ datasym: 'name',     label: 'Gruppenname',  mandatory: true,  editable: true, type: 'text',     value: formdata.name,     missing: miss.name, helptext: help('name') });
   out += makeRow({ datasym: 'descr',    label: 'Beschreibung', mandatory: true,  editable: true, type: 'text',     value: formdata.descr,    missing: miss.descr, helptext: help('descr') });
   out += makeRow({ datasym: 'nickname', label: 'Spitzname',    mandatory: true,  editable: true, type: 'text',     value: formdata.nickname, missing: miss.nickname, helptext: help('nickname') });
   out += makeRow({ datasym: 'isteam',   label: 'Ist AG',       mandatory: false, editable: true, type: 'checkbox', value: formdata.isteam,   helptext: help('isteam') });
   out += makeRow({ datasym: 'tags',     label: 'Tags',         mandatory: false, editable: true, type: 'select',   value: formdata.tags,     options: tagOpts, helptext: help('tags') });

   out += `<tr><td colspan="2"></td></tr>\n`
        + `<tr><td></td><td><div class="form_in">\n`
        + `<input type="submit" value="${esc(t('but_submit', lang, 'Abschicken'))}">\n`
        + `<input type="reset" value="${esc(t('but_reset', lang, 'Zurücksetzen'))}">\n`;

   if (!isNew) {
      out += `<button type="button" id="remove_group" class="btn btn-danger">${t('grpedit_but_delete', lang, 'Gruppe löschen')}</button>\n`;
   }

   out += `</div></td></tr>\n</table>\n</div>\n</form>\n`;

   if (!isNew) {
      out += `<div id="dialog" style="display:none" title="VORSICHT!">\n`
           + `<p>${t('grpedit_confirm_delete', lang, 'Gruppe wirklich löschen?')} <strong>"${esc(formdata.nickname)}"</strong></p>\n`
           + `<p>${t('confirm_irreversible', lang, 'Diese Aktion ist unumkehrbar')}</p>\n`
           + `<form id="delete_group_form" action="edit.html" method="post" accept-charset="UTF-8">\n`
           + `<input name="uuid"   type="hidden" value="${esc(newUuid)}">\n`
           + `<input name="action" type="hidden" value="deleteGroup">\n`
           + `</form>\n</div>\n`;
      out += `<script>
$(function(){
   var dlg = $('#dialog').dialog({
      autoOpen: false, resizable: false, modal: true,
      buttons: {
         '${t('person_confirm_delete_yes', lang, 'Wirklich löschen')}': function(){ document.getElementById('delete_group_form').submit(); },
         '${t('but_cancel',               lang, 'Abbrechen')}':         function(){ $(this).dialog('close'); }
      }
   });
   $('#remove_group').on('click', function(){ dlg.dialog('open'); });
});
</script>\n`;
   }

   return out;
}
