/**
 * @desc  Admin form for creating or editing a user account with login, password, status, and linked person fields.
 * @args  [-backto <url>  Return URL after save.]
 * @example  #[UserEditForm -backto _wiki.html]#
 */
import { parseArgs }              from '../lib/parseArgs.js';
import { query, queryOne }       from '../lib/db.js';
import { esc, makeRow, toArray, USER_STATUS_OPTIONS, makeHelpGetter } from '../lib/formHelper.js';
import { hashPassword }          from '../lib/session.js';
import { t }                    from '../lib/texts.js';

const COLS = ['pid', 'nickname', 'login', 'entrydate', 'exitdate', 'status',
              'salutation', 'note',
              'privileges', 'initpw', 'tags', 'is_guest'];
const DATE_COLS  = new Set(['entrydate', 'exitdate']);
const INT_COLS   = new Set(['status']);
const ARRAY_COLS = new Set(['privileges', 'tags']);
const BOOL_COLS  = new Set(['is_guest']);
const MANDATORY  = new Set(['nickname', 'login', 'status', 'salutation']);

function pgArrayToJs(val) {
   if (Array.isArray(val)) return val;
   if (!val) return [];
   const s = String(val).trim().replace(/^\{/, '').replace(/\}$/, '');
   return s ? s.split(',').map(x => x.trim()).filter(x => x) : [];
}

function toDbVal(col, val) {
   if (ARRAY_COLS.has(col)) return Array.isArray(val) ? val : toArray(val);
   const s = String(val ?? '').trim();
   if (DATE_COLS.has(col)) return s || null;
   if (INT_COLS.has(col))  return s === '' ? null : (parseInt(s, 10) || null);
   if (BOOL_COLS.has(col)) return s === 'true';
   return s;
}

export default async function UserEditForm(ctx, argsStr) {
   // Zweite Sicherung neben is_processors.needpriv: ändert Benutzer, Gruppen bzw. Seiten
   if (!ctx.session?.privileges?.includes('group_admin')) return '';
   const urlP   = ctx.params ?? {};
   const id     = parseInt(urlP.id ?? '0', 10);
   const action = String(urlP.action ?? '');
   const lang   = ctx.lang ?? 'de';

   if (id <= 0) {
      ctx.redirect = '/coop/works/de/wikipage/portal.admin.persons/_wiki.html';
      return '';
   }

   // Remove / remove_from_groups actions
   if (action === 'remove' || action === 'remove_from_groups') {
      let acktext = '';
      if (action === 'remove') {
         try { await query('DELETE FROM is_users WHERE pid = $1', [id]); }
         catch (e) { return `<div class="error">${esc(e.message)}</div>\n`; }
         acktext += `<p>${t('user_removed', lang, 'Der/die BenutzerIn wurde aus der Datenbank entfernt')}</p>`;
      }
      await query('DELETE FROM is_ugmembers WHERE userid = $1', [id]).catch(() => {});
      await query('DELETE FROM is_pgmembers WHERE ugid   = $1', [id]).catch(() => {});
      acktext += `<p>${t('user_removed_groups', lang, 'Der/die BenutzerIn wurde aus allen Gruppen entfernt')}</p>`;
      return `<div class="ack">${acktext}</div>\n`;
   }

   const filled = action === 'update';

   const dbUser   = await queryOne(`SELECT ${COLS.join(',')} FROM is_users WHERE pid = $1`, [id]);
   const dbPerson = await queryOne(
      'SELECT pid, name, firstname, middlename, title, displayname, email1 FROM is_persons WHERE pid = $1', [id]
   );

   const isNew = dbUser == null;

   // Build formdata
   const formdata = {};
   if (isNew) {
      for (const col of COLS) formdata[col] = ARRAY_COLS.has(col) ? [] : '';
      formdata.pid = String(id);
   } else {
      for (const col of COLS) {
         formdata[col] = ARRAY_COLS.has(col) ? pgArrayToJs(dbUser[col]) : String(dbUser[col] ?? '');
      }
   }

   if (filled) {
      for (const col of COLS) {
         if (col === 'pid') continue;
         if (ARRAY_COLS.has(col)) {
            formdata[col] = urlP[col] == null ? [] : toArray(urlP[col]);
         } else {
            formdata[col] = String(urlP[col] ?? '');
         }
      }
   }

   const tagRows  = await query('SELECT tag_id, label, category FROM is_tags ORDER BY category, sortkey, label');
   const tagOpts  = tagRows.map(r => [r.tag_id, `${r.category}: ${r.label}`]);
   const privRows = await query('SELECT name, descr FROM is_privileges ORDER BY descr');
   const privOpts = privRows.map(r => [r.name, r.descr]);

   // Validate
   const miss = {};
   let somethingmissing = false;
   let messagepending   = '';

   if (filled) {
      for (const f of MANDATORY) {
         if (!String(formdata[f] ?? '').trim()) { miss[f] = true; somethingmissing = true; }
      }
      if (!somethingmissing) {
         const dupes = await query(
            'SELECT pid, login, nickname FROM is_users WHERE (login = $1 OR nickname = $2) AND pid != $3',
            [formdata.login, formdata.nickname, id]
         );
         let dupMsg = '';
         for (const r of dupes) {
            if (r.login    === formdata.login)    { dupMsg += '<p>Der Login-Name ist schon vergeben</p>';  miss.login    = true; }
            if (r.nickname === formdata.nickname) { dupMsg += '<p>Der Spitzname ist schon vergeben</p>';   miss.nickname = true; }
         }
         if (dupMsg) { messagepending = `<div class="error">${dupMsg}</div>\n`; somethingmissing = true; }
      }
   }

   // Save
   if (filled && !somethingmissing) {
      const saveCols = COLS.filter(c => c !== 'pid');
      const pwHash   = formdata.initpw ? await hashPassword(formdata.initpw) : null;
      try {
         if (isNew) {
            const vals = [id, ...saveCols.map(c => toDbVal(c, formdata[c]))];
            if (pwHash) {
               await query(
                  `INSERT INTO is_users (pid, ${saveCols.join(',')}, pw) VALUES ($1, ${saveCols.map((_, i) => `$${i + 2}`).join(',')}, $${saveCols.length + 2})`,
                  [...vals, pwHash]
               );
            } else {
               await query(
                  `INSERT INTO is_users (pid, ${saveCols.join(',')}) VALUES ($1, ${saveCols.map((_, i) => `$${i + 2}`).join(',')})`,
                  vals
               );
            }
         } else {
            const colVals = saveCols.map(c => toDbVal(c, formdata[c]));
            if (pwHash) {
               await query(
                  `UPDATE is_users SET ${saveCols.map((c, i) => `${c}=$${i + 1}`).join(',')}, pw=$${saveCols.length + 1} WHERE pid=$${saveCols.length + 2}`,
                  [...colVals, pwHash, id]
               );
            } else {
               await query(
                  `UPDATE is_users SET ${saveCols.map((c, i) => `${c}=$${i + 1}`).join(',')} WHERE pid=$${saveCols.length + 1}`,
                  [...colVals, id]
               );
            }
         }
      } catch (e) {
         return `<div class="error">${esc(e.message)}</div>\n`;
      }
      ctx.redirect = '/coop/works/de/wikipage/portal.admin.users/_wiki.html';
      return '';
   }

   // Render form
   let out = '';
   if (messagepending) out += messagepending;
   out += `<h3>${t('user_title', lang, 'Benutzerdaten:')}</h3>\n`;
   if (filled && somethingmissing) {
      out += `<div class="form_label_undef">${t('form_pleasecomplete', lang, 'Bitte vervollständige oder korrigiere die Angaben.')}</div>\n`;
   }

   out += `<form action="_wiki.html?id=${esc(String(id))}&amp;action=update" method="post" accept-charset="UTF-8">\n`
        + `<div style="margin-left:10px">\n`
        + `<table border="0" cellspacing="0" cellpadding="0">\n`
        + `<tr><td colspan="2">* = ${t('form_mustfill', lang, 'Pflichtfelder')}</td></tr>\n`;

   const help = makeHelpGetter('user', lang);

   out += makeRow({ datasym: 'pid',          label: 'ID',                 mandatory: false, editable: false, type: 'text',          value: formdata.pid, helptext: help('pid') });
   out += makeRow({ datasym: 'nickname',      label: 'Spitzname',         mandatory: true,  editable: true,  type: 'text',          value: formdata.nickname,      missing: miss.nickname, helptext: help('nickname') });
   out += makeRow({ datasym: 'login',         label: 'LoginName',         mandatory: true,  editable: true,  type: 'text',          value: formdata.login,         missing: miss.login, helptext: help('login') });
   out += makeRow({ datasym: 'entrydate',     label: 'Eintrittsdatum',    mandatory: false, editable: true,  type: 'date',          value: formdata.entrydate, helptext: help('entrydate') });
   out += makeRow({ datasym: 'exitdate',      label: 'Austrittsdatum',    mandatory: false, editable: true,  type: 'date',          value: formdata.exitdate, helptext: help('exitdate') });
   out += makeRow({ datasym: 'status',        label: 'Status',            mandatory: true,  editable: true,  type: 'select_single', value: formdata.status,        missing: miss.status,     options: USER_STATUS_OPTIONS, helptext: help('status') });
   out += makeRow({ datasym: 'salutation',    label: 'Anrede',            mandatory: true,  editable: true,  type: 'text',          value: formdata.salutation,    missing: miss.salutation, helptext: help('salutation') });
   out += makeRow({ datasym: 'note',          label: 'Notiz',             mandatory: false, editable: true,  type: 'textarea',      value: formdata.note, helptext: help('note') });
   out += makeRow({ datasym: 'is_guest',      label: 'Ist Gast',          mandatory: false, editable: true,  type: 'checkbox',      value: formdata.is_guest, helptext: help('is_guest') });
   out += makeRow({ datasym: 'privileges',    label: 'Privilegien',       mandatory: false, editable: true,  type: 'select',        value: formdata.privileges,    options: privOpts, helptext: help('privileges') });
   out += makeRow({ datasym: 'initpw',        label: 'Initiales Passwort',mandatory: false, editable: true,  type: 'text',          value: formdata.initpw, helptext: help('initpw') });
   out += makeRow({ datasym: 'tags',          label: 'Tags',              mandatory: false, editable: true,  type: 'select',        value: formdata.tags,          options: tagOpts, helptext: help('tags') });

   out += `<tr><td colspan="2"></td></tr>\n`
        + `<tr><td></td><td><div class="form_in">\n`
        + `<input type="reset" class="btn" value="${esc(t('but_reset', lang, 'Zurücksetzen'))}">\n`
        + `<input type="submit" class="btn btn-primary" value="${esc(t('but_submit', lang, 'Abschicken'))}">\n`
        + `<button type="button" id="remove_user" class="btn btn-danger">${t('user_but_delete', lang, 'BenutzerIn löschen')}</button>\n`
        + `<button type="button" id="remove_from_groups" class="btn">${t('user_but_remove_groups', lang, 'BenutzerIn aus Gruppen löschen')}</button>\n`
        + `</div></td></tr>\n</table>\n</div>\n</form>\n`;

   const displayname = esc(dbPerson?.displayname ?? `User ${id}`);

   out += `<div id="ack_dialog1" style="display:none" title="VORSICHT!">\n`
        + `<p>${t('confirm_delete_person', lang, 'Soll die Person wirklich gelöscht werden?')} <strong>"${displayname}"</strong></p>\n`
        + `<p>${t('confirm_irreversible', lang, 'Diese Aktion ist unumkehrbar')}</p>\n`
        + `<form id="delete_user_form" action="_wiki.html" method="post" accept-charset="UTF-8">\n`
        + `<input name="id" type="hidden" value="${esc(String(id))}">\n`
        + `<input name="action" type="hidden" value="remove">\n`
        + `</form>\n</div>\n`;

   out += `<div id="ack_dialog2" style="display:none" title="VORSICHT!">\n`
        + `<p><strong>"${displayname}"</strong> ${t('useredit_confirm_remove_from_groups', lang, 'aus allen Gruppen entfernen?')}</p>\n`
        + `<form id="remove_groups_form" action="_wiki.html" method="post" accept-charset="UTF-8">\n`
        + `<input name="id" type="hidden" value="${esc(String(id))}">\n`
        + `<input name="action" type="hidden" value="remove_from_groups">\n`
        + `</form>\n</div>\n`;

   out += `<script>
$(function(){
   var dlg1 = $('#ack_dialog1').dialog({
      autoOpen: false, resizable: false, modal: true,
      buttons: {
         '${t('person_confirm_delete_yes', lang, 'Wirklich löschen')}':    function(){ document.getElementById('delete_user_form').submit(); },
         '${t('but_cancel',               lang, 'Abbrechen')}':            function(){ $(this).dialog('close'); }
      }
   });
   var dlg2 = $('#ack_dialog2').dialog({
      autoOpen: false, resizable: false, modal: true,
      buttons: {
         '${t('user_confirm_remove_grps_yes', lang, 'Wirklich entfernen')}': function(){ document.getElementById('remove_groups_form').submit(); },
         '${t('but_cancel',                  lang, 'Abbrechen')}':           function(){ $(this).dialog('close'); }
      }
   });
   $('#remove_user').on('click',         function(){ dlg1.dialog('open'); });
   $('#remove_from_groups').on('click',  function(){ dlg2.dialog('open'); });
});
</script>\n`;

   if (dbPerson) {
      const PERSON_COLS = ['pid', 'name', 'firstname', 'middlename', 'title', 'displayname', 'email1'];
      out += `<h5>${t('user_data_personal', lang, 'Persönliche Daten (nur zur Ansicht):')}</h5>\n`
           + `<div style="margin-left:100px"><table class="table_fine">\n`;
      for (const k of PERSON_COLS) {
         out += `<tr><td>${esc(k)}</td><td>${esc(String(dbPerson[k] ?? ''))}</td></tr>\n`;
      }
      out += `</table></div>\n`;
   }

   return out;
}
