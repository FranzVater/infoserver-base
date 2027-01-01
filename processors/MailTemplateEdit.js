/**
 * @desc  File manager and ACE editor for mail-template .txt files under site.mailtemplates/.
 * @args  [-file <string>  Selected file name.]
 * @example  #[MailTemplateEdit]#
 */
import { readdir, readFile, writeFile, chmod, stat, unlink, rename as fsRename } from 'fs/promises';
import path from 'path';
import { parseArgs } from '../lib/parseArgs.js';
import { esc, ICON_PENCIL, icon } from '../lib/formHelper.js';
import { config }    from '../lib/config.js';
import { ensureLocalForPath } from '../lib/localDoc.js';
import { t, tf } from '../lib/texts.js';

const TEXT_EXTS = new Set(['txt','html','htm']);

function isText(fname) {
   return TEXT_EXTS.has(path.extname(fname).replace('.', '').toLowerCase());
}

function aceMode(fname) {
   const ext = path.extname(fname).replace('.', '').toLowerCase();
   return { html: 'html', htm: 'html' }[ext] ?? 'text';
}

function isValidName(name) {
   return /^[\w.\-]+$/.test(name) && name !== '.' && name !== '..';
}

function fmtSize(bytes) {
   if (bytes < 1024)        return `${bytes} B`;
   if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
   return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const TEMPLATE_DIR = 'site.mailtemplates';

// Bekannte $formdata(...)-Platzhalter je Vorlagendatei, zur Orientierung im
// Editor — rein informativ, keine Validierung.
const KNOWN_PLACEHOLDERS = {
   'template_passwordforgotten.txt':     ['salutation', 'login', 'pw'],
};

export default async function MailTemplateEdit(ctx, argsStr) {
   const opts   = parseArgs(argsStr, ctx.params);
   const lang   = ctx.lang ?? 'de';
   const backto = String(ctx.params?.backto ?? '');

   let relFile = String(ctx.params?.file ?? opts.file ?? '');
   if (relFile && !/^[\w.\-]+$/.test(relFile))
      return `<div class="error">${t('pdftpl_bad_name', lang)}</div>`;

   const templateRoot = path.join(config.workbase, lang, TEMPLATE_DIR);
   const filePath = relFile ? path.resolve(path.join(templateRoot, relFile)) : '';
   if (filePath && !filePath.startsWith(path.resolve(templateRoot) + path.sep))
      return `<div class="error">${t('tpledit_bad_path', lang)}</div>`;

   const urlBase = (ctx.url ?? '').split('?')[0];
   const pageUrl = `${urlBase}${backto ? `?backto=${encodeURIComponent(backto)}` : ''}`;
   const pageSep = backto ? '&' : '?';
   const selfUrl = `${pageUrl}${pageSep}file=${encodeURIComponent(relFile)}`;

   // POST: Vorlage löschen
   if (ctx.params?.mte_delete !== undefined) {
      const name = String(ctx.params.mte_delete ?? '');
      if (isValidName(name)) {
         await ensureLocalForPath(templateRoot + '/' + name);
         try { await unlink(path.resolve(path.join(templateRoot, name))); } catch {}
      }
      ctx.redirect = `${pageUrl}${pageSep}deleted=1`;
      return '';
   }

   // POST: Vorlage umbenennen
   if (ctx.params?.mte_rename_from !== undefined) {
      const from = String(ctx.params.mte_rename_from ?? '');
      let   to   = String(ctx.params.mte_rename_to ?? '').trim();
      if (isValidName(from) && to) {
         if (!/\.\w+$/.test(to)) to += path.extname(from) || '.txt';
         if (isValidName(to)) {
            const fromPath = path.resolve(path.join(templateRoot, from));
            const toPath   = path.resolve(path.join(templateRoot, to));
            try { await stat(toPath); /* Ziel existiert bereits — nichts tun */ }
            catch { try { await fsRename(fromPath, toPath); } catch {} }
            ctx.redirect = `${pageUrl}${pageSep}file=${encodeURIComponent(to)}&renamed=1`;
            return '';
         }
      }
      ctx.redirect = `${pageUrl}${pageSep}file=${encodeURIComponent(from)}`;
      return '';
   }

   // POST: neue Vorlage anlegen
   if (ctx.params?.mte_create !== undefined) {
      let name = String(ctx.params.mte_create ?? '').trim();
      if (name && !/\.\w+$/.test(name)) name += '.txt';
      if (name && isValidName(name)) {
         const newPath = path.resolve(path.join(templateRoot, name));
         try {
            await stat(newPath); // existiert schon — nicht überschreiben
         } catch {
            try {
               await ensureLocalForPath(newPath);
               await writeFile(newPath, 'Subject:\n\n', 'utf8');
               await chmod(newPath, 0o664);
            } catch {}
         }
         ctx.redirect = `${pageUrl}${pageSep}file=${encodeURIComponent(name)}`;
         return '';
      }
      ctx.redirect = pageUrl;
      return '';
   }

   // POST: Datei speichern
   if (ctx.params?.editorInput !== undefined) {
      if (!filePath || !isText(filePath))
         return `<div class="error">${t('tpledit_not_editable', lang)}</div>`;
      try {
         await ensureLocalForPath(filePath);
         await writeFile(filePath, String(ctx.params.editorInput ?? ''), 'utf8');
         await chmod(filePath, 0o664);
      } catch (e) {
         return `<div class="error">${t('tpledit_save_error', lang)}: ${esc(String(e.message))}</div>`;
      }
      ctx.redirect = `${selfUrl}&saved=1`;
      return '';
   }

   // Ausgewählte Datei lesen
   let fileContent = null;
   if (filePath) {
      try { fileContent = await readFile(filePath, 'utf8'); } catch {}
   }
   const canEdit = fileContent !== null && isText(filePath);

   // Dateiliste (flach, ein Verzeichnis)
   let files = [];
   try {
      const entries = await readdir(templateRoot, { withFileTypes: true });
      for (const e of entries)
         if (e.isFile() && !/\.bak$|~$|^\./.test(e.name)) files.push(e.name);
      files.sort((a, b) => a.localeCompare(b));
   } catch {}

   let filesHtml = `<table class="docfiles_table">\n`;
   for (const fname of files) {
      const isSelected = fname === relFile;
      const furl        = `${pageUrl}${pageSep}file=${encodeURIComponent(fname)}`;
      let sz = '', mt = '';
      try {
         const s = await stat(path.join(templateRoot, fname));
         sz = fmtSize(s.size);
         const d = new Date(s.mtimeMs);
         mt = `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()} `
            + `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
      } catch {}

      const nameCss = isSelected ? ' style="font-weight:bold;"' : '';
      const delUrl  = `${pageUrl}${pageSep}mte_delete=${encodeURIComponent(fname)}`;
      filesHtml += `<tr>\n`;
      if (isText(fname))
         filesHtml += `  <td class="docfiles_name"${nameCss}><a href="${esc(furl)}">${esc(fname)}</a></td>\n`;
      else
         filesHtml += `  <td class="docfiles_name"${nameCss}>${esc(fname)}</td>\n`;
      filesHtml += `  <td class="docfiles_size">${esc(sz)}</td>\n`;
      filesHtml += `  <td class="docfiles_date">${esc(mt)}</td>\n`;
      filesHtml += `  <td class="docfiles_actions">`
                 + `<button type="button" class="btn btn-sm" title="${esc(t('but_rename', lang))}"`
                 + ` onclick="mteRename(${JSON.stringify(fname)},${JSON.stringify(pageUrl)})">${ICON_PENCIL}</button> `
                 + `<button type="button" class="btn btn-sm btn-danger" title="${esc(t('ui_delete', lang))}"`
                 + ` onclick="if(confirm(${JSON.stringify(tf('pdftpl_confirm_delete', lang, { name: fname }))}))postAction('${esc(delUrl)}')">`
                 + `${icon('trash-2')}</button></td>\n`;
      filesHtml += `</tr>\n`;
   }
   filesHtml += `</table>\n`;
   filesHtml += `<div class="docfiles_uploadtoggle">`
             + `<button type="button" class="btn btn-sm"`
             + ` onclick="var f=document.getElementById('mte_newform');f.style.display=f.style.display==='none'?'block':'none';">`
             + `+ ${t('mailtpl_new', lang)}</button></div>\n`
             + `<div id="mte_newform" class="docfiles_uploadform" style="display:none">\n`
             + `  <form method="post" action="${esc(pageUrl)}">\n`
             + `    <input type="text" name="mte_create" placeholder="${esc(t('mailtpl_placeholder', lang))}">\n`
             + `    <input type="submit" value="${esc(t('but_create', lang))}">\n`
             + `  </form>\n`
             + `</div>\n`;

   // --- Editor-Bereich ---
   const backLink = backto
      ? ` &nbsp;<a href="${esc(backto)}" class="btn btn-sm">← ${t('ui_back', lang)}</a>` : '';
   const savedMsg = ctx.params?.saved === '1'   ? ` <span class="ps-ok-msg">${t('tpledit_saved', lang)}</span>`
                   : ctx.params?.renamed === '1' ? ` <span class="ps-ok-msg">${t('tpledit_renamed', lang)}</span>`
                   : ctx.params?.deleted === '1' ? ` <span class="ps-ok-msg">${t('tpledit_deleted', lang)}</span>`
                   : '';

   const placeholders = KNOWN_PLACEHOLDERS[relFile] ?? [];
   const placeholderHint = relFile
      ? `<p class="mte-hint">${t('mailtpl_hint', lang)}`
        + (placeholders.length
            ? ` ${tf('mailtpl_placeholders', lang, { list: placeholders.map(p => `<code>$formdata(${esc(p)})</code>`).join(', ') })}`
            : ` ${t('mailtpl_placeholders_generic', lang)}`)
        + `</p>\n`
      : '';

   let editorHtml = '';
   if (canEdit) {
      editorHtml = placeholderHint
                 + `<form action="${esc(selfUrl)}" method="post" accept-charset="UTF-8">\n`
                 + `  <label for="editor">${esc(relFile)}</label>\n`
                 + `  <input id="submitbutton" type="submit" value="${esc(t('ui_save', lang))}" disabled>\n`
                 + `  ${backLink}${savedMsg}\n`
                 + `  <textarea id="editorInput" name="editorInput" style="display:none">${esc(fileContent)}</textarea>\n`
                 + `  <div id="editor"></div>\n`
                 + `</form>\n`;
   } else {
      const msg = !relFile
         ? t('mailtpl_select', lang)
         : fileContent === null
            ? `${t('pdftpl_not_found', lang)}: <code>${esc(relFile)}</code>`
            : t('mailtpl_not_text', lang);
      editorHtml = `<div style="padding:1em;color:#888;">${msg}${backLink}${savedMsg}</div>\n`;
   }

   return `<link rel="stylesheet" href="../skin.site/skin/screen.css" type="text/css">
<link rel="stylesheet" href="../skin.site/skin/editor.css" type="text/css">
<script src="/public/js/ace-editor/ace.js" charset="utf-8"></script>
<style>.mte-hint{color:var(--text-2,#666);font-size:0.9em;margin:0 0 0.6em 0;}</style>
<script>
// pt_minimal (das Pagetemplate dieser Seite) lädt wiki_helpers.js nicht mit —
// eigenständige Kopie von postAction(), damit Löschen/Umbenennen per POST
// statt per GET-Navigation läuft (CSRF-Schutz via SameSite=Lax).
function postAction(urlWithQuery){
   var parts = urlWithQuery.split('?');
   var form  = document.createElement('form');
   form.method = 'post';
   form.action = parts[0];
   form.style.display = 'none';
   if (parts[1]) {
      new URLSearchParams(parts[1]).forEach(function(value, key){
         var input = document.createElement('input');
         input.type = 'hidden'; input.name = key; input.value = value;
         form.appendChild(input);
      });
   }
   document.body.appendChild(form);
   form.submit();
}
function mteRename(fname, pageUrl){
   var to = prompt(${JSON.stringify(t('tpl_new_filename', lang))}, fname);
   if (!to || to === fname) return;
   var sep = pageUrl.indexOf('?') >= 0 ? '&' : '?';
   postAction(pageUrl + sep + 'mte_rename_from=' + encodeURIComponent(fname) + '&mte_rename_to=' + encodeURIComponent(to));
}
</script>
<div class="container">
  <div class="docfiles">
    <h4 class="docfiles_title">${t('mailtpl_title', lang)}</h4>
${filesHtml}  </div>
  <div class="editor-form-area">
${editorHtml}  </div>
</div>
${canEdit ? `<script>
(function(){
  var ta = document.getElementById("editorInput");
  var ed = ace.edit("editor");
  var sb = document.getElementById("submitbutton");
  ed.setTheme("ace/theme/eclipse");
  ed.getSession().setMode("ace/mode/${esc(aceMode(relFile))}");
  ed.setValue(ta.value, -1);
  ed.resize();
  ed.getSession().on("change", function(){
    ta.value = ed.getSession().getValue();
    sb.disabled = false;
  });
})();
</script>` : ''}
`;
}
