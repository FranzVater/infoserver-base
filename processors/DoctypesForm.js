/**
 * @desc  Create/edit form for a doctype entry (name, comment, active flag).
 * @args  –
 * @example  #[DoctypesForm]#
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
function checkbox(name, checked) {
   return `<input type="checkbox" name="${name}"${checked ? ' checked' : ''}>`;
}
function frow(label, input) {
   return `<tr><td style="width:12em;padding:0.25em 0.5em;vertical-align:top;">${esc(label)}</td>`
        + `<td style="padding:0.25em 0.5em;">${input}</td></tr>\n`;
}

async function allGroupOptions(selected = '', includeSysGroups = true) {
   const rows = await query(
      `SELECT id::text AS id, nickname AS label,
              CASE WHEN id < 3000000 THEN 'Benutzergruppen' ELSE 'Peergruppen' END AS grp
       FROM is_allnames WHERE id >= 2005000 ORDER BY grp, nickname`
   ).catch(() => []);

   const selStr = String(selected ?? '');
   const isNone = !selStr || selStr === '0';
   let   found  = isNone;

   let uOut = '', pOut = '', sysOut = '';
   for (const r of rows) {
      const isSel = !isNone && String(r.id) === selStr;
      if (isSel) found = true;
      const opt = `<option value="${escA(r.id)}"${isSel ? ' selected' : ''}>${esc(r.label)}</option>\n`;
      if (r.grp === 'Benutzergruppen') uOut += opt; else pOut += opt;
   }
   if (includeSysGroups) {
      for (const s of [
         { id: '1', label: 'Public (ohne Login)' },
         { id: '2', label: 'Alle Benutzer' },
         { id: '3', label: 'Alle Benutzer und Gäste' },
      ]) {
         const isSel = !isNone && selStr === s.id;
         if (isSel) found = true;
         sysOut += `<option value="${s.id}"${isSel ? ' selected' : ''}>${s.label}</option>\n`;
      }
   }

   let out = `<option value="0"${isNone ? ' selected' : ''}>– keine –</option>\n`;
   if (!found) out += `<option value="${escA(selStr)}" selected>[ID: ${esc(selStr)}]</option>\n`;
   if (sysOut) out += `<optgroup label="Systemgruppen">\n${sysOut}</optgroup>\n`;
   if (uOut)   out += `<optgroup label="Benutzergruppen">\n${uOut}</optgroup>\n`;
   if (pOut)   out += `<optgroup label="Peergruppen">\n${pOut}</optgroup>\n`;
   return out;
}

function sel(name, optionsHtml) {
   return `<select name="${escA(name)}" style="min-width:220px;">\n${optionsHtml}</select>`;
}

export default async function DoctypesForm(ctx, argsStr) {
   const urlP    = ctx.params ?? {};
   const action  = urlP.action  ?? 'new';
   const doctype = String(urlP.doctype ?? '').trim();
   const backto  = urlP.backto  ?? './_wiki.html';
   const lang    = ctx.lang    ?? 'de';

   // ── delete confirmation ────────────────────────────────────────────────────
   if (action === 'delete' && doctype) {
      return `<form id="delForm" action="./edit.html" method="post">
<input type="hidden" name="doctype" value="${escA(doctype)}">
<input type="hidden" name="backto"  value="${escA(backto)}">
<input type="hidden" name="action"  value="deleteConfirmed">
</form>
<script>if(confirm('Doctype "${escA(doctype)}" ${t('ui_confirm_delete', lang)}'))document.getElementById('delForm').submit();
else history.back();</script>`;
   }

   // ── delete confirmed ───────────────────────────────────────────────────────
   if (action === 'deleteConfirmed' && doctype) {
      await query(`DELETE FROM is_doctypes WHERE doctype = $1`, [doctype]).catch(() => {});
      ctx.redirect = backto;
      return '';
   }

   // ── load existing record ───────────────────────────────────────────────────
   let row    = { doctype: '', doctypecmt: '', owner: '', publisher: '', contribute: '',
                  audience: '', upload: '', write: '', observer: '', initialstate: '',
                  active: true, pathtemplate: '', skins: '', with_template: false, in_menu: false };
   let isEdit = false;

   if ((action === 'edit' || action === 'save') && doctype) {
      const dbRow = await queryOne(`SELECT * FROM is_doctypes WHERE doctype = $1`, [doctype]);
      if (dbRow) { row = dbRow; isEdit = true; }
   }

   // ── save ───────────────────────────────────────────────────────────────────
   if (action === 'save') {
      const newDoctype = isEdit ? doctype : String(urlP.doctype ?? '').trim();

      if (!newDoctype) {
         return `<div class="error">Doctype darf nicht leer sein.</div>`;
      }

      const grp = (v) => (!v || v === '0') ? null : v;
      const db = {
         doctypecmt:    urlP.doctypecmt    || null,
         owner:         grp(urlP.owner),
         publisher:     grp(urlP.publisher),
         contribute:    grp(urlP.contribute),
         audience:      grp(urlP.audience),
         upload:        grp(urlP.upload),
         write:         grp(urlP.write),
         observer:      grp(urlP.observer),
         initialstate:  urlP.initialstate  || null,
         active:        urlP.active        === 'on',
         pathtemplate:  urlP.pathtemplate  || null,
         skins:         urlP.skins         || null,
         with_template: urlP.with_template === 'on',
         in_menu:       urlP.in_menu       === 'on',
      };

      try {
         if (isEdit) {
            const cols  = Object.keys(db);
            const exprs = cols.map((k, i) => `${k} = $${i + 2}`).join(', ');
            await query(
               `UPDATE is_doctypes SET ${exprs} WHERE doctype = $1`,
               [newDoctype, ...cols.map(k => db[k])]);
         } else {
            const cols = Object.keys(db);
            const nums = cols.map((_, i) => `$${i + 2}`);
            await query(
               `INSERT INTO is_doctypes (doctype,${cols.join(',')}) VALUES ($1,${nums.join(',')})`,
               [newDoctype, ...cols.map(k => db[k])]);
         }
      } catch (e) {
         return `<div class="error">${t('ui_db_error', lang)} ${esc(e.message)}</div>`;
      }
      ctx.redirect = backto;
      return '';
   }

   // ── render form ────────────────────────────────────────────────────────────
   const [
      optOwner, optPublisher, optContribute,
      optAudience, optUpload, optWrite, optObserver,
   ] = await Promise.all([
      allGroupOptions(row.owner,      false),
      allGroupOptions(row.publisher,  false),
      allGroupOptions(row.contribute),
      allGroupOptions(row.audience),
      allGroupOptions(row.upload),
      allGroupOptions(row.write),
      allGroupOptions(row.observer),
   ]);

   const title = isEdit ? `Doctype bearbeiten: ${esc(row.doctype)}` : 'Neuer Doctype';
   let out = `<h3>${title}</h3>\n`;

   out += `<form action="./edit.html" method="post">\n`;
   out += `<input type="hidden" name="action" value="save">\n`;
   out += `<input type="hidden" name="backto" value="${escA(backto)}">\n`;
   if (isEdit)
      out += `<input type="hidden" name="doctype" value="${escA(row.doctype)}">\n`;

   out += `<table border="0" cellspacing="0" cellpadding="0" style="width:100%;">\n`;
   out += frow('Doctype *', isEdit
      ? `<span style="font-family:monospace;">${esc(row.doctype)}</span>`
      : inp('doctype', row.doctype));
   out += frow('Kommentar',      inp('doctypecmt',   row.doctypecmt));
   out += frow('Aktiv',          checkbox('active',        !!row.active));
   out += frow('Im Menü (Neue Seite)', checkbox('in_menu', !!row.in_menu));
   out += frow('Mit Template',   checkbox('with_template', !!row.with_template));
   out += frow('Owner',          sel('owner',      optOwner));
   out += frow('Publisher',      sel('publisher',  optPublisher));
   out += frow('Contribute',     sel('contribute', optContribute));
   out += frow('Audience',       sel('audience',   optAudience));
   out += frow('Upload',         sel('upload',     optUpload));
   out += frow('Write',          sel('write',      optWrite));
   out += frow('Observer',       sel('observer',   optObserver));
   out += frow('Initial State',  inp('initialstate',  row.initialstate));
   out += frow('Path Template',  inp('pathtemplate',  row.pathtemplate));
   out += frow('Skins',          inp('skins',         row.skins));
   out += `<tr><td colspan="2" style="padding:0.75em 0.5em;">
  <button type="submit" class="action_button">${t('ui_save', lang)}</button>
  &nbsp;
  <a href="${escA(backto)}"><button type="button" class="btn">${t('ui_cancel', lang)}</button></a>`;
   if (isEdit)
      out += ` &nbsp; <a href="./edit.html?action=delete&doctype=${encodeURIComponent(row.doctype)}&backto=${escA(backto)}" style="color:#c33;margin-left:2em;">${t('ui_delete', lang)}</a>`;
   out += `\n</td></tr>\n</table>\n</form>\n`;

   return out;
}
