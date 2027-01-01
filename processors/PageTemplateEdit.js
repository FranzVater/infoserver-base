/**
 * @desc  File manager and ACE editor for skin template files; requires privilege admin_page_templates.
 * @args  [-skin <string>  Skin directory name.] [-pt <string>  Page template base name (without .html).] [-file <string>  Relative file path within skin directory.]
 * @example  #[PageTemplateEdit]#
 */
import { readdir, readFile, writeFile, chmod, stat } from 'fs/promises';
import path from 'path';
import { parseArgs } from '../lib/parseArgs.js';
import { esc, icon } from '../lib/formHelper.js';
import { config }    from '../lib/config.js';
import { t, tf } from '../lib/texts.js';

const TEXT_EXTS = new Set(['html','htm','css','js','json','txt','xml','md','svg','ini','conf']);

function isText(fname) {
   return TEXT_EXTS.has(path.extname(fname).replace('.', '').toLowerCase());
}

function aceMode(fname) {
   const ext = path.extname(fname).replace('.', '').toLowerCase();
   return { css:'css', js:'javascript', json:'json', xml:'xml', svg:'xml',
            md:'markdown', html:'html', htm:'html' }[ext] ?? 'text';
}

function fmtSize(bytes) {
   if (bytes < 1024)        return `${bytes} B`;
   if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
   return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default async function PageTemplateEdit(ctx, argsStr) {
   if (!ctx.session?.privileges?.includes('admin_page_templates'))
      return `<div class="error">${t('ui_access_denied', ctx.lang ?? 'de')}</div>`;

   const opts     = parseArgs(argsStr, ctx.params);
   const lang     = ctx.lang ?? 'de';
   const skinName = String(opts.skin ?? ctx.params?.skin ?? ctx.skin ?? 'skin.site');
   const backto   = String(ctx.params?.backto ?? '');

   // Resolve selected file: pt= shorthand → skin/{pt}.html, else file= param
   let relFile = String(ctx.params?.file ?? '');
   if (!relFile && ctx.params?.pt)
      relFile = `skin/${String(ctx.params.pt)}.html`;
   if (!relFile)
      relFile = `skin/${String(ctx.pagetemplate ?? 'pt_wiki_1')}.html`;

   // Validate: no path traversal
   if (!/^[\w.\-]+(\/[\w.\-]+)*$/.test(relFile))
      return `<div class="error">${t('tpledit_bad_path', lang)}</div>`;

   const skinRoot = path.join(config.workbase, lang, skinName);
   const filePath = path.resolve(path.join(skinRoot, relFile));
   if (!filePath.startsWith(path.resolve(skinRoot) + path.sep))
      return `<div class="error">${t('tpledit_bad_path', lang)}</div>`;

   const urlBase = (ctx.url ?? '').split('?')[0];
   const pageUrl = `${urlBase}?skin=${encodeURIComponent(skinName)}${backto ? `&backto=${encodeURIComponent(backto)}` : ''}`;
   const selfUrl = `${pageUrl}&file=${encodeURIComponent(relFile)}`;

   // POST: save text file
   if (ctx.params?.editorInput !== undefined) {
      if (!isText(filePath))
         return `<div class="error">${t('tpledit_not_editable', lang)}</div>`;
      try {
         await writeFile(filePath, String(ctx.params.editorInput ?? ''), 'utf8');
         await chmod(filePath, 0o664);
      } catch (e) {
         return `<div class="error">${t('tpledit_save_error', lang)}: ${esc(String(e.message))}</div>`;
      }
      ctx.redirect = `${selfUrl}&saved=1`;
      return '';
   }

   // Read selected file for editor
   let fileContent = null;
   try { fileContent = await readFile(filePath, 'utf8'); } catch {}
   const canEdit = fileContent !== null && isText(filePath);

   // --- File panel: skin/ + one level of subdirs ---
   const skinSubDir = path.join(skinRoot, 'skin');
   const sections = [{ label: 'skin/', dir: skinSubDir, relPrefix: 'skin/' }];
   try {
      const entries = await readdir(skinSubDir, { withFileTypes: true });
      for (const e of entries.sort((a, b) => a.name.localeCompare(b.name)))
         if (e.isDirectory() && !/^[._]/.test(e.name))
            sections.push({
               label:     `skin/${e.name}/`,
               dir:       path.join(skinSubDir, e.name),
               relPrefix: `skin/${e.name}/`
            });
   } catch {}

   let filesHtml = '';
   for (const { label, dir, relPrefix } of sections) {
      const subdir = relPrefix.replace(/\/$/, '');

      let files = [];
      try {
         const entries = await readdir(dir, { withFileTypes: true });
         for (const e of entries)
            if (e.isFile() && !/\.bak$|~$|^\./.test(e.name)) files.push(e.name);
         files.sort((a, b) => a.localeCompare(b));
      } catch {}

      if (files.length === 0) continue;

      if (sections.length > 1)
         filesHtml += `<div class="docfiles_sectionhead docfiles_subdir">${esc(label)}</div>\n`;

      filesHtml += `<table class="docfiles_table">\n`;
      for (const fname of files) {
         const frel       = relPrefix + fname;
         const isSelected = frel === relFile;
         const furl       = `${pageUrl}&file=${encodeURIComponent(frel)}`;
         const delUrl     = `/node/files/delete?lang=${lang}`
                          + `&docdir=${encodeURIComponent(skinName)}`
                          + `&subdir=${encodeURIComponent(subdir)}`
                          + `&file=${encodeURIComponent(fname)}`
                          + `&back=${encodeURIComponent(pageUrl)}`;
         let sz = '', mt = '';
         try {
            const s = await stat(path.join(dir, fname));
            sz = fmtSize(s.size);
            const d = new Date(s.mtimeMs);
            mt = `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()} `
               + `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
         } catch {}

         const nameCss = isSelected ? ' style="font-weight:bold;"' : '';
         filesHtml += `<tr>\n`;
         if (isText(fname))
            filesHtml += `  <td class="docfiles_name"${nameCss}><a href="${esc(furl)}">${esc(fname)}</a></td>\n`;
         else
            filesHtml += `  <td class="docfiles_name"${nameCss}>${esc(fname)}</td>\n`;
         filesHtml += `  <td class="docfiles_size">${esc(sz)}</td>\n`;
         filesHtml += `  <td class="docfiles_date">${esc(mt)}</td>\n`;
         filesHtml += `  <td class="docfiles_actions">`
                    + `<button type="button" class="btn btn-sm btn-danger"`
                    + ` onclick="if(confirm(${JSON.stringify(tf('pdftpl_confirm_delete', lang, { name: fname }))}))postAction('${esc(delUrl)}')">`
                    + `${icon('trash-2')}</button></td>\n`;
         filesHtml += `</tr>\n`;
      }
      filesHtml += `</table>\n`;

      // Upload toggle (same pattern as DocFiles)
      const togId = `pteuf_${subdir.replace(/\W/g, '_')}`;
      filesHtml += `<div class="docfiles_uploadtoggle">`
                + `<button type="button" class="btn btn-sm"`
                + ` onclick="var f=document.getElementById('${togId}');f.style.display=f.style.display==='none'?'block':'none';">`
                + `+ ${t('wmf_upload', lang)}</button></div>\n`
                + `<div id="${togId}" class="docfiles_uploadform" style="display:none">\n`
                + `  <form enctype="multipart/form-data" accept-charset="UTF-8" method="post" action="/node/files/upload">\n`
                + `    <input type="hidden" name="lang"   value="${esc(lang)}">\n`
                + `    <input type="hidden" name="docdir" value="${esc(skinName)}">\n`
                + `    <input type="hidden" name="subdir" value="${esc(subdir)}">\n`
                + `    <input type="hidden" name="back"   value="${esc(pageUrl)}">\n`
                + `    <input type="file" name="the_file" multiple>\n`
                + `    <input type="submit" value="${esc(t('but_upload', lang))}">\n`
                + `  </form>\n`
                + `</div>\n`;
   }

   // --- Editor area ---
   const backLink = backto
      ? ` &nbsp;<a href="${esc(backto)}" class="btn btn-sm">← ${t('ui_back', lang)}</a>` : '';
   const savedMsg = ctx.params?.saved === '1'
      ? ` <span class="ps-ok-msg">${t('tpledit_saved', lang)}</span>` : '';

   let editorHtml = '';
   if (canEdit) {
      editorHtml = `<form action="${esc(selfUrl)}" method="post" accept-charset="UTF-8">\n`
                 + `  <label for="editor">${esc(skinName)}/${esc(relFile)}</label>\n`
                 + `  <input id="submitbutton" type="submit" value="${esc(t('ui_save', lang))}" disabled>\n`
                 + `  ${backLink}${savedMsg}\n`
                 + `  <textarea id="editorInput" name="editorInput" style="display:none">${esc(fileContent)}</textarea>\n`
                 + `  <div id="editor"></div>\n`
                 + `</form>\n`;
   } else {
      const msg = fileContent === null
         ? `${t('pdftpl_not_found', lang)}: <code>${esc(relFile)}</code>`
         : t('pagetpl_binary', lang);
      editorHtml = `<div style="padding:1em;color:#888;">${msg}${backLink}</div>\n`;
   }

   return `<link rel="stylesheet" href="../skin.site/skin/screen.css" type="text/css">
<link rel="stylesheet" href="../skin.site/skin/editor.css" type="text/css">
<script src="/public/js/ace-editor/ace.js" charset="utf-8"></script>
<script>
// pt_minimal (das Pagetemplate dieser Seite) lädt wiki_helpers.js nicht mit —
// eigenständige Kopie von postAction(), damit der Löschen-Button per POST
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
</script>
<div class="container">
  <div class="docfiles">
    <h4 class="docfiles_title">${esc(skinName)}</h4>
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
