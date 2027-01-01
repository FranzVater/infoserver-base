/**
 * @desc  Renders a navigable index of subdoc folders for a multi-folder wiki page with optional upload support.
 * @args  [-readonly 1  Suppress upload/delete actions.]  [-guipage <string>  Processing segment (default: wikipage).]
 * @example  #[WikiMultiFolderIndex]#
 */
import { readdir } from 'fs/promises';
import path from 'path';
import { parseArgs } from '../lib/parseArgs.js';
import { config } from '../lib/config.js';
import { esc } from '../lib/formHelper.js';
import { uploadProgressScript, uploadProgressHtml } from '../lib/uploadProgress.js';
import { t }               from '../lib/texts.js';

// Permission bits for upload/delete rights (publisher | upload | owner)
const WRITE_MASK = 2 | 8 | 16;

export default async function WikiMultiFolderIndex(ctx, argsStr) {
   // Suppress in book view
   if ((ctx.docfile ?? '').replace(/\.[^.]*$/, '') === '_book') return '';

   const opts = parseArgs(argsStr ?? '', ctx.params ?? {});
   const readonly = (opts.readonly ?? '0') !== '0';
   const guipage  = opts.guipage ?? 'wikipage';

   const { lang, docdir, docfile } = ctx;
   // subdocs may be a JS object (pg auto-parses JSONB) or a JSON string
   const subdocsRaw = ctx.docInfo?.subdocs;
   if (!subdocsRaw) return '';

   let sections;
   try {
      const parsed = typeof subdocsRaw === 'string' ? JSON.parse(subdocsRaw) : subdocsRaw;
      sections = parsed.subdirs ?? [];
   } catch {
      return '';
   }

   if (!sections.length) return '';

   // Sort alphabetically by text (like Tcl: lsort -index 1 -dictionary)
   sections = [...sections].sort((a, b) => (a.text ?? '').localeCompare(b.text ?? '', 'de'));

   const canWrite = !readonly && ((ctx.permissions ?? 0) & WRITE_MASK) !== 0;
   const backUrl  = esc(ctx.url ?? '');

   // Escape a value for use inside a single-quoted JS string literal in an HTML attribute
   const escJs = s => String(s ?? '')
      .replace(/\\/g, '\\\\').replace(/'/g, "\\'")
      .replace(/\r/g, '\\r').replace(/\n/g, '\\n');

   let out = '';

   if (canWrite) {
      out += uploadProgressScript(lang);
      out += `<script>
function wmfRename(lang,docdir,subdir,file,back){
   var n=prompt(${JSON.stringify(t('but_rename', lang) + ':')},file);
   if(n&&n!==file)postAction('/node/files/rename?lang='+encodeURIComponent(lang)+'&docdir='+encodeURIComponent(docdir)+'&subdir='+encodeURIComponent(subdir)+'&file='+encodeURIComponent(file)+'&newname='+encodeURIComponent(n)+'&back='+encodeURIComponent(back));
}
function wmfConfirmMultiDelete(formId){
   var n = document.querySelectorAll('#'+formId+' input[name="file"]:checked').length;
   if(n===0){alert(${JSON.stringify(t('wmf_select_one', lang))});return false;}
   return confirm(n===1?${JSON.stringify(t('wmf_confirm_delete_one', lang))}:${JSON.stringify(t('wmf_confirm_delete_many', lang))}.replace('{n}',n));
}
function wmfUpload(form){
   if(!form.querySelector('input[type="file"]').files.length) return true;
   isUpload(form.action, new FormData(form), form.querySelector('.upload_progress'),
            form.querySelector('input[name="back"]').value, form.querySelector('button[type="submit"]'));
   return false;
}
</script>\n`;
   }

   for (let fcnt = 0; fcnt < sections.length; fcnt++) {
      const { folder, text, prompt } = sections[fcnt];
      const header   = esc(text   ?? '');
      const uploadLabel = esc(prompt ?? t('wmf_upload', lang));

      // Section header
      out += `<div class="wikimultifolder_section">`;
      out += `<table width="100%"><tr>`;
      out += `<td><span class="wikimultifolder_header_sym">&#x1F5BF;</span> <span class="wikimultifolder_header_text">${header}</span></td>`;
      out += `<td align="right"></td>`;
      out += `</tr></table>`;
      out += `</div>`;

      // List files in the subfolder
      const subDirPath = path.join(config.workbase, lang, docdir, folder);
      let files = [];
      try {
         const entries = await readdir(subDirPath);
         files = entries
            .filter(f => {
               if (f.startsWith('_') || f.startsWith('.')) return false;
               if (f.endsWith('.bak') || f.endsWith('~'))   return false;
               return true;
            })
            .sort((a, b) => a.localeCompare(b, 'de'));
      } catch {
         // Subfolder does not exist yet — show empty table
      }

      const delFormId = `wmf_delform_${fcnt}`;
      if (canWrite && files.length) out += `<form id="${esc(delFormId)}" method="post" action="/node/files/delete-multi">`;

      out += `<div class="wikimultifolder"><table width="100%">`;
      for (let fcnt1 = 0; fcnt1 < files.length; fcnt1++) {
         const fname = files[fcnt1];
         const href  = esc(`/coop/works/${lang}/${guipage}/${docdir}/${folder}/${encodeURIComponent(fname)}`);
         if (canWrite) {
            const renameOnclick = `wmfRename('${escJs(lang)}','${escJs(docdir)}','${escJs(folder)}','${escJs(fname)}','${escJs(ctx.url ?? '')}')`;
            out += `<tr>`;
            out += `<td style="width:1%"><span class="edit_features" style="display:block"><input type="checkbox" name="file" value="${esc(fname)}"></span></td>`;
            out += `<td style="width:100%;"><a href="${href}">${esc(fname)}</a></td>`;
            out += `<td><span class="edit_features" style="display:block;width:1%">`;
            out += `<button type="button" onclick="${esc(renameOnclick)}">${t('but_rename', lang)}</button>`;
            out += `</span></td>`;
            out += `</tr>\n`;
         } else {
            out += `<tr><td><a href="${href}">${esc(fname)}</a></td></tr>\n`;
         }
      }
      out += `</table></div>`;

      if (canWrite && files.length) {
         out += `<input type="hidden" name="lang"   value="${esc(lang)}">`;
         out += `<input type="hidden" name="docdir" value="${esc(docdir)}">`;
         out += `<input type="hidden" name="subdir" value="${esc(folder)}">`;
         out += `<input type="hidden" name="back"   value="${backUrl}">`;
         out += `<p class="edit_features" style="display:block"><button type="submit" onclick="return wmfConfirmMultiDelete('${esc(delFormId)}');">${t('wmf_delete_selected', lang)}</button></p>`;
         out += `</form>\n`;
      }

      // Upload form (write-permission only)
      if (canWrite) {
         const uploadId = `upload_feature_${fcnt}`;
         out += `<a href="" onclick="unfold('${uploadId}'); return false;"><p class="button_light">+ ${uploadLabel}</p></a>\n`;
         out += `<div style="margin-top:1em;"></div>\n`;
         out += `<div class="${uploadId}" style="display:none;">`;
         out += `<form method="post" action="/node/files/upload" enctype="multipart/form-data" accept-charset="UTF-8" onsubmit="return wmfUpload(this);">`;
         out += `<input type="hidden" name="lang"   value="${esc(lang)}">`;
         out += `<input type="hidden" name="docdir" value="${esc(docdir)}">`;
         out += `<input type="hidden" name="subdir" value="${esc(folder)}">`;
         out += `<input type="hidden" name="back"   value="${backUrl}">`;
         out += `<p>${uploadLabel}: <input type="file" name="the_file" multiple></p>`;
         out += `<p><button type="submit">${t('but_submit', lang)}</button></p>`;
         out += uploadProgressHtml();
         out += `</form>`;
         out += `</div>\n`;
      }
   }

   return out;
}
