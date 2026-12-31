/**
 * @desc  Upload form for files into a subfolder of the current doc (POST /node/files/upload). Shown only with upload permission on the page.
 * @args  -prompt "text" (label before the file field), -buttontext "text" (default Hochladen), -subdir name (default files), -single (one file only)
 * @example  #[UploadFileLink -prompt "Eine neue Datei hochladen:" -buttontext "Abschicken" -subdir "files"]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { esc }       from '../lib/formHelper.js';
import { t }         from '../lib/texts.js';

export default async function UploadFileLink(ctx, argsStr) {
   // upload bit (8), as checked by /node/files/upload (writeAccess … 8)
   if (!((ctx.permissions ?? 0) & 8)) return '';

   const opts   = parseArgs(argsStr, ctx.params ?? {});
   const lang   = ctx.lang ?? 'de';
   const subdir = String(opts.subdir || 'files');
   // the route checks the subfolder again (subdirIn); here only plain folder names
   if (!/^[\w.-]+(\/[\w.-]+)*$/.test(subdir) || subdir.split('/').includes('..')) {
      return `<div class="error">UploadFileLink: ungültiger Unterordner</div>\n`;
   }
   const prompt = opts.prompt ? `<label class="form_label">${esc(opts.prompt)}</label>\n` : '';
   const button = opts.buttontext || t('docfiles_but_submit', lang, 'Hochladen');
   const back   = (ctx.url ?? '').split('?')[0];

   return `<div class="uploadfilelink">\n`
        + `  <form enctype="multipart/form-data" accept-charset="UTF-8" method="post" action="/node/files/upload">\n`
        + `    ${prompt}`
        + `    <input type="hidden" name="lang"   value="${esc(lang)}">\n`
        + `    <input type="hidden" name="docdir" value="${esc(ctx.docdir ?? '')}">\n`
        + `    <input type="hidden" name="subdir" value="${esc(subdir)}">\n`
        + `    <input type="hidden" name="back"   value="${esc(back)}">\n`
        + `    <input type="file" name="the_file"${opts.single !== undefined ? '' : ' multiple'} required>\n`
        + `    <input type="submit" value="${esc(button)}">\n`
        + `  </form>\n`
        + `</div>\n`;
}
