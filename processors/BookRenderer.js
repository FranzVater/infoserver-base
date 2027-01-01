/**
 * @desc  Renders a complete book by loading all its items from the database and expanding Variable processors inline.
 * @args  [-id <string>  Book UUID or slug to render.]
 * @example  #[BookRenderer -id my-book-slug]#
 */
import { parseArgs }      from '../lib/parseArgs.js';
import { esc }             from '../lib/formHelper.js';
import { config }          from '../lib/config.js';
import { readToc }         from '../lib/bookToc.js';
import { readFile }        from 'node:fs/promises';
import path                from 'node:path';
import { t, tf }               from '../lib/texts.js';

function applyVariables(html, variables, urlParams) {
   return html.replace(/#\[Variable((?:[^\]]|\](?!#))*)\]#/g, (match, argsStr) => {
      const opts = parseArgs(argsStr, urlParams);
      if (!opts.id) return '';
      return Object.prototype.hasOwnProperty.call(variables, opts.id)
         ? variables[opts.id]
         : (opts.value ?? '');
   });
}

function stripProcessors(html) {
   return html.replace(/#\[(?:[^\]]|\](?!#))*\]#/g, '');
}

function makeAnchor(bookId, itemId) {
   return `book-${bookId}-item-${itemId}`;
}

const CSS = `
<style>
/* Hide page-template sidebars — book content needs the full width */
aside.side, .column.right { display: none !important; }
.book-edit-link {
   position: fixed;
   top: 1rem;
   right: 1rem;
   z-index: 900;
   display: flex;
   gap: 6px;
}
.book-edit-link a,
.book-edit-link a:link,
.book-edit-link a:visited {
   font-size: 0.78rem;
   color: var(--text-3, #888);
   text-decoration: none;
   padding: 3px 9px;
   border: 1px solid var(--border, #ccc);
   border-radius: 4px;
   display: inline-flex;
   align-items: center;
   gap: 4px;
   background: var(--bg-page, #fff);
   box-shadow: 0 1px 4px rgba(0,0,0,0.12);
}
.book-edit-link a:hover {
   background: var(--bg, #f5f2ec);
   color: var(--text-2, #333);
   border-color: var(--border2, #aaa);
   text-decoration: none;
}
@media print { .book-edit-link { display: none !important; } }
.book-layout {
   display: flex;
   gap: 1.5rem;
   align-items: flex-start;
}
.book-sidenav {
   position: sticky;
   top: 0.75rem;
   width: 220px;
   flex-shrink: 0;
   max-height: calc(100vh - 1.5rem);
   overflow-y: auto;
   background: var(--accent-xl, #eef2ee);
   border-radius: 6px;
   padding: 0.75rem 1rem;
   line-height: 1.5;
   scrollbar-width: thin;
}
.book-sidenav h2 {
   font-size: 0.85em;
   margin: 0 0 0.5rem 0;
   color: var(--accent, #1a3a2e);
   text-transform: uppercase;
   letter-spacing: 0.04em;
}
.book-sidenav ol {
   margin: 0;
   padding: 0;
   list-style: none;
}
.book-sidenav li { margin: 2px 0; }
.book-sidenav a {
   display: block;
   color: var(--accent, #1a3a2e);
   text-decoration: none;
   padding: 1px 4px;
   border-radius: 3px;
   white-space: nowrap;
   overflow: hidden;
   text-overflow: ellipsis;
}
.book-sidenav a:hover { background: var(--accent-l, #c8d8c8); }
.book-sidenav a.bk-active {
   background: var(--accent, #1a3a2e);
   color: #fff;
   font-weight: 600;
}
.book-sidenav .bk-part-link {
   font-weight: 700;
   margin-top: 0.5rem;
   color: var(--accent, #1a3a2e);
   font-size: 0.8em;
   text-transform: uppercase;
   letter-spacing: 0.05em;
   pointer-events: none;
   padding: 1px 4px;
}
.book-sidenav .bk-ch-link { padding-left: 12px; }
.book-sidenav .bk-ch3-link { padding-left: 22px; font-size: 0.85em; }
.book-content { flex: 1; min-width: 0; }
.book-title { margin-top: 0; }
.book-part { margin-top: 3rem; }
.book-part-title {
   border-top: 3px solid var(--accent, #1a3a2e);
   border-bottom: 1px solid var(--accent-l, #c8d8c8);
   padding: 0.5rem 0.75rem 0.4rem;
   margin-bottom: 0;
   color: var(--accent, #1a3a2e);
   font-size: 0.85em;
   font-weight: 700;
   text-transform: uppercase;
   letter-spacing: 0.08em;
   background: var(--accent-xl, #eef2ee);
}
.book-chapter { margin-top: 1.5rem; }
.book-chapter-title { color: var(--accent, #1a3a2e); }
@media (max-width: 700px) {
   .book-layout { flex-direction: column; }
   .book-sidenav { position: relative; width: auto; max-height: 200px; top: 0; }
}
@media print {
   /* Layout: Sitenav ausblenden, volle Seitenbreite nutzen */
   .book-sidenav { display: none !important; }
   .book-layout   { display: block; width: 100%; }
   .book-content  { width: 100%; max-width: 630px; }
   /* Seitenränder und Breite auf Druckseite begrenzen */
   header, footer, aside, nav { display: none !important; }
   body, main, section.content { width: 100% !important; max-width: none !important;
      margin: 0 !important; padding: 0 !important; float: none !important; }
   /* Cover: außerhalb des Flex-Layouts — position:relative enthält absolute Kinder
      (logo/booktitle/publisher aus book_print.css); height:250mm füllt die Seite */
   .book-cover   { display: block; position: relative; height: 250mm;
                   page-break-after: always; break-after: page; }
   /* Abschnittstitel starten eine neue Seite; das erste Kapitel danach beginnt
      auf derselben Seite (kein zweiter Umbruch) */
   .book-part         { break-before: page; page-break-before: always;
                        page-break-after: avoid; break-after: avoid; }
   .book-part + .book-chapter { break-before: avoid; page-break-before: avoid; }
   /* Erstes Element nach Cover: kein Extraumbruch */
   .book-first        { break-before: avoid !important; page-break-before: avoid !important; }
   /* Alle anderen Kapitel starten auf neuer Seite */
   .book-chapter      { break-before: page; page-break-before: always; }
   /* Abstände reduzieren */
   .book-part    { margin-top: 0; padding: 0.3rem 0.5rem 0.2rem; font-size: 0.9em; }
   .book-chapter { margin-top: 0.4rem; }
   h1, h2, h3, h4 { margin-top: 0.5em; margin-bottom: 0.25em; }
   p { margin-top: 0.25em; margin-bottom: 0.25em; }
}
</style>
`;

const JS = (anchors, editorMap, bookAdminUrl) => `
<script>
(function(){
   var anchors      = ${JSON.stringify(anchors)};
   var editorMap    = ${JSON.stringify(editorMap)};
   var bookAdminUrl = ${JSON.stringify(bookAdminUrl)};
   var links        = {};
   anchors.forEach(function(a){ links[a] = document.querySelector('.book-sidenav a[href="#'+a+'"]'); });
   var editBtn = document.getElementById('book-float-edit');

   var current = null;
   function activate(id) {
      if (id === current) return;
      if (current && links[current]) links[current].classList.remove('bk-active');
      current = id;
      if (current && links[current]) {
         links[current].classList.add('bk-active');
         var nav = document.querySelector('.book-sidenav');
         var lk  = links[current];
         if (nav && lk) {
            var navRect = nav.getBoundingClientRect();
            var lkRect  = lk.getBoundingClientRect();
            if (lkRect.top < navRect.top + 20)       nav.scrollTop -= (navRect.top - lkRect.top + 20);
            else if (lkRect.bottom > navRect.bottom - 20) nav.scrollTop += (lkRect.bottom - navRect.bottom + 20);
         }
      }
      if (editBtn) {
         editBtn.href = (current && editorMap[current]) ? editorMap[current] : bookAdminUrl;
      }
   }

   var sections = anchors.map(function(a){ return document.getElementById(a); }).filter(Boolean);
   function onScroll() {
      var y = window.scrollY + 80;
      var found = null;
      for (var i = sections.length - 1; i >= 0; i--) {
         if (sections[i] && sections[i].offsetTop <= y) { found = anchors[i]; break; }
      }
      activate(found || (anchors.length ? anchors[0] : null));
   }
   window.addEventListener('scroll', onScroll, {passive: true});
   onScroll();
})();
</script>
`;

export default async function BookRenderer(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const opts = parseArgs(argsStr, urlP);
   const lang = ctx.lang ?? 'de';

   const slug = opts.book ?? urlP.book ?? '';
   if (!slug) return `<div class="error">BookRenderer: ${t('bookr_no_book', lang)}</div>`;

   // Structure lives in <book docdir>/_toc.txt
   const book = await readToc(lang, slug);
   if (!book) return `<div class="error">${esc(tf('bookr_not_found', lang, { slug }))}</div>`;
   const items = book.items.map((it, idx) => ({
      id: idx, doc_path: it.docdir, file: it.file || '_wiki.html', headline: it.headline, level: it.level, disabled: it.disabled,
   }));
   book.id = book.slug;   // anchor prefix

   if (!items.length) {
      const addChapterLink = (ctx.permissions & 6)
         ? `<div style="margin-top:0.75em;"><a class="btn btn-primary" href="/coop/works/${lang}/wikipage/portal.admin.books/items.html?book=${encodeURIComponent(book.slug)}" target="is-book-edit">`
           + `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`
           + ` ${t('bookr_add_chapter', lang)}</a></div>`
         : '';
      return `<div class="info">${esc(tf('bookr_empty', lang, { title: book.title ?? slug }))}${addChapterLink}</div>`;
   }

   // Read cover file from the calling document's directory
   const coverAnchor = `book-${book.id}-cover`;
   let coverHtml = '';
   try {
      const coverPath = path.join(config.workbase, lang, ctx.docdir ?? '', '_cover.html');
      coverHtml = await readFile(coverPath, 'utf8');
      coverHtml = applyVariables(coverHtml, ctx.variables ?? {}, ctx.params ?? {});
      coverHtml = stripProcessors(coverHtml);
   } catch { /* no cover — that's fine */ }

   // Read all chapter files
   const chapters = [];
   for (const item of items) {
      if (item.disabled) continue;   // switched off with [off] in _toc.txt
      const docPath  = (item.doc_path ?? '').trim();
      const fileName = item.file ?? '_wiki.html';
      let html = '';
      let missing = false;
      if (docPath) {
         const parts    = docPath.replace(/^works\/[^/]+\//, '');
         const filePath = path.join(config.workbase, lang, parts, fileName);
         try {
            html = await readFile(filePath, 'utf8');
            html = applyVariables(html, ctx.variables ?? {}, ctx.params ?? {});
            html = stripProcessors(html);
         } catch {
            // e.g. book copied to an instance that lacks this doc: skip, flag in the nav
            missing = true;
         }
      }
      // No headline given: take the page's own first heading
      let headline = item.headline ?? '';
      if (!headline && html) {
         const hm = html.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);
         if (hm) headline = hm[1].replace(/<[^>]*>/g, '').trim();
      }
      chapters.push({
         id:          item.id,
         missing,
         headline,
         level:       item.level    ?? 1,
         headingOnly: !docPath,
         docPath,
         file:        fileName,
         html,
      });
   }

   // Build sticky sidenav
   const anchors = [
      ...(coverHtml ? [coverAnchor] : []),
      ...chapters.filter(ch => ch.headline && !ch.missing).map(ch => makeAnchor(book.id, ch.id)),
   ];
   let nav = `<nav class="book-sidenav"><h2>${t('bookr_contents', lang)}</h2><ol>\n`;
   if (coverHtml) {
      nav += `<li><a href="#${coverAnchor}" class="bk-ch-link">${esc(book.title ?? book.slug)}</a></li>\n`;
   }
   for (const ch of chapters) {
      if (!ch.headline) continue;
      const anchor = makeAnchor(book.id, ch.id);
      if (ch.missing) {
         nav += `<li><span class="bk-part-link" title="${esc(t('bookr_chapter_missing', lang))}: ${esc(ch.docPath)}/${esc(ch.file)}">${esc(ch.headline)} &#9888;</span></li>\n`;
      } else if (ch.headingOnly) {
         nav += `<li><span class="bk-part-link">${esc(ch.headline)}</span></li>\n`;
      } else {
         const cls = ch.level === 3 ? 'bk-ch3-link' : 'bk-ch-link';
         nav += `<li><a href="#${anchor}" class="${cls}">${esc(ch.headline)}</a></li>\n`;
      }
   }
   nav += '</ol></nav>\n';

   const bookAdminUrl = `/coop/works/${lang}/wikipage/portal.admin.books/items.html?book=${encodeURIComponent(book.slug)}`;

   // anchor → ACE-editor URL for chapters that have a file
   const editorMap = {};
   if (coverHtml && ctx.docdir) {
      editorMap[coverAnchor] = `/coop/works/${lang}/wikipage/${ctx.docdir}/_cover.html?editor=ace&pagetemplate=pt_wiki_1&skin=skin.site`;
   }
   for (const ch of chapters) {
      if (!ch.headingOnly && !ch.missing) {
         const anchor = makeAnchor(book.id, ch.id);
         const parts  = ch.docPath.replace(/^works\/[^/]+\//, '');
         editorMap[anchor] = `/coop/works/${lang}/wikipage/${parts}/${ch.file}?editor=ace&pagetemplate=pt_wiki_1&skin=skin.site`;
      }
   }

   // Floating edit button for users with write access (href updated by scroll JS)
   const editBtn = (ctx.permissions & 6)
      ? `<a id="book-float-edit" href="${bookAdminUrl}" target="is-book-edit" title="${esc(t('table_edit', lang))}">`
        + `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`
        + ` ${t('table_edit', lang)}</a>`
      : '';

   // PDF download via wkhtmltopdf (server-side, better pagination/headers than browser print)
   const pdfBtn = ctx.docdir
      ? `<a href="/node/pdf/export?lang=${encodeURIComponent(lang)}&docdir=${encodeURIComponent(ctx.docdir)}&docfile=${encodeURIComponent(ctx.docfile ?? '_wiki.html')}" title="${esc(t('bookr_pdf', lang))}">`
        + `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 15h6"/><path d="M9 11h6"/></svg>`
        + ` PDF</a>`
      : '';

   // Book's own files (book page, structure) in the ACE editor
   const fileBtns = (ctx.permissions & 6) && ctx.docdir
      ? ['_wiki.html', '_toc.txt'].map(f =>
           `<a href="/coop/works/${lang}/wikipage/${ctx.docdir}/${f}?editor=ace&pagetemplate=pt_wiki_1&skin=skin.site" target="edit0" title="${esc(tf('bookr_edit_file', lang, { file: f }))}">${f}</a>`).join('')
      : '';

   const editLink = (editBtn || pdfBtn)
      ? `<div class="book-edit-link">${editBtn}${fileBtns}${pdfBtn}</div>\n`
      : '';

   // Cover: rendered before the flex layout so page-break-after works reliably in all browsers
   let coverSection = '';
   if (coverHtml) {
      coverSection = `<section class="book-cover" id="${coverAnchor}">\n${coverHtml}\n</section>\n`;
   }

   // Build body (chapters only, no cover inside the layout)
   let body = `<div class="book-content">\n`;
   body += editLink;
   if (!coverHtml) {
      body += `<h1 class="book-title">${esc(book.title ?? book.slug)}</h1>\n`;
      if (book.descr) body += `<p class="book-descr">${esc(book.descr)}</p>\n`;
   }

   let firstItem = true;
   for (const ch of chapters) {
      if (ch.missing) continue;
      const anchor    = makeAnchor(book.id, ch.id);
      const tag       = ch.level === 1 ? 'h2' : (ch.level === 2 ? 'h3' : 'h4');
      const firstCls  = firstItem ? ' book-first' : '';
      firstItem = false;
      if (ch.headingOnly) {
         body += `<div class="book-part${firstCls}" id="${anchor}">\n`;
         if (ch.headline) body += `<${tag} class="book-part-title">${esc(ch.headline)}</${tag}>\n`;
         body += `</div>\n`;
      } else {
         body += `<section class="book-chapter${firstCls}" id="${anchor}">\n`;
         body += ch.html + '\n</section>\n';
      }
   }
   body += `</div>\n`;

   const printTitle = (book.title ?? book.slug).replace(/'/g, "\\'");
   const pageFooterCSS = `<style>@media print{@page{margin-bottom:18mm}@page{@bottom-center{content:'${printTitle}  \\B7  Seite ' counter(page);font-size:8pt;color:#888;border-top:.5pt solid #ccc;padding-top:4pt;font-family:arial,sans-serif}}}</style>\n`;

   return CSS
      + pageFooterCSS
      + coverSection
      + `<div class="book-layout">\n`
      + nav
      + body
      + `</div>\n`
      + JS(anchors, editorMap, bookAdminUrl);
}
