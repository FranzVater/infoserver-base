/**
 * @desc  Admin form for creating or editing a doc entry (is_docs) including access rights and filesystem folder.
 * @args  –
 * @example  #[DocAdminForm]#
 */
import { query, queryOne }              from '../lib/db.js';
import { parseArgs }                    from '../lib/parseArgs.js';
import { randomUUID }                   from 'node:crypto';
import { rename, mkdir, readdir, copyFile, writeFile } from 'fs/promises';
import path                             from 'path';
import { config }                       from '../lib/config.js';
import { t }                            from '../lib/texts.js';
import { publicDenied }                 from '../lib/docRights.js';

const esc  = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const escA = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

const formRights = p => Object.fromEntries(
   ['audience', 'contribute', 'upload', 'publisher', 'owner', 'observer'].map(k => [k, p[`f_${k}`]]));

// ── Helper: all groups for select dropdowns ───────────────────────────────────
// users: optional array of {id, label} for the current session user
async function allGroupOptions(lang, selected = '', users = [], includeSysGroups = true) {
   const rows = await query(
      `SELECT id::text AS id, nickname AS label,
              CASE WHEN id < 3000000 THEN 'Benutzergruppen' ELSE 'Peergruppen' END AS grp
       FROM is_allnames WHERE id >= 2005000 ORDER BY grp, nickname`
   ).catch(() => []);

   const selStr  = String(selected ?? '');
   const isNone  = !selStr || selStr === '0';
   let   found   = isNone;

   let userOut = '';
   for (const u of users) {
      const isSel = !isNone && String(u.id) === selStr;
      if (isSel) found = true;
      userOut += `<option value="${escA(u.id)}"${isSel ? ' selected' : ''}>${esc(u.label)}</option>\n`;
   }

   let uOut = '', pOut = '';
   for (const r of rows) {
      const isSel = !isNone && String(r.id) === selStr;
      if (isSel) found = true;
      const opt = `<option value="${escA(r.id)}"${isSel ? ' selected' : ''}>${esc(r.label)}</option>\n`;
      if (r.grp === 'Benutzergruppen') uOut += opt; else pOut += opt;
   }

   let sysOut = '';
   if (includeSysGroups) {
      const SYS = [
         { id: '1', label: t('doctype_sys_public', lang) },
         { id: '2', label: t('doctype_sys_users', lang) },
         { id: '3', label: t('doctype_sys_users_guests', lang) },
      ];
      for (const s of SYS) {
         const isSel = !isNone && selStr === s.id;
         if (isSel) found = true;
         sysOut += `<option value="${s.id}"${isSel ? ' selected' : ''}>${esc(s.label)}</option>\n`;
      }
   }

   let out = `<option value="0"${isNone ? ' selected' : ''}>${t('doctype_opt_none', lang)}</option>\n`;
   // Fallback: value exists in DB but not in allnames → show it so it isn't silently lost
   if (!found) out += `<option value="${escA(selStr)}" selected>[ID: ${esc(selStr)}]</option>\n`;
   if (sysOut) out += `<optgroup label="${escA(t('doctype_grp_system', lang))}">\n${sysOut}</optgroup>\n`;
   if (userOut) out += `<optgroup label="${escA(t('docadmin_grp_users', lang))}">\n${userOut}</optgroup>\n`;
   if (uOut) out += `<optgroup label="${escA(t('doctype_grp_user', lang))}">\n${uOut}</optgroup>\n`;
   if (pOut) out += `<optgroup label="${escA(t('doctype_grp_peer', lang))}">\n${pOut}</optgroup>\n`;
   return out;
}

function selectField(id, label, optionsHtml, required = false) {
   return `<tr><td style="padding:4px 8px;white-space:nowrap">${esc(label)}${required ? ' *' : ''}</td>`
        + `<td style="padding:4px 8px"><select id="${escA(id)}" name="${escA(id)}" style="min-width:220px">\n`
        + optionsHtml
        + `</select></td></tr>\n`;
}

function textField(id, label, value, required = false) {
   return `<tr><td style="padding:4px 8px;white-space:nowrap">${esc(label)}${required ? ' *' : ''}</td>`
        + `<td style="padding:4px 8px"><input type="text" id="${escA(id)}" name="${escA(id)}" `
        + `value="${escA(value)}" style="min-width:300px"></td></tr>\n`;
}

function textareaField(id, label, value) {
   return `<tr><td style="padding:4px 8px;vertical-align:top">${esc(label)}</td>`
        + `<td style="padding:4px 8px"><textarea id="${escA(id)}" name="${escA(id)}" `
        + `rows="3" style="min-width:300px">${esc(value)}</textarea></td></tr>\n`;
}

function checkField(id, label, checked) {
   const c = checked ? ' checked' : '';
   return `<tr><td style="padding:4px 8px">${esc(label)}</td>`
        + `<td style="padding:4px 8px"><input type="checkbox" id="${escA(id)}" name="${escA(id)}" value="1"${c}></td></tr>\n`;
}

export default async function DocAdminForm(ctx, argsStr) {
   // Zweite Sicherung neben is_processors.needpriv: ändert Benutzer, Gruppen bzw. Seiten
   if (!ctx.session?.privileges?.includes('content_admin')) return '';
   const opts    = parseArgs(argsStr, ctx.params);
   const params  = ctx.params ?? {};
   const session = ctx.session;
   const lang    = ctx.lang ?? 'de';

   const action = params.action ?? opts.action ?? '';
   const uuid   = params.uuid   ?? opts.uuid   ?? '';
   const backto = params.backto ?? opts.backto  ?? ctx.params?.backto ?? '';

   // ── Skins + Pagetemplates ─────────────────────────────────────────────────
   const skinRows = await query(
      `SELECT skin, pagetemplate, cmt_skin, cmt_pagetemplate, id
       FROM is_skins ORDER BY cmt_skin, cmt_pagetemplate`).catch(()=>[]);

   // ── Doctypes ──────────────────────────────────────────────────────────────
   const dtRows = await query(
      `SELECT doctype, doctypecmt, owner, publisher, contribute, audience, upload, observer,
              pathtemplate, skins, with_template
       FROM is_doctypes WHERE active ORDER BY doctypecmt`).catch(()=>[]);
   const doctypeMap = {};
   for (const r of dtRows) doctypeMap[r.doctype] = r;

   // ── Vorlagen je Dokumententyp (0, 1 oder mehrere möglich) ────────────────────
   // Ermittelt dynamisch aus is_docs (istemplate=true), nicht aus dem toten
   // is_doctypes.with_template-Flag — so tauchen neue Vorlagen automatisch auf.
   const templateRows = await query(
      `SELECT uuid, doctype, path, title FROM is_docs WHERE istemplate = true AND uuid IS NOT NULL ORDER BY doctype, title`
   ).catch(() => []);
   const templatesByDoctype = {};
   for (const r of templateRows) {
      (templatesByDoctype[r.doctype] ??= []).push({ uuid: r.uuid, title: r.title || r.path, path: r.path });
   }

   // ── Helpers ───────────────────────────────────────────────────────────────
   function skinOptions(selSkin, selPt) {
      const selVal = `${selSkin}#${selPt}`;
      let matched = false;
      const opts = skinRows.map(r => {
         const val = `${r.skin}#${r.pagetemplate}`;
         const sel = val === selVal ? (matched = true, ' selected') : '';
         return `<option value="${escA(val)}"${sel}>${esc(r.cmt_skin)} – ${esc(r.cmt_pagetemplate)}</option>`;
      }).join('\n');
      return `<option value=""${matched ? '' : ' selected'}>${t('docadmin_opt_default', lang)}</option>\n` + opts;
   }

   function skinOptionsForDoctype(dtRow, selSkin, selPt) {
      const allowedIds = (dtRow?.skins ?? '').split(',').map(s => s.trim()).filter(Boolean);
      const filtered   = allowedIds.length ? skinRows.filter(r => allowedIds.includes(String(r.id))) : skinRows;
      const selVal     = `${selSkin}#${selPt}`;
      let matched = false;
      const opts = filtered.map(r => {
         const val = `${r.skin}#${r.pagetemplate}`;
         const sel = val === selVal ? (matched = true, ' selected') : '';
         return `<option value="${escA(val)}"${sel}>${esc(r.cmt_skin)} – ${esc(r.cmt_pagetemplate)}</option>`;
      }).join('\n');
      return `<option value=""${matched ? '' : ' selected'}>${t('docadmin_opt_default', lang)}</option>\n` + opts;
   }

   // ── Tags ──────────────────────────────────────────────────────────────────
   const tagRows = await query(
      `SELECT tag_id, label, category FROM is_tags ORDER BY category, sortkey, label`).catch(()=>[]);

   function tagsSelect(selectedArr) {
      const sel = Array.isArray(selectedArr) ? selectedArr : [];
      let out = `<select name="f_tags" id="f_tags" multiple size="6" style="min-width:220px">\n`;
      let lastCat = '';
      for (const t of tagRows) {
         if (t.category !== lastCat) {
            if (lastCat) out += '</optgroup>\n';
            out += `<optgroup label="${escA(t.category)}">\n`;
            lastCat = t.category;
         }
         const s = sel.includes(t.tag_id) ? ' selected' : '';
         out += `<option value="${escA(t.tag_id)}"${s}>${esc(t.label)}</option>\n`;
      }
      if (lastCat) out += '</optgroup>\n';
      out += '</select>';
      return out;
   }

   // ── deleteConfirmedPage ───────────────────────────────────────────────────
   if (action === 'deleteConfirmedPage') {
      if (!uuid) return `<div class="error">${t('docadmin_no_uuid', lang)}</div>`;
      const doc = await queryOne(`SELECT path, title FROM is_docs WHERE uuid = $1`, [uuid]).catch(()=>null);
      if (!doc) return `<div class="error">${t('docadmin_not_found', lang)}</div>`;

      await query(`DELETE FROM is_docs WHERE uuid = $1`, [uuid]).catch(()=>{});

      // Try to remove the folder from filesystem
      if (doc.path) {
         const parts    = doc.path.split('/');
         const docdir   = parts.slice(2).join('/');
         const fullpath = path.join(config.workbase, lang, docdir);
         await rename(fullpath, fullpath + '._deleted_' + Date.now()).catch(()=>{});
      }

      const dest = backto || `/coop/works/${lang}/wikipage/portal.admin.pages/_wiki.html`;
      ctx.redirect = dest;
      return '';
   }

   // ── deletePage: show confirm dialog ──────────────────────────────────────
   if (action === 'deletePage') {
      if (!uuid) return `<div class="error">${t('docadmin_no_uuid', lang)}</div>`;
      const doc = await queryOne(`SELECT title FROM is_docs WHERE uuid = $1`, [uuid]).catch(()=>null);
      const title = doc?.title ?? uuid;
      return `<div class="error" style="padding:20px">
<p><strong>${t('docadmin_confirm_delete', lang)} <em>${esc(title)}</em></strong></p>
<p>${t('confirm_irreversible', lang)}!</p>
<form method="post" action="pageform.html" accept-charset="UTF-8">
  <input type="hidden" name="uuid"   value="${escA(uuid)}">
  <input type="hidden" name="backto" value="${escA(backto)}">
  <input type="hidden" name="action" value="deleteConfirmedPage">
  <button type="submit" class="btn btn-danger">${t('docadmin_but_yes_delete', lang)}</button>
  &nbsp;
  <a href="javascript:history.back()"><button type="button" class="btn">${t('but_cancel', lang)}</button></a>
</form></div>`;
   }

   // ── updatePage: save changes ──────────────────────────────────────────────
   if (action === 'updatePage') {
      if (!uuid) return `<div class="error">${t('docadmin_no_uuid', lang)}</div>`;
      const doc = await queryOne(
         `SELECT path, doctype, audience::text, contribute::text, upload::text, publisher::text,
                 owner::text, observer::text FROM is_docs WHERE uuid = $1`, [uuid]).catch(()=>null);
      if (!doc) return `<div class="error">${t('docadmin_not_found', lang)}</div>`;
      if (publicDenied(formRights(params), doc, session))
         return `<div class="error">${t('public_denied', lang)}</div>`;

      const skinpt    = params.f_skinpt ?? '';
      const [fSkin, fPt] = skinpt.includes('#') ? skinpt.split('#') : [params.f_skin ?? '', params.f_pagetemplate ?? ''];
      // Zweig (works/public) und Sprache der Seite bleiben, nur der Name ist änderbar
      const [branch, docLang] = doc.path.split('/');
      const newPath   = params.f_path ? `${branch}/${docLang}/${params.f_path}` : doc.path;
      const tags      = Array.isArray(params.f_tags) ? params.f_tags
                        : (params.f_tags ? [params.f_tags] : []);

      await query(`UPDATE is_docs SET
         title        = $1,
         keywords     = $2,
         audience     = NULLIF($3,'0')::bigint,
         contribute   = NULLIF($4,'0')::bigint,
         publisher    = NULLIF($5,'0')::bigint,
         owner        = NULLIF($6,'0')::bigint,
         upload       = NULLIF($7,'0')::bigint,
         observer     = NULLIF($8,'0')::bigint,
         pagetemplate = NULLIF($9,''),
         skin         = NULLIF($10,''),
         searchable   = $11,
         istemplate   = $12,
         tags         = $13,
         path         = $14
         WHERE uuid = $15`,
         [
            params.f_title    ?? '',
            params.f_keywords ?? '',
            params.f_audience  ?? '0',
            params.f_contribute ?? '0',
            params.f_publisher  ?? '0',
            params.f_owner      ?? '0',
            params.f_upload     ?? '0',
            params.f_observer   ?? '0',
            fPt,
            fSkin,
            params.f_searchable === '1' ? true : false,
            params.f_istemplate === '1' ? true : false,
            tags.length ? tags : null,
            newPath,
            uuid,
         ]).catch(e => { throw new Error(`${t('msg_db_error', lang)}: ${e.message}`); });

      // Rename folder on path change
      if (newPath !== doc.path) {
         const oldDir = path.join(config.workbase, docLang, doc.path.split('/').slice(2).join('/'));
         const newDir = path.join(config.workbase, docLang, newPath.split('/').slice(2).join('/'));
         await rename(oldDir, newDir).catch(()=>{});
      }

      const dest = backto || `/coop/works/${lang}/wikipage/portal.admin.pages/_wiki.html`;
      ctx.redirect = dest;
      return '';
   }

   // ── createPage: create new document ──────────────────────────────────────
   if (action === 'createPage') {
      const doctype = params.f_doctype ?? '';
      const dtRow   = doctypeMap[doctype];
      if (!doctype || !dtRow) return `<div class="error">${t('docadmin_bad_doctype', lang)}</div>`;

      const title  = (params.f_title ?? '').trim();
      const page   = (params.f_page  ?? '').trim();
      if (!title) return `<div class="error">${t('docadmin_title_required', lang)}</div>`;

      // Gibt es für diesen Dokumententyp Vorlagen, ist die Auswahl einer davon
      // Pflicht — kein stiller Rückfall auf die Platzhalterseite mehr, das führte
      // dazu, dass zu oft Seiten mit Fallback-Inhalt angelegt wurden, bis der
      // Fehler bemerkt wurde.
      const availableTemplates = templatesByDoctype[doctype] ?? [];
      const templateUuidCheck  = (params.f_template ?? '').trim();
      if (availableTemplates.length && !availableTemplates.some(t => t.uuid === templateUuidCheck)) {
         return `<div class="error">${t('docadmin_select_template', lang)}</div>`;
      }

      if (publicDenied(formRights(params), null, session))
         return `<div class="error">${t('public_denied', lang)}</div>`;

      const skinpt = params.f_skinpt ?? '';
      const [fSkin, fPt] = skinpt.includes('#') ? skinpt.split('#') : ['skin.site', 'pt_wiki_1'];
      const newUuid = uuid || randomUUID();

      // Build path from pathtemplate
      let docPath = dtRow.pathtemplate ?? page;
      docPath = docPath.replace('@UUID',     newUuid)
                       .replace('@page',     page)
                       .replace('@doctype',  doctype);
      // publisher/audience are group IDs — substitute textually
      docPath = docPath.replace('@publisher', params.f_publisher ?? '')
                       .replace('@audience',  params.f_audience  ?? '');
      docPath = docPath.replace(/[^a-zA-Z0-9._\-/]/g, '_').replace(/\.+/g, '.').replace(/^_+|_+$/g,'');

      const fullDocPath = `works/${lang}/${docPath}`;

      // Create doc folder
      const folderPath = path.join(config.workbase, lang, docPath);
      await mkdir(folderPath, { recursive: true }).catch(()=>{});

      // Inhalt aus gewählter Vorlage kopieren (falls eine gewählt wurde und
      // zum Dokumententyp passt), sonst leere Platzhalterseite. Der Pfad wird
      // NIE dem Client vertraut — immer frisch per uuid aus is_docs aufgelöst.
      let copiedFromTemplate = false;
      const templateUuid = (params.f_template ?? '').trim();
      if (templateUuid) {
         const tplRow = await queryOne(
            `SELECT path FROM is_docs WHERE uuid = $1 AND istemplate = true AND doctype = $2`,
            [templateUuid, doctype]
         ).catch(() => null);
         if (tplRow?.path) {
            const srcDir = path.join(config.workbase, lang, tplRow.path.split('/').slice(2).join('/'));
            try {
               const entries = await readdir(srcDir, { withFileTypes: true });
               for (const e of entries) {
                  if (!e.isFile() || /\.bak$|~$|^\./.test(e.name)) continue;
                  await copyFile(path.join(srcDir, e.name), path.join(folderPath, e.name));
                  copiedFromTemplate = true;
               }
            } catch (e) {
               console.error(`DocAdminForm: Vorlage konnte nicht kopiert werden (${srcDir}): ${e.message}`);
            }
         }
      }
      if (!copiedFromTemplate) {
         await writeFile(path.join(folderPath, '_wiki.html'), `<p>${t('docadmin_new_page', lang)}</p>`, 'utf8').catch(()=>{});
      }

      const tags = Array.isArray(params.f_tags) ? params.f_tags : (params.f_tags ? [params.f_tags] : []);
      const audience  = params.f_audience  ?? null;
      const publisher = params.f_publisher ?? null;
      const contribute= params.f_contribute ?? null;
      const owner     = config.ownerAccount || null;

      await query(`INSERT INTO is_docs
         (uuid, path, doctype, title, keywords, audience, contribute, publisher, owner,
          upload, observer, pagetemplate, skin, searchable, istemplate, tags)
         VALUES ($1,$2,$3,$4,$5,
                 NULLIF($6,'0')::bigint, NULLIF($7,'0')::bigint, NULLIF($8,'0')::bigint,
                 $9::bigint,
                 NULLIF($10,'0')::bigint, NULLIF($11,'0')::bigint,
                 NULLIF($12,''), NULLIF($13,''), $14, $15, $16)
         ON CONFLICT (uuid) DO NOTHING`,
         [newUuid, fullDocPath, doctype,
          params.f_title ?? '', params.f_keywords ?? '',
          audience, contribute, publisher, owner,
          params.f_upload   ?? '0',
          params.f_observer ?? '0',
          fPt, fSkin,
          params.f_searchable === '1',
          params.f_istemplate === '1',
          tags.length ? tags : null,
         ]).catch(e => { throw new Error(`${t('msg_db_error', lang)}: ${e.message}`); });

      const dest = backto || `/coop/works/${lang}/wikipage/${docPath}/_wiki.html`;
      ctx.redirect = dest;
      return '';
   }

   // ── Build the form (editPage or newPage) ──────────────────────────────────
   let doc = null;
   let isEdit = false;

   if (action === 'editPage' && uuid) {
      doc = await queryOne(
         `SELECT uuid, path, doctype, title, keywords, audience::text, contribute::text,
                 publisher::text, owner::text, upload::text, observer::text,
                 pagetemplate, skin, searchable, istemplate, tags
          FROM is_docs WHERE uuid = $1`, [uuid]).catch(()=>null);
      if (!doc) return `<div class="error">${t('docadmin_not_found', lang)} (UUID: ${esc(uuid)})</div>`;
      isEdit = true;
   }

   const doctype  = doc?.doctype  ?? params.f_doctype ?? params.doctype ?? '';
   const dtRow    = doctypeMap[doctype] ?? null;
   const docTags  = doc?.tags ?? [];

   const nextAction = isEdit ? 'updatePage' : 'createPage';

   // ── Current user for dropdown ─────────────────────────────────────────────
   const sessionUser = session?.userid
      ? await queryOne(
           `SELECT pid::text AS id, displayname AS label FROM is_persons WHERE pid = $1`,
           [session.userid]).catch(() => null)
      : null;
   const sessionUsers = sessionUser ? [sessionUser] : [];

   // ── Prepare dropdown HTML (all queries in parallel) ───────────────────────
   // For newPage: use URL params (without f_ prefix) as pre-selection fallback
   const [audOpts, conOpts, pubOpts, ownOpts, uplOpts, obsOpts] = await Promise.all([
      allGroupOptions(lang, doc?.audience   ?? params.f_audience   ?? params.audience   ?? '0', sessionUsers),
      allGroupOptions(lang, doc?.contribute ?? params.f_contribute ?? params.contribute ?? '0', sessionUsers),
      allGroupOptions(lang, doc?.publisher  ?? params.f_publisher  ?? params.publisher  ?? '0', sessionUsers, false),
      allGroupOptions(lang, doc?.owner      ?? params.f_owner      ?? params.owner      ?? '0', sessionUsers, false),
      allGroupOptions(lang, doc?.upload     ?? params.f_upload     ?? params.upload     ?? '0', sessionUsers, false),
      allGroupOptions(lang, doc?.observer   ?? params.f_observer   ?? params.observer   ?? '0', sessionUsers),
   ]);

   // Doctype options (only editable on new)
   const dtOptions = dtRows.map(r =>
      `<option value="${escA(r.doctype)}"${r.doctype===doctype?' selected':''}>${esc(r.doctypecmt)}</option>`
   ).join('\n');

   const pathDisplay = doc?.path ? doc.path.split('/').slice(2).join('/') : '';
   const skinptOpts  = dtRow ? skinOptionsForDoctype(dtRow, doc?.skin ?? '', doc?.pagetemplate ?? '')
                              : skinOptions(doc?.skin ?? '', doc?.pagetemplate ?? '');

   // ── Vorlagen-Dropdown (nur beim Neuanlegen) ──────────────────────────────
   // Gibt es mindestens eine Vorlage zum Dokumententyp, ist die Auswahl
   // Pflicht — kein "keine Vorlage"-Ausweg mehr, damit nicht versehentlich
   // Seiten mit Platzhalterinhalt entstehen (createPage validiert das serverseitig
   // erneut). -template <docdir> (Legacy-Parameter aus alten DocLink-Aufrufen)
   // wählt per Docdir-Name vor; sonst greift bei genau einer Vorlage deren uuid.
   function templateOptions(list, preselectUuid) {
      if (!list.length) return `<option value="">${t('docadmin_no_templates', lang)}</option>`;
      let matched = false;
      const opts = list.map(tpl => {
         const sel = tpl.uuid === preselectUuid ? (matched = true, ' selected') : '';
         return `<option value="${escA(tpl.uuid)}"${sel}>${esc(tpl.title)}</option>`;
      }).join('\n');
      const placeholder = `<option value="" disabled${matched ? '' : ' selected'}>${t('docadmin_pick_template', lang)}</option>\n`;
      return placeholder + opts;
   }
   const currentTemplates = templatesByDoctype[doctype] ?? [];
   const legacyTemplateDocdir = params.template ?? '';
   const preselectTemplateUuid = legacyTemplateDocdir
      ? (currentTemplates.find(t => t.path.endsWith('/' + legacyTemplateDocdir))?.uuid ?? '')
      : (currentTemplates.length === 1 ? currentTemplates[0].uuid : '');
   const templateOptsHtml = templateOptions(currentTemplates, preselectTemplateUuid);

   let out = '';

   if (isEdit) {
      out += `<p style="margin:0 0 12px"><strong>${t('docadmin_page', lang)}:</strong> ${esc(doc.path)}</p>\n`;
   }

   out += `<form method="post" action="pageform.html" accept-charset="UTF-8">\n`;
   out += `<input type="hidden" id="f_action" name="action" value="${escA(nextAction)}">\n`;
   out += `<input type="hidden" name="uuid"   value="${escA(uuid)}">\n`;
   out += `<input type="hidden" name="backto" value="${escA(backto)}">\n`;
   if (doc?.skin)         out += `<input type="hidden" id="f_skin" name="f_skin" value="${escA(doc.skin)}">\n`;
   if (doc?.pagetemplate) out += `<input type="hidden" id="f_pagetemplate" name="f_pagetemplate" value="${escA(doc.pagetemplate)}">\n`;

   out += `<table border="0" cellspacing="0" cellpadding="0">\n`;
   out += `<tr><td colspan="2" style="padding:4px 8px;color:#666;font-size:.9em">* = ${t('form_mustfill', lang)}</td></tr>\n`;

   if (isEdit) {
      out += `<tr><td style="padding:4px 8px">${t('docadmin_doctype', lang)}</td>`
           + `<td style="padding:4px 8px"><input type="hidden" name="f_doctype" value="${escA(doctype)}">`
           + `<span>${esc(dtRow?.doctypecmt ?? doctype)}</span></td></tr>\n`;
      out += textField('f_path', t('photostock_label_path', lang), pathDisplay, false);
   } else {
      out += `<tr><td style="padding:4px 8px">${t('docadmin_doctype', lang)} *</td>`
           + `<td style="padding:4px 8px"><select name="f_doctype" id="f_doctype" style="min-width:220px">\n${dtOptions}</select></td></tr>\n`;
      out += textField('f_page', t('docadmin_f_page', lang), '', true);
   }

   out += textField    ('f_title',     `${t('ui_col_title', lang)} *`, doc?.title    ?? '', true);
   out += textareaField('f_keywords',  t('docadmin_f_keywords', lang), doc?.keywords ?? '');

   out += selectField('f_publisher',  'Publisher *',  pubOpts, true);
   out += selectField('f_audience',   `${t('docadmin_f_audience', lang)} *`, audOpts, true);
   out += selectField('f_contribute', t('docadmin_f_contribute', lang), conOpts, false);
   out += selectField('f_owner',      t('grpfolders_col_owner', lang), ownOpts, false);
   out += selectField('f_upload',     'Upload',       uplOpts, false);
   out += selectField('f_observer',   t('docadmin_f_observer', lang), obsOpts, false);

   out += `<tr><td style="padding:4px 8px">${t('docadmin_skinpt', lang)} *</td>`
        + `<td style="padding:4px 8px"><select name="f_skinpt" id="f_skinpt" style="min-width:220px">\n`
        + skinptOpts
        + `</select></td></tr>\n`;

   if (!isEdit) {
      out += `<tr><td style="padding:4px 8px">${t('docadmin_template', lang)}${currentTemplates.length ? ' *' : ''}</td>`
           + `<td style="padding:4px 8px"><select name="f_template" id="f_template" style="min-width:220px"${currentTemplates.length ? ' required' : ''}>\n`
           + templateOptsHtml
           + `</select></td></tr>\n`;
   }

   out += checkField('f_searchable', t('docadmin_f_searchable', lang), doc?.searchable ?? true);
   out += checkField('f_istemplate', t('docadmin_f_istemplate', lang), doc?.istemplate ?? false);

   out += `<tr><td style="padding:4px 8px;vertical-align:top">${t('todo_field_tags', lang)}</td>`
        + `<td style="padding:4px 8px">${tagsSelect(docTags)}</td></tr>\n`;

   out += `<tr><td></td><td style="padding:8px">`
        + `<input type="submit" value="${escA(t('but_submit', lang))}" style="margin-right:8px"> `
        + `<input type="reset"  value="${escA(t('but_reset', lang))}">`;

   if (isEdit) {
      out += ` &nbsp;<button type="button" class="btn btn-sm btn-danger" `
           + `onclick="if(confirm(${escA(JSON.stringify(t('docadmin_confirm_delete2', lang)))})) { `
           + `document.getElementById('f_action').value='deleteConfirmedPage'; this.form.submit(); }">`
           + `${t('but_delete', lang)}</button>`;
   }

   out += `</td></tr>\n</table>\n</form>\n`;

   // JS: split f_skinpt → f_skin + f_pagetemplate hidden fields
   out += `<script>
(function(){
  var sp = document.getElementById('f_skinpt');
  if (!sp) return;
  sp.addEventListener('change', function() {
    var v = sp.value.split('#');
    var s = document.getElementById('f_skin');
    var p = document.getElementById('f_pagetemplate');
    if (s) s.value = v[0] || '';
    if (p) p.value = v[1] || '';
  });
})();
</script>\n`;

   // JS: Vorlagen-Dropdown ohne Reload aktualisieren, wenn der Dokumententyp
   // wechselt — kein serverseitiger Roundtrip nötig, andere Feldwerte bleiben erhalten.
   if (!isEdit) {
      out += `<script>
(function(){
  var byDoctype = ${JSON.stringify(templatesByDoctype).replace(/</g, '\\u003c')};
  var dt = document.getElementById('f_doctype');
  var tf = document.getElementById('f_template');
  if (!dt || !tf) return;
  dt.addEventListener('change', function() {
    var list = byDoctype[dt.value] || [];
    var html;
    if (!list.length) {
      html = '<option value="">' + ${JSON.stringify(t('docadmin_no_templates', lang))} + '</option>';
      tf.required = false;
    } else {
      html = '<option value="" disabled selected>' + ${JSON.stringify(t('docadmin_pick_template', lang))} + '</option>';
      for (var i = 0; i < list.length; i++) {
        html += '<option value="' + list[i].uuid + '">' + list[i].title.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') + '</option>';
      }
      tf.required = true;
    }
    tf.innerHTML = html;
    if (list.length === 1) tf.value = list[0].uuid;
  });
})();
</script>\n`;
   }

   return out;
}
