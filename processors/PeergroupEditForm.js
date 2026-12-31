/**
 * @desc  Create/edit form for a peergroup (name, nickname, description, privileges, member groups).
 * @args  [-backto <url>  Return URL after save.]
 * @example  #[PeergroupEditForm -backto _wiki.html]#
 */
import { parseArgs }                         from '../lib/parseArgs.js';
import { query, queryOne }                  from '../lib/db.js';
import { esc, makeRow, toArray, resolveRedirect, makeHelpGetter } from '../lib/formHelper.js';
import { randomUUID }                       from 'node:crypto';
import { t }                               from '../lib/texts.js';

// Columns in is_peergroups (pgid is serial, never in INSERT)
const COLS = ['pgid', 'uuid', 'name', 'descr', 'nickname', 'privileges', 'tags'];

// Convert PostgreSQL text[] (string like "{a,b,c}") to JS array
function pgArrayToJs(val) {
   if (Array.isArray(val)) return val;
   if (!val) return [];
   const s = String(val).trim().replace(/^\{/, '').replace(/\}$/, '');
   return s ? s.split(',').map(x => x.trim()).filter(x => x) : [];
}

// Convert JS array to PostgreSQL text[] literal
function jsToPgArray(arr) {
   const items = (Array.isArray(arr) ? arr : [arr]).filter(x => x !== '');
   return `{${items.join(',')}}`;
}

export default async function PeergroupEditForm(ctx, argsStr) {
   // Zweite Sicherung neben is_processors.needpriv: ändert Benutzer, Gruppen bzw. Seiten
   if (!ctx.session?.privileges?.includes('group_admin')) return '';
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';

   const opts = {
      uuid:       urlP.uuid ?? '',
      pgid:       urlP.pgid ?? '',
      action:     urlP.action ?? 'editPeerGroup',
      filled:     urlP.filled ?? '0',
      backto:     urlP.backto ?? '_wiki.html',
      nameprefix:    urlP.nameprefix ?? '',
      tagcategories: '',
   };
   Object.assign(opts, parseArgs(argsStr, urlP));

   const actions = ['newPeerGroup', 'createPeerGroup', 'updatePeerGroup', 'editPeerGroup', 'deletePeerGroup'];
   if (!opts.uuid) opts.action = 'newPeerGroup';
   let action = actions.includes(opts.action) ? opts.action : 'newPeerGroup';
   const filled = opts.filled === '1' || opts.filled === 1;

   // Build nameprefix list (comma-separated)
   const prefixList = opts.nameprefix ? opts.nameprefix.split(',').map(s => s.trim()).filter(s => s) : [];
   const firstPrefix = prefixList[0] ?? '';

   // Read from DB
   let dbdata = null;
   if (action !== 'newPeerGroup') {
      dbdata = await queryOne(
         `SELECT ${COLS.join(',')} FROM is_peergroups WHERE uuid = $1`,
         [opts.uuid]
      );
      if (dbdata) {
         opts.pgid = String(dbdata.pgid);
         // Load members from is_pgmembers
         const memberRows = await query('SELECT ugid FROM is_pgmembers WHERE pgid = $1', [dbdata.pgid]);
         dbdata._members = memberRows.map(r => String(r.ugid));
      } else if (!['createPeerGroup'].includes(action)) {
         action = 'newPeerGroup';
         return `<div class="error">${t('pgedit_not_found', lang, 'Eine Gruppe mit der ID ist nicht bekannt!')} (ID: "${esc(opts.uuid)}")</div>\n`;
      }
   }

   const exists = dbdata != null;

   // deletePeerGroup
   if (action === 'deletePeerGroup') {
      if (exists) {
         try {
            await query('DELETE FROM is_pgmembers WHERE pgid = $1', [dbdata.pgid]);
            await query('DELETE FROM is_peergroups WHERE uuid = $1', [opts.uuid]);
         } catch (e) {
            return `<div class="error"><h3>${t('pgedit_db_error', lang, 'Datenbankfehler:')} ${esc(e.message)}</h3></div>\n`;
         }
         ctx.redirect = resolveRedirect(ctx, opts.backto);
         return '';
      }
      return `<div class="error">${t('pgedit_not_exists', lang, 'Eine Gruppe mit dieser ID existiert nicht')}</div>\n`;
   }

   if (exists && (action === 'createPeerGroup' || action === 'newPeerGroup')) {
      return `<div class="error">${t('pgedit_id_exists', lang, 'Eine Gruppe mit dieser ID existiert schon')}</div>\n`;
   }

   // Build formdata
   const formdata = {};

   if (action === 'newPeerGroup') {
      for (const col of COLS) formdata[col] = '';
      formdata.gmembers = [];
      formdata.tags = [];
      opts.uuid = randomUUID();
   } else if (action === 'editPeerGroup') {
      for (const col of COLS) {
         const v = dbdata[col];
         formdata[col] = (col === 'tags' || col === 'privileges') ? pgArrayToJs(v) : String(v ?? '');
      }
      formdata.gmembers = dbdata._members;
   } else if (action === 'createPeerGroup' || action === 'updatePeerGroup') {
      formdata.name     = String(urlP.name     ?? '');
      formdata.descr    = String(urlP.descr    ?? '');
      formdata.nickname = String(urlP.nickname ?? '');
      formdata.tags     = toArray(urlP.tags);
      formdata.gmembers = toArray(urlP.gmembers);
   }

   const miss = {};
   let somethingmissing = false;
   if ((action === 'createPeerGroup' || action === 'updatePeerGroup') && filled) {
      for (const f of ['nickname', 'descr']) {
         if (!String(formdata[f] ?? '').trim()) {
            miss[f] = true;
            somethingmissing = true;
         }
      }
   }

   // Validate name convention
   function nameOk(name) {
      if (!firstPrefix) return true;
      return new RegExp(`^${firstPrefix.replace('.', '\\.')}\.[a-z0-9_\\-\\.\\:]+$`).test(name);
   }

   // createPeerGroup
   if (action === 'createPeerGroup' && filled && !somethingmissing) {
      const existing = await queryOne('SELECT pgid FROM is_peergroups WHERE name = $1', [formdata.name]);
      if (existing) {
         return `<div class="error"><h3>${t('pgedit_name_exists', lang, 'Den Namen gibt es schon')}</h3></div>\n`;
      }
      if (!nameOk(formdata.name)) {
         return `<div class="error"><h4>${t('pgedit_name_prefix', lang, 'Der Name muss mit beginnen.')} "${esc(firstPrefix)}."</h4></div>\n`;
      }
      const insertCols = COLS.filter(c => c !== 'pgid');
      const vals = insertCols.map(c => {
         if (c === 'uuid')       return opts.uuid;
         if (c === 'tags')       return formdata.tags;
         if (c === 'privileges') return [];
         return formdata[c] ?? '';
      });
      let pgid;
      try {
         const r = await queryOne(
            `INSERT INTO is_peergroups (${insertCols.join(',')}) VALUES (${insertCols.map((_,i)=>`$${i+1}`).join(',')}) RETURNING pgid`,
            vals
         );
         pgid = r.pgid;
      } catch (e) {
         return `<div class="error"><h3>${t('pgedit_db_error', lang, 'Datenbankfehler:')} ${esc(e.message)}</h3></div>\n`;
      }
      // Insert members
      for (const ugid of formdata.gmembers) {
         if (ugid) await query('INSERT INTO is_pgmembers (pgid, ugid) VALUES ($1, $2)', [pgid, ugid]).catch(() => {});
      }
      ctx.redirect = resolveRedirect(ctx, opts.backto);
      return '';
   }

   // updatePeerGroup
   if (action === 'updatePeerGroup' && filled && !somethingmissing) {
      if (!nameOk(formdata.name)) {
         return `<div class="error"><h4>${t('pgedit_name_prefix', lang, 'Der Name muss mit beginnen.')} "${esc(firstPrefix)}."</h4></div>\n`;
      }
      const changes = [];
      const vals = [];
      let idx = 1;
      for (const col of ['name', 'descr', 'nickname', 'tags']) {
         if (col === 'tags') {
            const newArr = formdata.tags;
            const oldArr = pgArrayToJs(dbdata.tags);
            if ([...newArr].sort().join(',') !== [...oldArr].sort().join(',')) {
               changes.push(`tags=$${idx++}`);
               vals.push(newArr);
            }
         } else {
            const newVal = String(formdata[col] ?? '');
            const oldVal = String(dbdata[col] ?? '');
            if (newVal !== oldVal) { changes.push(`${col}=$${idx++}`); vals.push(newVal); }
         }
      }
      if (changes.length) {
         vals.push(opts.uuid);
         try {
            await query(`UPDATE is_peergroups SET ${changes.join(',')} WHERE uuid=$${idx}`, vals);
         } catch (e) {
            return `<div class="error">${t('pgedit_db_error', lang, 'Datenbankfehler:')} ${esc(e.message)}</div>\n`;
         }
      }
      // Update members
      const newMembers = formdata.gmembers.map(String);
      const oldMembers = dbdata._members.map(String);
      if (JSON.stringify(newMembers.sort()) !== JSON.stringify(oldMembers.sort())) {
         await query('DELETE FROM is_pgmembers WHERE pgid = $1', [dbdata.pgid]);
         for (const ugid of newMembers) {
            if (ugid) await query('INSERT INTO is_pgmembers (pgid, ugid) VALUES ($1, $2)', [dbdata.pgid, ugid]).catch(() => {});
         }
      }
      ctx.redirect = resolveRedirect(ctx, opts.backto);
      return '';
   }

   // Load selection lists
   const groupRows = await query('SELECT ugid, nickname FROM is_usergroups ORDER BY nickname');
   const groupsOptions = groupRows.map(r => [String(r.ugid), r.nickname]);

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

   // Determine next action
   const nextaction = (action === 'newPeerGroup') ? 'createPeerGroup' : 'updatePeerGroup';

   let mustPrefix = '';
   if (prefixList.length === 1) {
      mustPrefix = `<li>Der Gruppenname muss mit "${esc(firstPrefix)}." beginnen!</li>`;
   } else if (prefixList.length > 1) {
      mustPrefix = `<li>Der Gruppenname muss mit ${prefixList.map(p => `"${esc(p)}."`).join(' oder ')} beginnen!</li>`;
   }

   let out = `<h4>${t('pgedit_title', lang, 'Gruppendaten: (ID=')}${esc(opts.pgid)})</h4>\n`;
   if (filled && somethingmissing) {
      out += `<div class="form_label_undef">${t('form_pleasecomplete', lang, 'Bitte vervollständige oder korrigiere die Angaben.')}</div>\n`;
   }
   out += `<div class="info"><ul>`
        + `<li>Der Spitzname ist der Name wie Menschen ihn verwenden, z.B. "AG Dokumentation"</li>`
        + `<li>Der Gruppenname ist ein Symbol, z.B. "${esc(firstPrefix)}.ag_docu"</li>`
        + mustPrefix
        + `</ul></div>\n`;

   out += `<form action="edit.html?uuid=${encodeURIComponent(opts.uuid)}&action=${nextaction}&backto=${encodeURIComponent(opts.backto)}" method="post" accept-charset="UTF-8">\n`
        + `<div style="margin-left:10px">\n`
        + `<input name="uuid" type="hidden" value="${esc(opts.uuid)}">\n`
        + `<input name="pgid" type="hidden" value="${esc(opts.pgid)}">\n`
        + `<input name="filled" type="hidden" value="1">\n`
        + `<table border="0" cellspacing="0" cellpadding="0">\n`
        + `<tr><td colspan="2">* = ${t('form_mustfill', lang, 'Pflichtfelder')}</td></tr>\n`;

   const help = makeHelpGetter('peergroup', lang);

   out += makeRow({ datasym: 'name',     label: 'Gruppenname',            mandatory: true,  editable: true, type: 'text',   value: formdata.name,     missing: miss.name, helptext: help('name') });
   out += makeRow({ datasym: 'descr',    label: 'Beschreibung',           mandatory: true,  editable: true, type: 'text',   value: formdata.descr,    missing: miss.descr, helptext: help('descr') });
   out += makeRow({ datasym: 'nickname', label: 'Spitzname',              mandatory: true,  editable: true, type: 'text',   value: formdata.nickname, missing: miss.nickname, helptext: help('nickname') });
   out += makeRow({ datasym: 'gmembers', label: 'Gruppen als Mitglieder', mandatory: false, editable: true, type: 'select', value: formdata.gmembers, options: groupsOptions, helptext: help('gmembers') });
   out += makeRow({ datasym: 'tags',     label: 'Tags',                   mandatory: false, editable: true, type: 'select', value: formdata.tags,     options: tagsOptions, helptext: help('tags') });

   out += `<tr><td colspan="2"></td></tr>\n`
        + `<tr><td></td><td><div class="form_in">\n`
        + `<input type="submit" value="${esc(t('but_submit', lang, 'Abschicken'))}">\n`
        + `<input type="reset" value="${esc(t('but_reset', lang, 'Zurücksetzen'))}">\n`;
   if (opts.uuid) {
      out += `<button type="button" id="remove_group" class="btn btn-danger">${t('pgedit_but_delete', lang, 'Gruppe löschen')}</button>\n`;
   }
   out += `</div></td></tr>\n</table>\n</div>\n</form>\n`;

   out += `<div id="dialog" style="display:none" title="VORSICHT!">\n`
        + `<p>${t('pgedit_confirm_delete', lang, 'Soll die Gruppe wirklich gelöscht werden?')} <strong>"${esc(formdata.nickname)}"</strong></p>\n`
        + `<p>${t('confirm_irreversible', lang, 'Diese Aktion ist unumkehrbar')}</p>\n`
        + `<form id="delete_peergroup_form" action="edit.html" method="post" accept-charset="UTF-8">\n`
        + `<input name="pgid" type="hidden" value="${esc(opts.pgid)}">\n`
        + `<input name="uuid" type="hidden" value="${esc(opts.uuid)}">\n`
        + `<input name="action" type="hidden" value="deletePeerGroup">\n`
        + `</form>\n</div>\n`;

   out += `<script>
$(function(){
   var dlg = $('#dialog').dialog({
      autoOpen: false, resizable: false, modal: true,
      buttons: {
         '${t('person_confirm_delete_yes', lang, 'Wirklich löschen')}': function(){ document.getElementById('delete_peergroup_form').submit(); },
         '${t('but_cancel',               lang, 'Abbrechen')}':         function(){ $(this).dialog('close'); }
      }
   });
   $('#remove_group').on('click', function(){ dlg.dialog('open'); });
});
</script>\n`;

   return out;
}
