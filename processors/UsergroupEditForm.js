/**
 * @desc  Create/edit form for a usergroup (name, nickname, description, privileges, isteam flag).
 * @args  [-backto <url>  Return URL after save.]
 * @example  #[UsergroupEditForm -backto _wiki.html]#
 */
import { parseArgs }                              from '../lib/parseArgs.js';
import { query, queryOne }                       from '../lib/db.js';
import { esc, makeRow, toArray, resolveRedirect, makeHelpGetter } from '../lib/formHelper.js';
import { randomUUID }                            from 'node:crypto';
import { t, tf } from '../lib/texts.js';

const COLS = ['ugid', 'uuid', 'name', 'descr', 'nickname', 'privileges', 'isteam', 'tags'];

function pgArrayToJs(val) {
   if (Array.isArray(val)) return val;
   if (!val) return [];
   const s = String(val).trim().replace(/^\{/, '').replace(/\}$/, '');
   return s ? s.split(',').map(x => x.trim()).filter(x => x) : [];
}

function jsToPgArray(arr) {
   const items = (Array.isArray(arr) ? arr : [arr]).filter(x => x !== '');
   return `{${items.join(',')}}`;
}

// Return sorted unique union of two arrays
function sortedUnion(a, b) {
   return [...new Set([...a, ...b])].sort();
}

export default async function UsergroupEditForm(ctx, argsStr) {
   // Zweite Sicherung neben is_processors.needpriv: ändert Benutzer, Gruppen bzw. Seiten
   if (!ctx.session?.privileges?.includes('group_admin')) return '';
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';

   const opts = {
      uuid:       urlP.uuid ?? '',
      ugid:       urlP.ugid ?? '',
      action:     urlP.action ?? 'editUserGroup',
      filled:     urlP.filled ?? '0',
      backto:     urlP.backto ?? '_wiki.html',
      nameprefix:     urlP.nameprefix ?? '',
      tagcategories:  '',
   };
   Object.assign(opts, parseArgs(argsStr, urlP));

   const actions = ['newUserGroup', 'createUserGroup', 'updateUserGroup', 'editUserGroup', 'deleteUserGroup'];
   if (!opts.uuid) opts.action = 'newUserGroup';
   let action = actions.includes(opts.action) ? opts.action : 'newUserGroup';
   const filled = opts.filled === '1' || opts.filled === 1;

   const prefixList = opts.nameprefix ? opts.nameprefix.split(',').map(s => s.trim()).filter(s => s) : [];
   const firstPrefix = prefixList[0] ?? '';

   // Read from DB
   let dbdata = null;
   if (action !== 'newUserGroup') {
      dbdata = await queryOne(
         `SELECT ${COLS.join(',')} FROM is_usergroups WHERE uuid = $1`,
         [opts.uuid]
      );
      if (dbdata) {
         opts.ugid = String(dbdata.ugid);
         const ugid = dbdata.ugid;
         const memberRows = await query(
            `SELECT userid, roles FROM is_ugmembers WHERE ugid = $1`, [ugid]
         );
         dbdata._members = memberRows.map(r => String(r.userid));
         dbdata._fett    = memberRows.filter(r => r.roles === 'fett').map(r => String(r.userid));
      } else if (!['createUserGroup'].includes(action)) {
         action = 'newUserGroup';
         return `<div class="error">${esc(tf('ugedit_unknown_id', lang, { id: opts.uuid }))}</div>\n`;
      }
   }

   const exists = dbdata != null;
   const ugidNum = parseInt(opts.ugid || '0', 10);
   const isSpecial = ugidNum > 0 && ugidNum < 1000;
   const editable = !isSpecial;

   // deleteUserGroup
   if (action === 'deleteUserGroup') {
      if (exists) {
         try {
            await query('DELETE FROM is_pgmembers WHERE ugid = $1', [dbdata.ugid]);
            await query('DELETE FROM is_ugmembers WHERE ugid = $1', [dbdata.ugid]);
            await query('DELETE FROM is_usergroups WHERE uuid = $1', [opts.uuid]);
         } catch (e) {
            return `<div class="error"><h3>${t('msg_db_error', lang)}: ${esc(e.message)}</h3></div>\n`;
         }
         ctx.redirect = resolveRedirect(ctx, opts.backto);
         return '';
      }
      return `<div class="error">${t('ugedit_id_missing', lang)}</div>\n`;
   }

   if (exists && (action === 'createUserGroup' || action === 'newUserGroup')) {
      return `<div class="error">${t('ugedit_id_exists', lang)}</div>\n`;
   }

   // Build formdata
   const formdata = {};

   if (action === 'newUserGroup') {
      for (const col of COLS) formdata[col] = '';
      formdata.members = [];
      formdata.fett    = [];
      formdata.tags    = [];
      formdata.privileges = [];
      formdata.isteam  = 'false';
      opts.uuid = randomUUID();
   } else if (action === 'editUserGroup') {
      for (const col of COLS) {
         const v = dbdata[col];
         if (col === 'tags' || col === 'privileges') {
            formdata[col] = pgArrayToJs(v);
         } else if (col === 'isteam') {
            formdata[col] = v ? 'true' : 'false';
         } else {
            formdata[col] = String(v ?? '');
         }
      }
      formdata.members = dbdata._members;
      formdata.fett    = dbdata._fett;
   } else if (action === 'createUserGroup' || action === 'updateUserGroup') {
      formdata.name       = String(urlP.name ?? '');
      formdata.descr      = String(urlP.descr ?? '');
      formdata.nickname   = String(urlP.nickname ?? '');
      formdata.tags       = toArray(urlP.tags);
      formdata.privileges = toArray(urlP.privileges);
      formdata.members    = toArray(urlP.members);
      formdata.fett       = toArray(urlP.fett);
      const iteam = urlP.isteam;
      formdata.isteam = (iteam === 'true' || iteam === '1') ? 'true' : 'false';
   }

   const miss = {};
   let somethingmissing = false;
   if ((action === 'createUserGroup' || action === 'updateUserGroup') && filled) {
      for (const f of ['name', 'descr', 'nickname']) {
         if (!String(formdata[f] ?? '').trim()) {
            miss[f] = true;
            somethingmissing = true;
         }
      }
   }

   function nameOk(name) {
      if (!firstPrefix) return true;
      return new RegExp(`^${firstPrefix.replace('.', '\\.')}\.[a-z0-9_\\-\\.\\:]+$`).test(name);
   }

   // createUserGroup
   if (action === 'createUserGroup' && filled && !somethingmissing) {
      const existing = await queryOne('SELECT ugid FROM is_usergroups WHERE name = $1', [formdata.name]);
      if (existing) {
         return `<div class="error"><h3>${t('ugedit_name_exists', lang)}</h3></div>\n`;
      }
      if (!nameOk(formdata.name)) {
         return `<div class="error"><h4>${esc(tf('ugedit_name_prefix', lang, { prefix: firstPrefix }))}</h4></div>\n`;
      }
      const insertCols = COLS.filter(c => c !== 'ugid');
      const vals = insertCols.map(c => {
         if (c === 'uuid')       return opts.uuid;
         if (c === 'tags')       return formdata.tags;
         if (c === 'privileges') return formdata.privileges;
         if (c === 'isteam')     return formdata.isteam === 'true';
         return formdata[c] ?? '';
      });
      let ugid;
      try {
         const r = await queryOne(
            `INSERT INTO is_usergroups (${insertCols.join(',')}) VALUES (${insertCols.map((_,i)=>`$${i+1}`).join(',')}) RETURNING ugid`,
            vals
         );
         ugid = r.ugid;
      } catch (e) {
         return `<div class="error"><h3>${t('msg_db_error', lang)}: ${esc(e.message)}</h3></div>\n`;
      }
      // Insert members (union of members+fett)
      const allMembers = sortedUnion(formdata.members, formdata.fett);
      const fettSet = new Set(formdata.fett);
      for (const userid of allMembers) {
         if (!userid) continue;
         const role = fettSet.has(userid) ? 'fett' : '';
         await query('INSERT INTO is_ugmembers (ugid, userid, roles) VALUES ($1, $2, $3)', [ugid, userid, role]).catch(() => {});
      }
      ctx.redirect = resolveRedirect(ctx, opts.backto);
      return '';
   }

   // updateUserGroup
   if (action === 'updateUserGroup' && filled && !somethingmissing) {
      if (!nameOk(formdata.name)) {
         return `<div class="error"><h4>${esc(tf('ugedit_name_prefix', lang, { prefix: firstPrefix }))}</h4></div>\n`;
      }
      const changes = [];
      const vals = [];
      let idx = 1;
      const dbCols = ['name', 'descr', 'nickname', 'tags', 'privileges', 'isteam'];
      for (const col of dbCols) {
         if (col === 'tags' || col === 'privileges') {
            const newArr = pgArrayToJs(formdata[col]);
            const oldArr = pgArrayToJs(dbdata[col]);
            if ([...newArr].sort().join(',') !== [...oldArr].sort().join(',')) {
               changes.push(`${col}=$${idx++}`);
               vals.push(newArr);
            }
         } else if (col === 'isteam') {
            const newVal = formdata.isteam === 'true';
            const oldVal = !!dbdata.isteam;
            if (newVal !== oldVal) { changes.push(`${col}=$${idx++}`); vals.push(newVal); }
         } else {
            const newVal = String(formdata[col] ?? '');
            const oldVal = String(dbdata[col] ?? '');
            if (newVal !== oldVal) { changes.push(`${col}=$${idx++}`); vals.push(newVal); }
         }
      }
      if (changes.length) {
         vals.push(opts.uuid);
         try {
            await query(`UPDATE is_usergroups SET ${changes.join(',')} WHERE uuid=$${idx}`, vals);
         } catch (e) {
            return `<div class="error">${t('ui_db_error', lang)} ${esc(e.message)}</div>\n`;
         }
      }
      // Update members
      const allNew = sortedUnion(formdata.members, formdata.fett);
      const allOld = sortedUnion(dbdata._members, dbdata._fett);
      const fettSetNew = new Set(formdata.fett);
      if (JSON.stringify(allNew) !== JSON.stringify(allOld) || JSON.stringify([...fettSetNew].sort()) !== JSON.stringify([...new Set(dbdata._fett)].sort())) {
         await query('DELETE FROM is_ugmembers WHERE ugid = $1', [dbdata.ugid]);
         for (const userid of allNew) {
            if (!userid) continue;
            const role = fettSetNew.has(userid) ? 'fett' : '';
            await query('INSERT INTO is_ugmembers (ugid, userid, roles) VALUES ($1, $2, $3)', [dbdata.ugid, userid, role]).catch(() => {});
         }
      }
      ctx.redirect = resolveRedirect(ctx, opts.backto);
      return '';
   }

   // Load selection lists
   const privRows = await query('SELECT name, descr FROM is_privileges ORDER BY descr');
   const privOptions = privRows.map(r => [r.name, r.descr]);

   const userRows = await query(
      `SELECT is_users.pid, firstname, name FROM is_persons, is_users WHERE is_persons.pid=is_users.pid AND is_users.status = 1 ORDER BY name`
   );
   const userOptions = userRows.map(r => [String(r.pid), `${r.firstname} ${r.name}`]);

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
   const tagsOptions = [];
   { let lastCat = null;
     for (const r of tagRows) {
        if (r.category !== lastCat) { tagsOptions.push([null, r.cat_label || r.category]); lastCat = r.category; }
        tagsOptions.push([r.tag_id, r.label]);
     }
   }

   const nextaction = (action === 'newUserGroup') ? 'createUserGroup' : 'updateUserGroup';

   let mustPrefix = '';
   if (editable) {
      if (prefixList.length === 1) {
         mustPrefix = `<li>${esc(tf('ugedit_hint_prefix_one', lang, { prefix: firstPrefix }))}</li>`;
      } else if (prefixList.length > 1) {
         mustPrefix = `<li>${esc(tf('pgedit_hint_prefix', lang, { prefix: prefixList.map(p => `"${p}."`).join(` ${t('pgedit_or', lang)} `) }))}</li>`;
      }
   }

   let out = `<h4>${t('group_title', lang)} (ID=${esc(opts.ugid)})</h4>\n`;
   if (filled && somethingmissing) {
      out += `<div class="form_label_undef">${t('form_pleasecomplete', lang)}</div>\n`;
   }

   if (editable) {
      out += `<div class="info"><ul>`
           + `<li>${esc(t('pgedit_hint_nickname', lang))}</li>`
           + `<li>${esc(tf('pgedit_hint_name', lang, { prefix: firstPrefix }))}</li>`
           + mustPrefix
           + `</ul></div>\n`;
   } else {
      out += `<div class="info">${t('group_auto_info', lang)}</div>\n`;
   }

   out += `<form action="edit.html?uuid=${encodeURIComponent(opts.uuid)}&action=${nextaction}&backto=${encodeURIComponent(opts.backto)}" method="post" accept-charset="UTF-8">\n`
        + `<div style="margin-left:10px">\n`
        + `<input name="uuid" type="hidden" value="${esc(opts.uuid)}">\n`
        + `<input name="ugid" type="hidden" value="${esc(opts.ugid)}">\n`
        + `<input name="filled" type="hidden" value="1">\n`
        + `<table border="0" cellspacing="0" cellpadding="0">\n`
        + `<tr><td colspan="2">* = ${t('form_mustfill', lang)}</td></tr>\n`;

   const help = makeHelpGetter('usergroup', lang);

   out += makeRow({ datasym: 'name',       label: t('group_field_name', lang),           mandatory: true,  editable, type: 'text',   value: formdata.name,       missing: miss.name, helptext: help('name') });
   out += makeRow({ datasym: 'descr',      label: t('ui_col_descr', lang),          mandatory: true,  editable, type: 'text',   value: formdata.descr,      missing: miss.descr, helptext: help('descr') });
   out += makeRow({ datasym: 'nickname',   label: t('whitelist_col_nickname', lang),             mandatory: true,  editable, type: 'text',   value: formdata.nickname,   missing: miss.nickname, helptext: help('nickname') });

   if (editable) {
      out += makeRow({ datasym: 'privileges', label: t('ugedit_f_privileges', lang), mandatory: false, editable: true,    type: 'select', value: formdata.privileges, options: privOptions, helptext: help('privileges') });
      out += makeRow({ datasym: 'members',    label: t('ugedit_f_members', lang),            mandatory: false, editable: true,    type: 'select', value: formdata.members,    options: userOptions, helptext: help('members') });
      out += makeRow({ datasym: 'fett',       label: t('ugedit_f_fett', lang),         mandatory: false, editable: true,    type: 'select', value: formdata.fett,       options: userOptions, helptext: help('fett') });
      out += makeRow({ datasym: 'isteam',     label: t('ugedit_f_isteam', lang), mandatory: false, editable: true,   type: 'checkbox', value: formdata.isteam, helptext: help('isteam') });
      out += makeRow({ datasym: 'tags',       label: t('todo_field_tags', lang),                  mandatory: false, editable: true,    type: 'select', value: formdata.tags,       options: tagsOptions, helptext: help('tags') });
   } else {
      out += makeRow({ datasym: 'privileges', label: t('ugedit_f_privileges', lang), mandatory: false, editable: false,   type: 'text',   value: formdata.privileges?.join(', ') ?? '', helptext: help('privileges') });
      out += makeRow({ datasym: 'members',    label: t('ugedit_f_members', lang),            mandatory: false, editable: false,   type: 'textarea', value: formdata.members?.join('\n') ?? '', helptext: help('members') });
      out += makeRow({ datasym: 'tags',       label: t('todo_field_tags', lang),                  mandatory: false, editable: true,    type: 'select', value: formdata.tags,       options: tagsOptions, helptext: help('tags') });
   }

   out += `<tr><td colspan="2"></td></tr>\n`;

   if (editable) {
      out += `<tr><td></td><td><div class="form_in">\n`
           + `<input type="submit" value="${esc(t('but_submit', lang))}">\n`
           + `<input type="reset" value="${esc(t('but_reset', lang))}">\n`;
      if (opts.uuid) {
         out += `<button type="button" id="remove_group" class="btn btn-danger">${t('group_but_delete', lang)}</button>\n`;
      }
      out += `</div></td></tr>\n`;
   }

   out += `</table>\n</div>\n</form>\n`;

   out += `<div id="dialog" style="display:none" title="${esc(t('ui_caution', lang))}">\n`
        + `<p>${t('group_confirm_delete', lang)} <strong>"${esc(formdata.nickname)}"</strong></p>\n`
        + `<p>${t('confirm_irreversible', lang)}</p>\n`
        + `<form id="delete_group_form" action="edit.html" method="post" accept-charset="UTF-8">\n`
        + `<input name="ugid" type="hidden" value="${esc(opts.ugid)}">\n`
        + `<input name="uuid" type="hidden" value="${esc(opts.uuid)}">\n`
        + `<input name="action" type="hidden" value="deleteUserGroup">\n`
        + `</form>\n</div>\n`;

   out += `<script>
$(function(){
   var dlg = $('#dialog').dialog({
      autoOpen: false, resizable: false, modal: true,
      buttons: {
         '${t('person_confirm_delete_yes', lang)}': function(){ document.getElementById('delete_group_form').submit(); },
         '${t('but_cancel',               lang)}':         function(){ $(this).dialog('close'); }
      }
   });
   $('#remove_group').on('click', function(){ dlg.dialog('open'); });
});
</script>\n`;

   return out;
}
