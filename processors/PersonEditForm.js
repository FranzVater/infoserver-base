/**
 * @desc  Create/edit form for a person record with address, contact, and optional user-account creation.
 * @args  [-backto <url>  Return URL after save.]
 * @example  #[PersonEditForm -backto _wiki.html]#
 */
import { parseArgs }                      from '../lib/parseArgs.js';
import { query, queryOne }               from '../lib/db.js';
import { esc, makeRow, toArray, SEX_OPTIONS, makeHelpGetter } from '../lib/formHelper.js';
import { randomUUID, randomBytes }       from 'node:crypto';
import { hashPassword }                  from '../lib/session.js';
import { t }                            from '../lib/texts.js';

// ── Column definitions ────────────────────────────────────────────────────────

const PERSON_COLS = [
   'pid', 'name', 'firstname', 'middlename', 'title', 'displayname',
   'postbox', 'birthdate',
   'phone1', 'mobile1', 'fax1', 'email1',
   'phone2', 'mobile2', 'email2',
   'www', 'note',
   'street', 'zipcode', 'city', 'country',
   'sex', 'creditorid', 'debitorid', 'iban', 'ibans', 'tags',
];

// These are loaded/displayed but not written via the main UPDATE (uuid is DB-generated)
const PERSON_READONLY = new Set(['pid', 'uuid']);

const PERSON_DATE_COLS    = new Set(['birthdate']);
const PERSON_INT_COLS     = new Set(['creditorid', 'debitorid']);
const PERSON_TEXTAREA_COLS = new Set(['note', 'ibans']);

const USER_COLS = [
   'nickname', 'login', 'status', 'entrydate', 'exitdate',
   'salutation', 'note',
   'privileges', 'tags',
];
const USER_DATE_COLS = new Set(['entrydate', 'exitdate']);
const USER_ARRAY_COLS = new Set(['privileges', 'tags']);

const OU_SLOTS = 3;

// ── Value helpers ─────────────────────────────────────────────────────────────

function pgArrayToJs(val) {
   if (Array.isArray(val)) return val;
   if (!val) return [];
   const s = String(val).trim().replace(/^\{/, '').replace(/\}$/, '');
   return s ? s.split(',').map(x => x.trim().replace(/^"|"$/g, '')).filter(Boolean) : [];
}

function toPersonDbVal(col, val) {
   if (col === 'tags')               return Array.isArray(val) ? val : toArray(val);
   if (PERSON_INT_COLS.has(col))     return String(val ?? '').trim() ? parseInt(val, 10) : null;
   if (PERSON_DATE_COLS.has(col))    return String(val ?? '').trim() || null;
   return String(val ?? '');
}

function toUserDbVal(col, val) {
   if (USER_ARRAY_COLS.has(col))  return Array.isArray(val) ? val : toArray(val);
   if (USER_DATE_COLS.has(col))   return String(val ?? '').trim() || null;
   if (col === 'status')          return parseInt(val ?? '1', 10);
   return String(val ?? '');
}

// ── OU section ────────────────────────────────────────────────────────────────

function renderOuRows(slots, ouOptions, lang) {
   let out = `<tr><td colspan="2"><strong>${t('personedit_ou_title', lang)}</strong></td></tr>\n`;
   for (let i = 0; i < OU_SLOTS; i++) {
      const ouId = slots[i]?.ou_id   ?? '';
      const func = slots[i]?.function ?? '';
      const sel  = `<select name="ou_id_${i}" class="chosen-select" style="width:260px">\n`
         + `<option value="">${t('personedit_ou_none', lang)}</option>\n`
         + ouOptions.map(([id, label]) => {
              const s = String(ouId) === String(id) ? ' selected' : '';
              return `<option value="${esc(id)}"${s}>${esc(label)}</option>`;
           }).join('\n')
         + `\n</select>`;
      const fn   = `<input type="text" name="ou_func_${i}" value="${esc(func)}" size="30" placeholder="Funktion">`;
      out += `<tr>\n  <td class="form_label">Organisation ${i + 1}</td>\n  <td class="form_in">${sel}&nbsp;&nbsp;${fn}</td>\n</tr>\n`;
   }
   return out;
}

// ── User account section ──────────────────────────────────────────────────────

function renderUserSection(u, editUser, miss, tagOptions, privOptions, lang) {
   const checked = editUser ? ' checked' : '';
   // Gleicher Präfix wie UserEditForm.js: dieselbe is_users-Spalte, derselbe
   // Hilfetext, egal ob im eigenen Formular oder hier eingebettet bearbeitet.
   const help = makeHelpGetter('user', lang);

   function field(name, label, type, value, opts = {}) {
      const err  = miss[name] ? ' class="field-error"' : '';
      const star = opts.required ? (miss[name] ? ` <span class="form_label_undef">*</span>` : ' *') : '';
      const help = opts.helptext
         ? `<span class="helpbutton" id="help_${esc(name)}" data-helptext="${esc(opts.helptext)}">&#10067;</span>`
         : '';
      let input;
      if (type === 'select') {
         const options = opts.options ?? [];
         const isMulti = opts.multiple;
         const vals    = Array.isArray(value) ? value : [value];
         input = `<select name="${name}"${isMulti ? ' multiple class="chosen-select" style="width:400px"' : ''}${err}>\n`
              + options.map(([v, l]) => {
                   const sel = vals.includes(String(v)) ? ' selected' : '';
                   return `<option value="${esc(v)}"${sel}>${esc(l)}</option>`;
                }).join('\n')
              + `\n</select>`;
      } else if (type === 'textarea') {
         input = `<textarea name="${name}" cols="40" rows="3"${err}>${esc(String(value ?? ''))}</textarea>`;
      } else {
         input = `<input type="${type}" name="${name}" value="${esc(String(value ?? ''))}"${type === 'text' ? ' size="30"' : ''}${err}>`;
      }
      return `<tr>\n  <td class="form_label">${label}${star}${help}</td>\n  <td class="form_in">${input}</td>\n</tr>\n`;
   }

   let out = `<tr><td colspan="2"><hr><strong>${t('personedit_account', lang)}</strong></td></tr>\n`;
   out += `<tr>\n  <td class="form_label">${t('personedit_account', lang)}</td>\n`
        + `  <td class="form_in"><label>`
        + `<input type="checkbox" name="edit_user" value="1"${checked} id="cb_edit_user"> ${t('personedit_create_edit', lang)}`
        + `</label></td>\n</tr>\n`;

   out += `<tbody id="user_fields">\n`;
   out += field('user_nickname',  'Nickname',      'text',   u.nickname,     { required: true, helptext: help('nickname') });
   out += field('user_login',     t('personedit_login', lang),         'text',   u.login,        { required: true, helptext: help('login') });
   out += field('user_status',    'Status',        'select', String(u.status ?? '1'), {
      options: [['1', t('personedit_active', lang)], ['0', t('personedit_inactive', lang)]], helptext: help('status'),
   });
   out += field('user_salutation', t('useredit_field_salutation', lang),       'text',   u.salutation    ?? '', { helptext: help('salutation') });
   out += field('user_entrydate', t('useredit_field_entrydate', lang),'date',   u.entrydate     ?? '', { helptext: help('entrydate') });
   out += field('user_exitdate',  t('useredit_field_exitdate', lang),'date',   u.exitdate      ?? '', { helptext: help('exitdate') });
   out += field('user_note',      t('personedit_note', lang),     'text',   u.note          ?? '', { helptext: help('note') });
   out += field('user_privileges', t('personedit_privileges', lang),'select', pgArrayToJs(u.privileges), {
      options: privOptions, multiple: true, helptext: help('privileges'),
   });
   out += field('user_tags',      t('todo_field_tags', lang),          'select', pgArrayToJs(u.tags), {
      options: tagOptions, multiple: true, helptext: help('tags'),
   });
   out += `<tr>\n  <td class="form_label">${t('useredit_field_is_guest', lang)}${help('is_guest') ? ` <span class="helpbutton" id="help_user_is_guest" data-helptext="${esc(help('is_guest'))}">&#10067;</span>` : ''}</td>\n`
        + `  <td class="form_in"><input type="checkbox" name="user_is_guest" value="1"${u.is_guest ? ' checked' : ''}></td>\n</tr>\n`;

   // initpw: show read-only if present
   if (u.initpw) {
      out += `<tr>\n  <td class="form_label">${t('personedit_initpw', lang)}</td>\n`
           + `  <td class="form_in"><code>${esc(u.initpw)}</code></td>\n</tr>\n`;
   }

   out += `</tbody>\n`;

   out += `<script>
$(function(){
  function toggleUserFields(){
    var show = $('#cb_edit_user').is(':checked');
    $('#user_fields').toggle(show);
    if (!show) { $('#cb_edit_groups').prop('checked', false).trigger('change'); }
    $('#cb_edit_groups').prop('disabled', !show);
    if (show) { $('#user_fields .chosen-select').chosen({ width: '400px' }); }
  }
  toggleUserFields();
  $('#cb_edit_user').on('change', toggleUserFields);
});
</script>\n`;

   return out;
}

// ── Group membership section ──────────────────────────────────────────────────

function renderGroupSection(ugOptions, selectedUgids, editGroups, hasUser, lang) {
   const disabled = hasUser ? '' : ' disabled';
   const checked  = (editGroups && hasUser) ? ' checked' : '';

   const groupOptions = ugOptions.map(([id, label]) => {
      const sel = selectedUgids.has(String(id)) ? ' selected' : '';
      return `<option value="${esc(id)}"${sel}>${esc(label)}</option>`;
   }).join('\n');

   let out = `<tr><td colspan="2"><hr><strong>${t('personedit_group_rights', lang)}</strong></td></tr>\n`;
   out += `<tr>\n  <td class="form_label">${t('personedit_edit_groups', lang)}</td>\n`
        + `  <td class="form_in"><label>`
        + `<input type="checkbox" name="edit_groups" value="1"${checked}${disabled} id="cb_edit_groups"> ${t('ui_edit_link', lang)}`
        + `</label>`;
   if (!hasUser) out += ` <span class="muted">(${t('personedit_needs_account', lang)})</span>`;
   out += `</td>\n</tr>\n`;

   out += `<tbody id="group_fields">\n`;
   out += `<tr>\n  <td class="form_label">${t('personedit_groups', lang)}</td>\n`
        + `  <td class="form_in">`
        + `<select name="user_groups" multiple class="chosen-select" style="width:400px">\n`
        + groupOptions
        + `\n</select></td>\n</tr>\n`;
   out += `</tbody>\n`;

   out += `<script>
$(function(){
  function toggleGroupFields(){
    var show = $('#cb_edit_groups').is(':checked') && !$('#cb_edit_groups').prop('disabled');
    $('#group_fields').toggle(show);
    if (show) { $('#group_fields .chosen-select').chosen({ width: '400px' }); }
  }
  toggleGroupFields();
  $('#cb_edit_groups').on('change', toggleGroupFields);
});
</script>\n`;

   return out;
}

// ── Main processor ────────────────────────────────────────────────────────────

export default async function PersonEditForm(ctx, argsStr) {
   // Zweite Sicherung neben is_processors.needpriv: ändert Benutzer, Gruppen bzw. Seiten
   if (!ctx.session?.privileges?.includes('group_admin')) return '';
   const urlP = ctx.params ?? {};
   const opts = { tagcategories: '', ...parseArgs(argsStr, urlP) };

   const id     = parseInt(urlP.id ?? '-1', 10);
   const action = String(urlP.action ?? '');
   const lang   = ctx.lang ?? 'de';

   const sessionPrivs  = ctx.session?.privileges ?? [];
   const mayEditUsers  = sessionPrivs.includes('users_create') || sessionPrivs.includes('users_edit');
   const mayRemove     = sessionPrivs.includes('may_remove_persons');

   if (action === 'remove' && id > 0) {
      if (!mayRemove) return `<div class="error">${esc(t('no_permission', lang))}</div>\n`;
      try {
         // Zugehörigen Benutzer-Account mitlöschen (is_users hat keinen FK auf
         // is_persons) - sonst bleibt der Login dauerhaft über idx_17009_login
         // reserviert und blockiert künftige Neuanlagen mit demselben Login.
         await query('DELETE FROM is_users WHERE pid = $1', [id]);
         await query('DELETE FROM is_ugmembers WHERE userid = $1', [id]);
         await query('DELETE FROM is_persons WHERE pid = $1', [id]);
      } catch (e) {
         return `<div class="error">${esc(e.message)}</div>\n`;
      }
      ctx.redirect = `/coop/works/${ctx.lang ?? 'de'}/wikipage/portal.admin.persons/_wiki.html`;
      return '';
   }

   // ── Reference data ────────────────────────────────────────────────────────
   const catFilter  = opts.tagcategories ? opts.tagcategories.split(',').map(s => s.trim()).filter(s => s) : [];
   const tagRows    = catFilter.length
      ? await query(
           `SELECT t.tag_id, t.label, t.category, c.label AS cat_label
            FROM is_tags t LEFT JOIN is_tag_categories c ON t.category = c.category_id
            WHERE t.category = ANY($1) ORDER BY t.category, t.sortkey, t.label`,
           [catFilter])
      : await query(
           `SELECT t.tag_id, t.label, t.category, c.label AS cat_label
            FROM is_tags t LEFT JOIN is_tag_categories c ON t.category = c.category_id
            ORDER BY t.category, t.sortkey, t.label`);
   const tagOptions = [];
   { let lastCat = null;
     for (const r of tagRows) {
        if (r.category !== lastCat) { tagOptions.push([null, r.cat_label || r.category]); lastCat = r.category; }
        tagOptions.push([String(r.tag_id), r.label]);
     }
   }

   const ouRows    = await query('SELECT ouid, name FROM is_ou ORDER BY name');
   const ouOptions = ouRows.map(r => [r.ouid, r.name]);

   const ugRows    = await query('SELECT ugid, name FROM is_usergroups ORDER BY name');
   const ugOptions = ugRows.map(r => [String(r.ugid), r.name]);

   const privRows    = await query('SELECT name, descr FROM is_privileges ORDER BY descr');
   const privOptions = privRows.map(r => [r.name, r.descr || r.name]);

   // ── Existing data ─────────────────────────────────────────────────────────
   let dbdata = null;
   if (id > 0) {
      dbdata = await queryOne(
         `SELECT ${PERSON_COLS.join(',')}, uuid FROM is_persons WHERE pid = $1`, [id]
      );
   }

   let dbUser = null;
   if (id > 0) {
      dbUser = await queryOne(
         `SELECT pid, nickname, login, status, entrydate, exitdate,
                 salutation, note,
                 privileges, initpw, tags, is_guest
          FROM is_users WHERE pid = $1`, [id]
      );
   }

   let dbUgids = new Set();
   if (id > 0) {
      const rows = await query('SELECT ugid FROM is_ugmembers WHERE userid = $1', [id]);
      dbUgids = new Set(rows.map(r => String(r.ugid)));
   }

   const isNew  = dbdata == null;
   const filled = action === 'update';

   // ── Person formdata ───────────────────────────────────────────────────────
   const formdata = {};
   if (isNew) {
      for (const col of PERSON_COLS) formdata[col] = (col === 'tags') ? [] : '';
      formdata.uuid = '';
   } else {
      for (const col of PERSON_COLS) {
         formdata[col] = (col === 'tags') ? pgArrayToJs(dbdata[col]) : String(dbdata[col] ?? '');
      }
      formdata.uuid = String(dbdata.uuid ?? '');
   }

   let ouSlots = Array.from({ length: OU_SLOTS }, () => ({ ou_id: '', function: '' }));
   if (!isNew && id > 0) {
      const existing = await query(
         'SELECT ou_id, function FROM is_person_ou WHERE person_id = $1 ORDER BY sort_order, id LIMIT $2',
         [id, OU_SLOTS]
      );
      existing.forEach((row, i) => { ouSlots[i] = { ou_id: String(row.ou_id), function: row.function ?? '' }; });
   }

   // ── User formdata ─────────────────────────────────────────────────────────
   let editUser   = dbUser != null;
   let editGroups = dbUgids.size > 0;

   const emptyUser = { nickname: '', login: '', status: '1', entrydate: '', exitdate: '',
                       salutation: '', note: '',
                       privileges: [], initpw: '', tags: [], is_guest: false };
   let userFD = dbUser ? {
      nickname:      dbUser.nickname      ?? '',
      login:         dbUser.login         ?? '',
      status:        String(dbUser.status ?? '1'),
      entrydate:     String(dbUser.entrydate  ?? ''),
      exitdate:      String(dbUser.exitdate   ?? ''),
      salutation:    dbUser.salutation    ?? '',
      note:          dbUser.note          ?? '',
      privileges:    pgArrayToJs(dbUser.privileges),
      initpw:        dbUser.initpw        ?? '',
      tags:          pgArrayToJs(dbUser.tags),
      is_guest:      !!dbUser.is_guest,
   } : { ...emptyUser };

   let selectedUgids = new Set(dbUgids);

   if (filled) {
      for (const col of PERSON_COLS) {
         if (col === 'pid') continue;
         formdata[col] = (col === 'tags') ? toArray(urlP[col]) : String(urlP[col] ?? '');
      }
      if (urlP.tags == null) formdata.tags = [];

      for (let i = 0; i < OU_SLOTS; i++) {
         ouSlots[i] = {
            ou_id:    String(urlP[`ou_id_${i}`]   ?? '').trim(),
            function: String(urlP[`ou_func_${i}`] ?? '').trim(),
         };
      }

      editUser   = String(urlP.edit_user   ?? '0') === '1';
      editGroups = String(urlP.edit_groups ?? '0') === '1';

      userFD = {
         ...emptyUser,
         nickname:      String(urlP.user_nickname      ?? '').trim(),
         login:         String(urlP.user_login         ?? '').trim(),
         status:        String(urlP.user_status        ?? '1'),
         entrydate:     String(urlP.user_entrydate     ?? '').trim(),
         exitdate:      String(urlP.user_exitdate      ?? '').trim(),
         salutation:    String(urlP.user_salutation    ?? '').trim(),
         note:          String(urlP.user_note          ?? '').trim(),
         privileges:    toArray(urlP.user_privileges),
         initpw:        dbUser?.initpw ?? '',
         tags:          toArray(urlP.user_tags),
         is_guest:      urlP.user_is_guest != null,
      };

      const rawGroups = urlP.user_groups;
      selectedUgids = new Set(
         (Array.isArray(rawGroups) ? rawGroups : rawGroups ? [rawGroups] : []).map(String)
      );
   }

   // ── Validation ────────────────────────────────────────────────────────────
   const miss = {};
   let somethingmissing = false;
   if (filled) {
      for (const f of ['firstname', 'displayname']) {
         if (!String(formdata[f] ?? '').trim()) { miss[f] = true; somethingmissing = true; }
      }
      if (mayEditUsers && editUser) {
         if (!userFD.nickname) { miss.user_nickname = true; somethingmissing = true; }
         if (!userFD.login)    { miss.user_login    = true; somethingmissing = true; }
      }
   }

   // ── Save ──────────────────────────────────────────────────────────────────
   if (filled && !somethingmissing) {
      try {
         let savedPid = id;

         // Person
         const saveCols = PERSON_COLS.filter(c => !PERSON_READONLY.has(c));
         if (isNew) {
            // Echte Sequenz statt MAX(pid)+1: eine einzelne Zeile mit
            // ungewöhnlich hoher pid (z.B. Testdaten) würde bei MAX(pid)+1
            // dauerhaft alle künftigen IDs mit nach oben ziehen, selbst nach
            // dem Löschen dieser Zeile.
            const seqRow = await queryOne(`SELECT nextval('is_persons_pid_seq') AS n`);
            const newPid = parseInt(seqRow.n, 10);
            await query(
               `INSERT INTO is_persons (pid, uuid, ${saveCols.join(',')})
                VALUES ($1, $2, ${saveCols.map((_, i) => `$${i + 3}`).join(',')})`,
               [newPid, randomUUID(), ...saveCols.map(c => toPersonDbVal(c, formdata[c]))]
            );
            savedPid = newPid;
         } else {
            await query(
               `UPDATE is_persons SET ${saveCols.map((c, i) => `${c}=$${i + 1}`).join(',')} WHERE pid=$${saveCols.length + 1}`,
               [...saveCols.map(c => toPersonDbVal(c, formdata[c])), id]
            );
         }

         // OU slots
         await query('DELETE FROM is_person_ou WHERE person_id = $1', [savedPid]);
         for (let i = 0; i < OU_SLOTS; i++) {
            const s = ouSlots[i];
            if (s.ou_id) {
               await query(
                  'INSERT INTO is_person_ou (person_id, ou_id, function, sort_order) VALUES ($1, $2, $3, $4)',
                  [savedPid, parseInt(s.ou_id, 10), s.function || null, i]
               );
            }
         }

         // User account (optional, only for privileged users)
         if (mayEditUsers && editUser) {
            const existingUser = await queryOne('SELECT pid FROM is_users WHERE pid = $1', [savedPid]);
            const uVals = {
               nickname:      userFD.nickname,
               login:         userFD.login,
               status:        parseInt(userFD.status ?? '1', 10),
               entrydate:     userFD.entrydate     || null,
               exitdate:      userFD.exitdate      || null,
               salutation:    userFD.salutation    || null,
               note:          userFD.note          || null,
               privileges:    userFD.privileges,
               tags:          userFD.tags,
               is_guest:      userFD.is_guest,
            };

            let newInitpw = null;
            if (!existingUser) {
               newInitpw = randomBytes(5).toString('hex');
               const initpwHash = await hashPassword(newInitpw);
               await query(
                  `INSERT INTO is_users
                     (pid, nickname, login, status, entrydate, exitdate,
                      salutation, note,
                      privileges, tags, is_guest, initpw, temppw)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
                  [savedPid, uVals.nickname, uVals.login, uVals.status,
                   uVals.entrydate, uVals.exitdate,
                   uVals.salutation, uVals.note,
                   uVals.privileges, uVals.tags, uVals.is_guest, newInitpw, initpwHash]
               );
            } else {
               await query(
                  `UPDATE is_users SET
                     nickname=$1, login=$2, status=$3, entrydate=$4, exitdate=$5,
                     salutation=$6, note=$7,
                     privileges=$8, tags=$9, is_guest=$10
                   WHERE pid=$11`,
                  [uVals.nickname, uVals.login, uVals.status,
                   uVals.entrydate, uVals.exitdate,
                   uVals.salutation, uVals.note,
                   uVals.privileges, uVals.tags, uVals.is_guest, savedPid]
               );
            }

            // Group memberships (optional)
            if (editGroups) {
               await query('DELETE FROM is_ugmembers WHERE userid = $1', [savedPid]);
               for (const ugidStr of selectedUgids) {
                  const ugid = parseInt(ugidStr, 10);
                  if (ugid > 0) {
                     await query(
                        `INSERT INTO is_ugmembers (ugid, userid) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
                        [ugid, savedPid]
                     );
                  }
               }
            }

            if (newInitpw) {
               return `<div class="info"><strong>${t('personedit_account_created', lang)}</strong> ${t('useredit_field_initpw', lang)}: <code>${esc(newInitpw)}</code></div>\n`
                    + `<p><a href="/coop/works/${ctx.lang ?? 'de'}/wikipage/portal.admin.persons/_wiki.html">← ${t('personedit_back_to_list', lang)}</a></p>\n`;
            }
         }

      } catch (e) {
         return `<div class="error">${esc(e.message)}</div>\n`;
      }

      ctx.redirect = `/coop/works/${ctx.lang ?? 'de'}/wikipage/portal.admin.persons/_wiki.html`;
      return '';
   }

   // ── Render form ───────────────────────────────────────────────────────────
   let out = `<h3>${t('person_title', lang)}</h3>\n`;
   if (filled && somethingmissing) {
      out += `<div class="form_label_undef">${t('form_pleasecomplete', lang)}</div>\n`;
   }

   out += `<form action="_wiki.html?id=${esc(String(id))}&amp;action=update" method="post" accept-charset="UTF-8">\n`
        + `<div style="margin-left:10px">\n`
        + `<table border="0" cellspacing="0" cellpadding="0">\n`
        + `<tr><td colspan="2">* = ${t('form_mustfill', lang)}</td></tr>\n`;

   // Person fields
   const help = makeHelpGetter('person', lang);
   out += makeRow({ datasym: 'pid',        label: 'ID',             mandatory: false, editable: false, type: 'text',          value: formdata.pid, helptext: help('pid') });
   out += makeRow({ datasym: 'uuid',       label: 'UUID',           mandatory: false, editable: false, type: 'text',          value: formdata.uuid, helptext: help('uuid') });
   out += makeRow({ datasym: 'name',        label: t('personedit_f_name', lang),       mandatory: false, editable: true,  type: 'text',          value: formdata.name, helptext: help('name') });
   out += makeRow({ datasym: 'firstname',   label: t('personedit_f_firstname', lang),        mandatory: true,  editable: true,  type: 'text',          value: formdata.firstname,   missing: miss.firstname, helptext: help('firstname') });
   out += makeRow({ datasym: 'middlename',  label: t('personedit_f_middlename', lang),     mandatory: false, editable: true,  type: 'text',          value: formdata.middlename, helptext: help('middlename') });
   out += makeRow({ datasym: 'title',       label: t('ui_col_title', lang),          mandatory: false, editable: true,  type: 'text',          value: formdata.title, helptext: help('title') });
   out += makeRow({ datasym: 'displayname', label: t('personedit_f_displayname', lang),   mandatory: true,  editable: true,  type: 'text',          value: formdata.displayname, missing: miss.displayname, helptext: help('displayname') });
   out += makeRow({ datasym: 'sex',         label: t('personedit_f_sex', lang),     mandatory: false, editable: true,  type: 'select_single', value: formdata.sex, options: SEX_OPTIONS, helptext: help('sex') });
   out += makeRow({ datasym: 'birthdate',   label: t('personedit_f_birthdate', lang),   mandatory: false, editable: true,  type: 'date',          value: formdata.birthdate, helptext: help('birthdate') });
   out += makeRow({ datasym: 'postbox',     label: t('personedit_f_postbox', lang),       mandatory: false, editable: true,  type: 'text',          value: formdata.postbox, helptext: help('postbox') });
   out += makeRow({ datasym: 'phone1',      label: t('personedit_f_phone1', lang),      mandatory: false, editable: true,  type: 'text',          value: formdata.phone1, helptext: help('phone1') });
   out += makeRow({ datasym: 'mobile1',     label: t('personedit_f_mobile1', lang), mandatory: false, editable: true,  type: 'text',          value: formdata.mobile1, helptext: help('mobile1') });
   out += makeRow({ datasym: 'fax1',        label: t('personedit_f_fax1', lang),          mandatory: false, editable: true,  type: 'text',          value: formdata.fax1, helptext: help('fax1') });
   out += makeRow({ datasym: 'email1',      label: t('personedit_f_email1', lang),        mandatory: false, editable: true,  type: 'text',          value: formdata.email1, helptext: help('email1') });
   out += makeRow({ datasym: 'phone2',      label: t('personedit_f_phone2', lang),      mandatory: false, editable: true,  type: 'text',          value: formdata.phone2, helptext: help('phone2') });
   out += makeRow({ datasym: 'mobile2',     label: t('personedit_f_mobile2', lang), mandatory: false, editable: true,  type: 'text',          value: formdata.mobile2, helptext: help('mobile2') });
   out += makeRow({ datasym: 'email2',      label: t('personedit_f_email2', lang),        mandatory: false, editable: true,  type: 'text',          value: formdata.email2, helptext: help('email2') });
   out += makeRow({ datasym: 'www',         label: 'WWW',            mandatory: false, editable: true,  type: 'text',          value: formdata.www, helptext: help('www') });
   out += makeRow({ datasym: 'street',      label: t('personedit_f_street', lang),         mandatory: false, editable: true,  type: 'text',          value: formdata.street, helptext: help('street') });
   out += makeRow({ datasym: 'zipcode',     label: t('personedit_f_zipcode', lang),   mandatory: false, editable: true,  type: 'text',          value: formdata.zipcode, helptext: help('zipcode') });
   out += makeRow({ datasym: 'city',        label: t('personedit_f_city', lang),            mandatory: false, editable: true,  type: 'text',          value: formdata.city, helptext: help('city') });
   out += makeRow({ datasym: 'country',     label: t('personedit_f_country', lang),           mandatory: false, editable: true,  type: 'text',          value: formdata.country, helptext: help('country') });
   out += makeRow({ datasym: 'note',        label: t('personedit_f_note', lang),      mandatory: false, editable: true,  type: 'textarea',      value: formdata.note, helptext: help('note') });
   out += makeRow({ datasym: 'creditorid',  label: t('personedit_f_creditorid', lang),   mandatory: false, editable: true,  type: 'text',          value: formdata.creditorid, helptext: help('creditorid') });
   out += makeRow({ datasym: 'debitorid',   label: t('personedit_f_debitorid', lang),    mandatory: false, editable: true,  type: 'text',          value: formdata.debitorid, helptext: help('debitorid') });
   out += makeRow({ datasym: 'iban',        label: 'IBAN',           mandatory: false, editable: true,  type: 'text',          value: formdata.iban, helptext: help('iban') });
   out += makeRow({ datasym: 'ibans',       label: 'IBANs',          mandatory: false, editable: true,  type: 'textarea',      value: formdata.ibans, helptext: help('ibans') });
   out += makeRow({ datasym: 'tags',        label: t('todo_field_tags', lang),           mandatory: false, editable: true,  type: 'select',        value: formdata.tags, options: tagOptions, helptext: help('tags') });

   out += renderOuRows(ouSlots, ouOptions, lang);
   if (mayEditUsers) {
      out += renderUserSection(userFD, editUser, miss, tagOptions, privOptions, lang);
      const hasUserAccount = editUser || dbUser != null;
      out += renderGroupSection(ugOptions, selectedUgids, editGroups, hasUserAccount, lang);
   }

   out += `<tr><td colspan="2"></td></tr>\n`
        + `<tr><td></td><td><div class="form_in">\n`
        + `<input type="submit" value="${esc(t('but_submit', lang))}">\n`
        + `<input type="reset" value="${esc(t('but_reset', lang))}">\n`;
   if (id > 0 && mayRemove) {
      out += `<button type="button" id="remove_person" class="btn btn-danger">${t('person_but_delete', lang)}</button>\n`;
   }
   out += `</div></td></tr>\n</table>\n</div>\n</form>\n`;

   out += `<div id="dialog" style="display:none" title="${esc(t('ui_caution', lang))}">\n`
        + `<p>${t('confirm_delete_person', lang)} <strong>"${esc(formdata.displayname)}"</strong></p>\n`
        + `<p>${t('confirm_irreversible', lang)}</p>\n`
        + `<form id="delete_person_form" action="_wiki.html" method="post" accept-charset="UTF-8">\n`
        + `<input name="id" type="hidden" value="${esc(String(id))}">\n`
        + `<input name="action" type="hidden" value="remove">\n`
        + `</form>\n</div>\n`;

   out += `<script>
$(function(){
   var dlg = $('#dialog').dialog({
      autoOpen: false, resizable: false, modal: true,
      buttons: {
         '${t('person_confirm_delete_yes', lang)}': function(){ document.getElementById('delete_person_form').submit(); },
         '${t('but_cancel', lang)}':                        function(){ $(this).dialog('close'); }
      }
   });
   $('#remove_person').on('click', function(){ dlg.dialog('open'); });
});
</script>\n`;

   return out;
}
