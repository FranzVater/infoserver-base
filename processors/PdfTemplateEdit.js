/**
 * @desc  Datei-Manager für PDF-Vorlagen unter site.pdftemplates/files/ (Hochladen, Umbenennen, Löschen, Vorschau).
 * @args  [-file <string>  Ausgewählte Datei.]
 * @example  #[PdfTemplateEdit]#
 */
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from '../lib/parseArgs.js';
import { esc, ICON_PENCIL, icon } from '../lib/formHelper.js';
import { config }    from '../lib/config.js';
import { t, tf } from '../lib/texts.js';

const TEMPLATE_DOCDIR = 'site.pdftemplates';
const TEMPLATE_SUBDIR = 'files';

function fmtSize(bytes) {
   if (bytes < 1024)        return `${bytes} B`;
   if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
   return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default async function PdfTemplateEdit(ctx, argsStr) {
   const opts   = parseArgs(argsStr, ctx.params);
   const lang   = ctx.lang ?? 'de';
   const backto = String(ctx.params?.backto ?? '');

   let relFile = String(ctx.params?.file ?? opts.file ?? '');
   if (relFile && !/^[\w.\-]+$/.test(relFile))
      return `<div class="error">${t('pdftpl_bad_name', lang)}</div>`;

   const templateRoot = path.join(config.workbase, lang, TEMPLATE_DOCDIR, TEMPLATE_SUBDIR);

   const urlBase = (ctx.url ?? '').split('?')[0];
   const pageUrl = `${urlBase}${backto ? `?backto=${encodeURIComponent(backto)}` : ''}`;
   const pageSep = backto ? '&' : '?';

   // Dateiliste
   let files = [];
   try {
      const entries = await readdir(templateRoot, { withFileTypes: true });
      for (const e of entries)
         if (e.isFile() && !/\.bak$|~$|^\./.test(e.name)) files.push(e.name);
      files.sort((a, b) => a.localeCompare(b));
   } catch {}

   const fileUrl = (name) => `/coop/works/${lang}/wikipage/${TEMPLATE_DOCDIR}/${TEMPLATE_SUBDIR}/${encodeURIComponent(name)}`;

   let filesHtml = `<table class="docfiles_table">\n`;
   for (const fname of files) {
      const isSelected = fname === relFile;
      const furl       = `${pageUrl}${pageSep}file=${encodeURIComponent(fname)}`;
      const delUrl      = `/node/files/delete?lang=${lang}&docdir=${TEMPLATE_DOCDIR}&subdir=${TEMPLATE_SUBDIR}`
                        + `&file=${encodeURIComponent(fname)}&back=${encodeURIComponent(pageUrl)}`;
      let sz = '', mt = '';
      try {
         const s = await stat(path.join(templateRoot, fname));
         sz = fmtSize(s.size);
         const d = new Date(s.mtimeMs);
         mt = `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()} `
            + `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
      } catch {}

      const nameCss = isSelected ? ' style="font-weight:bold;"' : '';
      filesHtml += `<tr>\n`;
      filesHtml += `  <td class="docfiles_name"${nameCss}><a href="${esc(furl)}">${esc(fname)}</a></td>\n`;
      filesHtml += `  <td class="docfiles_size">${esc(sz)}</td>\n`;
      filesHtml += `  <td class="docfiles_date">${esc(mt)}</td>\n`;
      filesHtml += `  <td class="docfiles_actions">`
                 + `<button type="button" class="btn btn-sm" title="${esc(t('but_rename', lang))}"`
                 + ` onclick="pteRename(${JSON.stringify(fname)},${JSON.stringify(pageUrl)})">${ICON_PENCIL}</button> `
                 + `<button type="button" class="btn btn-sm btn-danger" title="${esc(t('ui_delete', lang))}"`
                 + ` onclick="if(confirm(${JSON.stringify(tf('pdftpl_confirm_delete', lang, { name: fname }))}))postAction('${esc(delUrl)}')">`
                 + `${icon('trash-2')}</button></td>\n`;
      filesHtml += `</tr>\n`;
   }
   filesHtml += `</table>\n`;

   // Upload-Formular
   filesHtml += `<div class="docfiles_uploadtoggle">`
             + `<button type="button" class="btn btn-sm"`
             + ` onclick="var f=document.getElementById('pte_uploadform');f.style.display=f.style.display==='none'?'block':'none';">`
             + `+ ${t('pdftpl_upload', lang)}</button></div>\n`
             + `<div id="pte_uploadform" class="docfiles_uploadform" style="display:none">\n`
             + `  <form enctype="multipart/form-data" accept-charset="UTF-8" method="post" action="/node/files/upload">\n`
             + `    <input type="hidden" name="lang"   value="${esc(lang)}">\n`
             + `    <input type="hidden" name="docdir" value="${TEMPLATE_DOCDIR}">\n`
             + `    <input type="hidden" name="subdir" value="${TEMPLATE_SUBDIR}">\n`
             + `    <input type="hidden" name="back"   value="${esc(pageUrl)}">\n`
             + `    <input type="file" name="the_file" accept="application/pdf" multiple>\n`
             + `    <input type="submit" value="${esc(t('but_upload', lang))}">\n`
             + `  </form>\n`
             + `</div>\n`;

   // --- Vorschau-Bereich ---
   const backLink = backto
      ? ` &nbsp;<a href="${esc(backto)}" class="btn btn-sm">← ${t('ui_back', lang)}</a>` : '';

   let previewHtml;
   if (relFile && files.includes(relFile)) {
      previewHtml = `<div style="margin-bottom:0.5em;"><strong>${esc(relFile)}</strong>${backLink}</div>\n`
                  + `<embed src="${esc(fileUrl(relFile))}" type="application/pdf" style="width:100%;height:80vh;border:1px solid #ccc;">\n`;
   } else {
      const msg = relFile ? `${t('pdftpl_not_found', lang)}: <code>${esc(relFile)}</code>` : t('pdftpl_select', lang);
      previewHtml = `<div style="padding:1em;color:#888;">${msg}${backLink}</div>\n`;
   }

   return `<link rel="stylesheet" href="../skin.site/skin/screen.css" type="text/css">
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
function pteRename(fname, pageUrl){
   var to = prompt(${JSON.stringify(t('tpl_new_filename', lang))}, fname);
   if (!to || to === fname) return;
   var sep = pageUrl.indexOf('?') >= 0 ? '&' : '?';
   postAction('/node/files/rename' + sep + 'lang=${esc(lang)}&docdir=${TEMPLATE_DOCDIR}&subdir=${TEMPLATE_SUBDIR}'
      + '&file=' + encodeURIComponent(fname) + '&newname=' + encodeURIComponent(to)
      + '&back=' + encodeURIComponent(pageUrl));
}
</script>
<div class="container">
  <div class="docfiles">
    <h4 class="docfiles_title">${t('pdftpl_title', lang)}</h4>
${filesHtml}  </div>
  <div class="editor-form-area">
${previewHtml}  </div>
</div>
`;
}
