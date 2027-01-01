/**
 * @desc  Create/edit form for a book (slug = doc directory name, title, description); the structure is stored in <slug>/_toc.txt.
 * @args  [-backto <url>  Return URL after save (default: _wiki.html).]
 * @example  #[BookEditForm -backto _wiki.html]#
 */
import { parseArgs }                               from '../lib/parseArgs.js';
import { esc, makeRow, makeHelpGetter, resolveRedirect } from '../lib/formHelper.js';
import { t, tf } from '../lib/texts.js';
import { readToc, writeToc, validSlug, tocPath, bookSlugFromParams } from '../lib/bookToc.js';
import { config }                                 from '../lib/config.js';
import { ensureLocalDoc }                         from '../lib/localDoc.js';
import { stat, writeFile, unlink, chmod }         from 'node:fs/promises';
import path                                       from 'node:path';

const COLS = ['slug', 'title', 'descr'];

export default async function BookEditForm(ctx, argsStr) {
   const urlP  = ctx.params ?? {};
   const opts  = parseArgs(argsStr, urlP);
   const lang  = ctx.lang ?? 'de';
   const backto = opts.backto ?? urlP.backto ?? '_wiki.html';

   let action = urlP.action ?? 'editBook';
   const filled = urlP.filled === '1';

   // Load the book from its _toc.txt
   let book = null;
   const slug = await bookSlugFromParams(urlP);
   if (slug && action !== 'newBook') {
      book = await readToc(lang, slug);
      if (!book) action = 'newBook';
   } else if (!slug && action !== 'createBook') {
      action = 'newBook';
   }

   // deleteBook: removes only the structure file, the pages stay
   if (action === 'deleteBook') {
      if (book) {
         await ensureLocalDoc(lang, slug);
         await unlink(tocPath(lang, slug)).catch(() => {});
      }
      ctx.redirect = resolveRedirect(ctx, backto);
      return '';
   }

   // Build formdata
   const fd = {};
   if (action === 'newBook') {
      for (const c of COLS) fd[c] = '';
   } else if (action === 'editBook') {
      fd.slug = slug; fd.title = book.title; fd.descr = book.descr;
   } else if (action === 'createBook' || action === 'updateBook') {
      for (const c of COLS) fd[c] = String(urlP[c] ?? '');
      if (action === 'updateBook') fd.slug = slug;
   }

   const miss = {};
   let missing = false;
   if ((action === 'createBook' || action === 'updateBook') && filled) {
      for (const f of ['slug', 'title']) {
         if (!fd[f].trim()) { miss[f] = true; missing = true; }
      }
   }

   // createBook: the doc directory must exist (create it as a normal doc first)
   if (action === 'createBook' && filled && !missing) {
      fd.slug = fd.slug.trim();
      if (!validSlug(fd.slug))
         return `<div class="error">${esc(tf('bookedit_bad_slug', lang, { slug: fd.slug }))}</div>`;
      const dir = path.join(config.workbase, lang, fd.slug);
      const isDir = await stat(dir).then(s => s.isDirectory()).catch(() => false);
      if (!isDir)
         return `<div class="error">${esc(tf('bookedit_no_dir', lang, { slug: fd.slug }))}</div>`;
      if (await readToc(lang, fd.slug))
         return `<div class="error">${esc(tf('bookedit_is_book', lang, { slug: fd.slug }))}</div>`;
      await writeToc(lang, fd.slug, { title: fd.title.trim(), descr: fd.descr.trim(), items: [] });
      const wiki = path.join(dir, '_wiki.html');
      if (!(await stat(wiki).catch(() => null))) {
         await writeFile(wiki, `<h2>#[DocTitle]#</h2>\n\n#[BookRenderer -book "${fd.slug}"]#\n`, 'utf8');
         await chmod(wiki, 0o664);
      }
      ctx.redirect = resolveRedirect(ctx, backto);
      return '';
   }

   // updateBook
   if (action === 'updateBook' && filled && !missing) {
      await writeToc(lang, slug, { ...book, title: fd.title.trim(), descr: fd.descr.trim() });
      ctx.redirect = resolveRedirect(ctx, backto);
      return '';
   }

   const nextaction = (action === 'newBook') ? 'createBook' : 'updateBook';
   const isNew = action === 'newBook';
   const formSlug = isNew ? '' : slug;
   const help = makeHelpGetter('book', lang);

   let out = `<h4>${isNew ? t('bookedit_new', lang) : t('bookedit_edit', lang)}</h4>\n`;
   if (filled && missing) out += `<div class="form_label_undef">${t('form_fill_required', lang)}</div>\n`;

   out += `<form action="edit.html?book=${encodeURIComponent(formSlug)}&action=${nextaction}&backto=${encodeURIComponent(backto)}" method="post" accept-charset="UTF-8">\n`
        + `<div style="margin-left:10px">\n`
        + `<input name="filled" type="hidden" value="1">\n`
        + `<table border="0" cellspacing="0" cellpadding="0">\n`
        + `<tr><td colspan="2">${t('form_mustfill', lang)}</td></tr>\n`;

   out += makeRow({ datasym: 'slug',      label: t('bookedit_field_slug', lang), mandatory: true,  editable: isNew, type: 'text', value: fd.slug,      missing: miss.slug, helptext: help('slug') });
   out += makeRow({ datasym: 'title',     label: t('ui_col_title', lang),            mandatory: true,  editable: true, type: 'text', value: fd.title,     missing: miss.title, helptext: help('title') });
   out += makeRow({ datasym: 'descr',     label: t('ui_col_descr', lang),     mandatory: false, editable: true, type: 'text', value: fd.descr,     helptext: help('descr') });

   out += `<tr><td></td><td><div class="form_in">\n`
        + `<input type="submit" value="${esc(t('ui_save', lang))}">\n`
        + `<input type="reset" value="${esc(t('but_reset', lang))}">\n`;
   if (!isNew) {
      out += `<button type="button" id="remove_book" class="btn btn-danger">${t('bookedit_delete', lang)}</button>\n`;
   }
   out += `</div></td></tr>\n</table>\n</div>\n</form>\n`;

   if (!isNew) {
      out += `<div id="dialog" style="display:none" title="${esc(t('ui_caution', lang))}">\n`
           + `<p>${tf('bookedit_confirm_delete', lang, { title: `<strong>"${esc(fd.title)}"</strong>` })}</p>`
           + `<p>${t('bookedit_delete_note', lang)}</p>\n`
           + `<form id="delete_book_form" action="edit.html" method="post" accept-charset="UTF-8">\n`
           + `<input name="book" type="hidden" value="${esc(slug)}">\n`
           + `<input name="action" type="hidden" value="deleteBook">\n`
           + `<input name="backto" type="hidden" value="${esc(backto)}">\n`
           + `</form>\n</div>\n`;
      out += `<script>
$(function(){
   var dlg = $('#dialog').dialog({
      autoOpen: false, resizable: false, modal: true,
      buttons: {
         '${t('person_confirm_delete_yes', lang)}': function(){ document.getElementById('delete_book_form').submit(); },
         '${t('but_cancel',               lang)}':         function(){ $(this).dialog('close'); }
      }
   });
   $('#remove_book').on('click', function(){ dlg.dialog('open'); });
});
</script>\n`;
   }

   return out;
}
