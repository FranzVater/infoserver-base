/**
 * @desc  Lists the files in the current doc's files/ subdirectory with size, date, and download links.
 * @args  –
 * @example  #[DocFiles]#
 */
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { esc, icon } from '../lib/formHelper.js';
import { config } from '../lib/config.js';
import { t } from '../lib/texts.js';

const WOPI_TYPES = new Set(['.odt', '.docx', '.ods', '.xlsx']);

function fmtSize(bytes) {
   if (bytes < 1024)        return `${bytes} B`;
   if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
   return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fmtDate(ms) {
   const d = new Date(ms);
   return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()} `
        + `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
}

export default async function DocFiles(ctx, argsStr) {
   const lang   = ctx.lang   ?? 'de';
   const docdir = ctx.docdir ?? '';
   const docurl = ctx.url    ?? '';

   const docroot  = path.join(config.workbase, lang, docdir);
   const vdocpath = `/coop/works/${lang}/${docdir}`;
   const backurl  = encodeURIComponent(docurl);
   const uid      = `df_${Date.now()}`;

   // Buttons only for what routes/files.js and wopi.js would accept
   const mayFiles = ((ctx.permissions ?? 0) & 8) !== 0;   // upload, delete
   const mayEdit  = ((ctx.permissions ?? 0) & 4) !== 0;   // save in the office editor

   // Collect sections: doc root + one level of non-hidden subdirs
   const sections = [{ label: t('docfiles_docfolder', lang), dir: docroot, sub: '' }];
   try {
      const entries = await readdir(docroot, { withFileTypes: true });
      for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
         if (e.isDirectory() && !/^[._]/.test(e.name)) {
            sections.push({ label: e.name, dir: path.join(docroot, e.name), sub: e.name });
         }
      }
   } catch { /* docroot unreadable */ }

   let out = `<div class="docfiles" id="${esc(uid)}">\n<h4 class="docfiles_title">${t('docfiles_title', lang)}</h4>\n`;

   for (let si = 0; si < sections.length; si++) {
      const { label, dir, sub } = sections[si];
      out += `<div class="docfiles_section">\n`;
      if (sections.length > 1) {
         const cls = sub ? 'docfiles_sectionhead docfiles_subdir' : 'docfiles_sectionhead';
         out += `  <div class="${cls}">${esc(label)}</div>\n`;
      }

      // List files
      let files = [];
      try {
         const entries = await readdir(dir, { withFileTypes: true });
         for (const e of entries) {
            if (!e.isFile()) continue;
            if (/\.bak$|~$|^\.|^_/.test(e.name)) continue;
            files.push(e.name);
         }
         files.sort((a, b) => a.localeCompare(b));
      } catch { /* empty */ }

      if (files.length === 0) {
         out += `  <div class="docfiles_empty">${t('docfiles_empty', lang)}</div>\n`;
      } else {
         out += `  <table class="docfiles_table">\n`;
         for (const fname of files) {
            const fpath = path.join(dir, fname);
            let sz = '', mt = '';
            try { const s = await stat(fpath); sz = fmtSize(s.size); mt = fmtDate(s.mtimeMs); } catch {}
            const dlurl = sub ? `./${sub}/${fname}` : `./${fname}`;
            const fenc  = encodeURIComponent(fname);
            const sdenc = encodeURIComponent(sub);
            const delUrl = `/node/files/delete?lang=${lang}&docdir=${encodeURIComponent(docdir)}&subdir=${sdenc}&file=${fenc}&back=${backurl}`;
            const ext    = path.extname(fname).toLowerCase();
            const editBtn = mayEdit && WOPI_TYPES.has(ext)
               ? `<button type="button" class="btn btn-sm" title="${esc(t('docfiles_edit_wopi', lang))}"` +
                 ` onclick="wopiOpen(${JSON.stringify(lang)},${JSON.stringify(docdir)},${JSON.stringify(sub)},${JSON.stringify(fname)})"` +
                 `>&#x270F;</button> `
               : '';
            const delBtn = !mayFiles ? '' : `<button type="button" class="btn btn-sm btn-danger"`
               + ` onclick="if(confirm(${JSON.stringify(esc(fname) + ' ' + t('docfiles_confirm_del', lang)).replace(/"/g, '&quot;')}))postAction('${esc(delUrl)}')">`
               + `${icon('trash-2')}</button>`;
            out += `  <tr>\n`
                 + `    <td class="docfiles_name"><a href="${esc(dlurl)}">${esc(fname)}</a></td>\n`
                 + `    <td class="docfiles_size">${esc(sz)}</td>\n`
                 + `    <td class="docfiles_date">${esc(mt)}</td>\n`
                 + `    <td class="docfiles_actions">${editBtn}${delBtn}</td>\n`
                 + `  </tr>\n`;
         }
         out += `  </table>\n`;
      }

      // Upload form
      if (mayFiles) {
         const togId = `${esc(uid)}_${si}`;
         out += `  <div class="docfiles_uploadtoggle">`
              + `<button type="button" class="btn btn-sm" onclick="var f=document.getElementById('uf_${togId}');`
              + `f.style.display=f.style.display==='none'?'block':'none';">`
              + `${t('docfiles_but_upload', lang)}</button></div>\n`
              + `  <div id="uf_${togId}" class="docfiles_uploadform" style="display:none">\n`
              + `    <form enctype="multipart/form-data" accept-charset="UTF-8" method="post" action="/node/files/upload">\n`
              + `      <input type="hidden" name="lang"   value="${esc(lang)}">\n`
              + `      <input type="hidden" name="docdir" value="${esc(docdir)}">\n`
              + `      <input type="hidden" name="subdir" value="${esc(sub)}">\n`
              + `      <input type="hidden" name="back"   value="${esc(docurl)}">\n`
              + `      <input type="file" name="the_file" multiple>\n`
              + `      <input type="submit" value="${esc(t('docfiles_but_submit', lang))}">\n`
              + `    </form>\n`
              + `  </div>\n`;
      }

      out += `</div>\n`;
   }

   out += `</div>\n`;
   out += `<script>
// Die Editor-Pagetemplates (pt_*_edit.html), auf denen DocFiles läuft, laden
// wiki_helpers.js nicht mit — eigenständige Kopie von postAction(), damit
// der Löschen-Button per POST statt per GET-Navigation läuft (CSRF-Schutz
// via SameSite=Lax).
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
function wopiOpen(lang, docdir, subdir, file) {
   var url = '/node/wopi/open?lang=' + encodeURIComponent(lang)
      + '&docdir=' + encodeURIComponent(docdir)
      + '&subdir=' + encodeURIComponent(subdir)
      + '&file='   + encodeURIComponent(file);
   fetch(url)
      .then(function(r) { return r.json(); })
      .then(function(d) {
         if (d.Result === 'OK') { window.open(d.Records.url, '_blank'); }
         else { alert(d.Message || ${JSON.stringify(t('pf_dlg_error', lang))}); }
      })
      .catch(function(e) { alert('Netzwerkfehler: ' + e); });
}
</script>\n`;
   return out;
}
