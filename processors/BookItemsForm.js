/**
 * @desc  Manages the chapter/item list for a book, with add, edit, reorder, and delete actions.
 * @args  [-backto <url>  Return URL after save (default: _wiki.html).]
 * @example  #[BookItemsForm -backto _wiki.html]#
 */
import { parseArgs }                      from '../lib/parseArgs.js';
import { readToc, writeToc, normalizeDocdir, bookSlugFromParams } from '../lib/bookToc.js';
import { esc, resolveRedirect, postOnClick, ICON_PENCIL, icon } from '../lib/formHelper.js';
import { readdir, writeFile, chmod }      from 'node:fs/promises';
import path                               from 'node:path';
import { config }                         from '../lib/config.js';
import { ensureLocalDoc }                 from '../lib/localDoc.js';
import { t, tf }               from '../lib/texts.js';

// Sanitize a user-supplied filename: letters/digits/._- only, must end in .html.
function sanitizeHtmlFilename(name) {
   let f = String(name ?? '').trim().replace(/[^a-zA-Z0-9._-]/g, '_');
   f = f.replace(/^\.+/, '');
   if (!f) return '';
   if (!/\.html?$/i.test(f)) f += '.html';
   return f;
}

function editorHref(lang, docdir, file) {
   if (!docdir) return '';
   const f = file || '_wiki.html';
   return `/coop/works/${lang}/wikipage/${docdir}/${f}?editor=ace&pagetemplate=pt_wiki_1&skin=skin.site`;
}

export default async function BookItemsForm(ctx, argsStr) {
   const urlP   = ctx.params ?? {};
   const opts   = parseArgs(argsStr, urlP);
   const lang   = ctx.lang ?? 'de';
   const backto = opts.backto ?? urlP.backto ?? '_wiki.html';
   const action = urlP.action ?? '';
   const slug   = await bookSlugFromParams(urlP);

   const book = await readToc(lang, slug);
   if (!book) return `<div class="error">${t('bookitems_not_found', lang)}</div>`;

   // Seiten, die bereits im Buch-Verzeichnis selbst liegen (Konvention: Docdir == Slug) —
   // für den Normalfall "eigene Seite" muss der Autor so keinen Dokument-Pfad kennen.
   async function listOwnFiles() {
      try {
         const entries = await readdir(path.join(config.workbase, lang, book.slug), { withFileTypes: true });
         return entries
            .filter(e => e.isFile()
               && /\.html?$/i.test(e.name)
               && !/^_(book|cover|index|wiki)\.html$/i.test(e.name)
               && !/\.bak$|~$|^\./.test(e.name))
            .map(e => e.name)
            .sort((a, b) => a.localeCompare(b));
      } catch { return []; /* Buch-Verzeichnis (noch) nicht vorhanden */ }
   }
   let ownFiles = await listOwnFiles();

   // Kapitel werden über ihre Position (idx) angesprochen
   const idx = parseInt(urlP.idx ?? '', 10);
   const hasIdx = Number.isInteger(idx) && idx >= 0 && idx < book.items.length;
   let changed = false;

   // --- actions ---

   let addError = '';

   if (action === 'addItem') {
      // "own": Datei liegt im Buch-Verzeichnis selbst — Pfad muss der Autor
      // nicht kennen. Entweder eine vorhandene Seite auswählen oder eine neue
      // per Dateiname anlegen (wird dabei mit Platzhaltertext erzeugt).
      // "other": bestehendes Freitext-Feld für Kapitel aus anderen Dokumenten.
      const isOwn  = String(urlP.chapter_mode ?? 'own') !== 'other';
      const headline = String(urlP.headline ?? '').trim();
      let docdir, file;

      if (isOwn) {
         docdir = book.slug;
         const newFile = sanitizeHtmlFilename(urlP.own_file_new);
         if (newFile) {
            if (ownFiles.includes(newFile)) {
               addError = tf('bookitems_page_exists', lang, { file: newFile });
            } else {
               const filePath = path.join(config.workbase, lang, book.slug, newFile);
               const title    = headline || newFile.replace(/\.html?$/i, '');
               await ensureLocalDoc(lang, book.slug);
               await writeFile(filePath, `<h2>${esc(title)}</h2>\n<p>${t('bookitems_new_page_text', lang)}</p>\n`, 'utf8');
               await chmod(filePath, 0o664);
               ownFiles = await listOwnFiles();
               file = newFile;
            }
         } else {
            file = String(urlP.own_file ?? '').trim();
            if (!file) addError = t('bookitems_select_page', lang);
         }
      } else {
         docdir = normalizeDocdir(urlP.doc_path);
         file   = String(urlP.file ?? '_wiki.html').trim() || '_wiki.html';
         if (!docdir) addError = t('bookitems_need_docpath', lang);
      }

      if (!addError && docdir && file) {
         book.items.push({ docdir, file, headline, level: parseInt(urlP.level ?? '1', 10) || 1 });
         changed = true;
      }
   }

   if (action === 'updateItem' && hasIdx) {
      const docdir = normalizeDocdir(urlP.doc_path);
      book.items[idx] = {
         ...(book.items[idx].disabled && { disabled: true }),
         docdir,
         file:     docdir ? (String(urlP.file ?? '_wiki.html').trim() || '_wiki.html') : '',
         headline: String(urlP.headline ?? '').trim(),
         level:    parseInt(urlP.level ?? '1', 10) || 1,
      };
      changed = true;
   }

   if (action === 'toggleItem' && hasIdx && book.items[idx]) {
      book.items[idx].disabled = !book.items[idx].disabled;
      changed = true;
   }

   if (action === 'deleteItem' && hasIdx) {
      book.items.splice(idx, 1);
      changed = true;
   }

   if (action === 'moveUp' && hasIdx && idx > 0) {
      [book.items[idx - 1], book.items[idx]] = [book.items[idx], book.items[idx - 1]];
      changed = true;
   }

   if (action === 'moveDown' && hasIdx && idx < book.items.length - 1) {
      [book.items[idx + 1], book.items[idx]] = [book.items[idx], book.items[idx + 1]];
      changed = true;
   }

   if (changed) await writeToc(lang, book.slug, book);

   // --- read current items ---
   const items = book.items;
   const base = `items.html?book=${encodeURIComponent(book.slug)}`;

   let out = `<h4>${t('book_col_chapters', lang)}: "${esc(book.title ?? book.slug)}"</h4>\n`;
   if (addError) out += `<div class="form_label_undef">${esc(addError)}</div>\n`;

   // Existing items table
   if (items.length) {
      out += `<table class="table_fine">\n`
           + `<tr><th>#</th><th>${t('bookitems_col_doc', lang)}</th><th>${t('bookitems_col_file', lang)}</th><th>${t('bookitems_col_headline', lang)}</th><th>${t('bookitems_col_level', lang)}</th><th></th></tr>\n`;
      for (const [i, item] of items.entries()) {
         const editId = `edit-${i}`;
         const off = item.disabled;
         out += `<tr${off ? ' style="opacity:.5"' : ''}>`
              + `<td>${i + 1}</td>`
              + `<td><code>${esc(item.docdir ?? '')}</code></td>`
              + `<td><code>${esc(item.file ?? '_wiki.html')}</code></td>`
              + `<td>${esc(item.headline ?? '')}</td>`
              + `<td>${esc(String(item.level ?? 1))}</td>`
              + `<td style="white-space:nowrap">`
              + (i > 0               ? `<a href="${base}&action=moveUp&idx=${i}" onclick="${postOnClick()}" title="${esc(t('bookitems_up', lang))}">${icon('chevron-up')}</a> ` : '  ')
              + (i < items.length-1  ? `<a href="${base}&action=moveDown&idx=${i}" onclick="${postOnClick()}" title="${esc(t('bookitems_down', lang))}">${icon('chevron-down')}</a> ` : '  ')
              + `<a href="${base}&action=toggleItem&idx=${i}" onclick="${postOnClick()}" title="${esc(off ? t('bookitems_enable', lang) : t('bookitems_disable', lang))}">${off ? '○' : '●'}</a> `
              + `<button type="button" class="btn btn-sm" onclick="toggleEdit('${esc(editId)}')" title="${esc(t('table_edit', lang))}">${ICON_PENCIL}</button> `
              + (item.docdir ? `<a href="${esc(editorHref(lang, item.docdir, item.file))}" target="edit0" title="${esc(t('bookitems_edit_file', lang))}">${icon('file-pen-line')}</a> ` : '')
              + `<a href="${base}&action=deleteItem&idx=${i}" `
              +   `onclick="${postOnClick(t('bookitems_confirm_remove', lang))}" title="${esc(t('bookitems_remove', lang))}" style="color:var(--danger)">${icon('x')}</a>`
              + `</td></tr>\n`
              // Inline edit row
              + `<tr id="${esc(editId)}" style="display:none;background:var(--accent-xl,#f0f4f0)">`
              + `<td colspan="6"><form method="post" action="${base}&action=updateItem&idx=${i}" accept-charset="UTF-8" style="display:flex;gap:8px;flex-wrap:wrap;padding:6px">`
              + `<input name="doc_path" value="${esc(item.docdir ?? '')}"  placeholder="dokument.name" style="flex:2;min-width:200px">`
              + `<input name="file"     value="${esc(item.file     ?? '_wiki.html')}" placeholder="_wiki.html"   style="flex:1;min-width:120px">`
              + `<input name="headline" value="${esc(item.headline ?? '')}"  placeholder="${esc(t('bookitems_headline_placeholder', lang))}"     style="flex:2;min-width:150px">`
              + `<select name="level" style="flex:0 0 80px">`
              + [1,2,3].map(n => `<option value="${n}"${n===item.level?' selected':''}>${n}</option>`).join('')
              + `</select>`
              + `<button type="submit" class="btn btn-sm btn-primary">OK</button>`
              + `</form></td></tr>\n`;
      }
      out += `</table>\n`;
   } else {
      out += `<p class="text-muted">${t('bookitems_none', lang)}</p>\n`;
   }

   // Add new item form
   const ownFieldHtml = (ownFiles.length
      ? `<label style="font-size:0.85em">${t('bookitems_existing_page', lang)}</label><br>`
        + `<select name="own_file" style="width:260px">`
        + `<option value="">${t('bookitems_none_below', lang)}</option>`
        + ownFiles.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join('')
        + `</select><br>`
      : `<span class="text-muted">(${t('bookitems_no_pages', lang)})</span><br>`)
      + `<label style="font-size:0.85em">${t('bookitems_or_new', lang)}</label><br>`
      + `<input name="own_file_new" placeholder="${esc(t('bookitems_new_placeholder', lang))}" style="width:260px">`;

   // Files of the book's own doc directory (cover, book page, structure)
   out += `<h5 style="margin-top:1.5em">${t('bookitems_files', lang)}</h5>\n<ul>\n`;
   for (const [f, label] of [['_cover.html', t('bookitems_cover', lang)], ['_wiki.html', t('bookitems_bookpage', lang)], ['_toc.txt', t('bookitems_structure', lang)]]) {
      out += `<li><a href="${esc(editorHref(lang, book.slug, f))}" target="edit0">${icon('file-pen-line')} <code>${esc(f)}</code></a> – ${label}</li>\n`;
   }
   out += `</ul>\n`;

   out += `<h5 style="margin-top:1.5em">${t('bookr_add_chapter', lang)}</h5>\n`
        + `<form method="post" action="${base}&action=addItem" accept-charset="UTF-8">\n`
        + `<div style="margin-bottom:8px">`
        + `<label><input type="radio" name="chapter_mode" value="own" checked onchange="toggleChapterMode('own')"> ${t('bookitems_mode_own', lang)}</label>`
        + `&nbsp;&nbsp;`
        + `<label><input type="radio" name="chapter_mode" value="other" onchange="toggleChapterMode('other')"> ${t('bookitems_mode_other', lang)}</label>`
        + `</div>\n`
        + `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">\n`
        + `<div id="chapter-own-fields">${ownFieldHtml}</div>\n`
        + `<div id="chapter-other-fields" style="display:none">`
        + `<label style="font-size:0.85em">${t('bookitems_docpath', lang)}</label><br>`
        + `<input name="doc_path" placeholder="dokument.name" style="width:260px"><br>`
        + `<label style="font-size:0.85em">${t('bookitems_col_file', lang)}</label><br>`
        + `<input name="file" value="_wiki.html" placeholder="_wiki.html" style="width:130px"></div>\n`
        + `<div><label style="font-size:0.85em">${t('bookitems_headline_toc', lang)}</label><br>`
        + `<input name="headline" placeholder="${esc(t('bookitems_optional', lang))}" style="width:200px"></div>\n`
        + `<div><label style="font-size:0.85em">${t('bookitems_col_level', lang)}</label><br>`
        + `<select name="level" style="width:70px">`
        + `<option value="1" selected>1</option><option value="2">2</option><option value="3">3</option>`
        + `</select></div>\n`
        + `<div><button type="submit" class="btn btn-primary">${t('bookitems_add', lang)}</button></div>\n`
        + `</div>\n`
        + `</form>\n`;

   out += `<script>\n`
        + `function toggleEdit(id){var r=document.getElementById(id);r.style.display=r.style.display==='none'?'':'none';}\n`
        + `function toggleChapterMode(mode){\n`
        + `   document.getElementById('chapter-own-fields').style.display   = mode==='own'   ? '' : 'none';\n`
        + `   document.getElementById('chapter-other-fields').style.display = mode==='other' ? '' : 'none';\n`
        + `}\n`
        + `</script>\n`;

   return out;
}
