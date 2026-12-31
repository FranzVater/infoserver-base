// Hinweis für Docs ohne (oder mit leerer) Startseite _wiki.html.
// Typisch für skin.* und site: der Ordner enthält Vorlagen, Bilder oder
// andere Seiten, aber keine _wiki.html. Ohne Hinweis sähe das so aus, als
// gäbe es das Dokument gar nicht.

import { readdir, stat } from 'fs/promises';
import path from 'path';
import { esc }    from './formHelper.js';
import { config } from './config.js';
import { t }      from './texts.js';

const MAX_ENTRIES = 40;

// Dateinamen kommen u.a. aus Uploads; der Hinweis läuft durch expandCommands,
// darum auch '[' maskieren, damit ein Name wie "#[X]#" kein Prozessoraufruf wird.
const escName = s => esc(s).replace(/\[/g, '&#91;');

// true, wenn der Inhalt nichts Sichtbares enthält: keine Prozessoraufrufe,
// nach Entfernen von Kommentaren, Tags und &nbsp; nur Leerraum.
export function isBlankContent(raw) {
   const s = String(raw ?? '');
   if (s.includes('#[')) return false;
   return s.replace(/<!--[\s\S]*?-->/g, '')
           .replace(/<[^>]*>/g, '')
           .replace(/&nbsp;|&#160;/g, '')
           .trim() === '';
}

// HTML des Hinweises oder null, wenn der Doc-Ordner leer ist bzw. fehlt.
// opts.canEdit:      darf Startseite und Dateien bearbeiten
// opts.editHref:     Link in den Editor (Startseite anlegen, Dateien verwalten)
// opts.pageHref(f):  Link auf eine enthaltene HTML-Seite
export async function emptyDocNotice(ctx, { canEdit = false, editHref = '', pageHref } = {}) {
   const lang   = ctx.lang ?? 'de';
   const docdir = ctx.docdir ?? '';
   const docRoot = path.join(config.workbase, lang, docdir);

   let entries;
   try { entries = await readdir(docRoot, { withFileTypes: true }); }
   catch { return null; }

   const dirs = [], files = [];
   for (const e of entries) {
      if (/^[._]|\.bak$|~$/.test(e.name)) continue;
      let isDir = e.isDirectory();
      if (e.isSymbolicLink()) isDir = await stat(path.join(docRoot, e.name)).then(s => s.isDirectory(), () => false);
      (isDir ? dirs : files).push(e.name);
   }
   if (!dirs.length && !files.length) return null;
   dirs.sort((a, b) => a.localeCompare(b));
   files.sort((a, b) => a.localeCompare(b));

   const items = [
      ...dirs.map(d => `<li class="doc-notice-dir">${escName(d)}/</li>`),
      ...files.map(f => /\.html?$/i.test(f) && pageHref
         ? `<li><a href="${esc(pageHref(encodeURIComponent(f)))}">${escName(f)}</a></li>`
         : `<li>${escName(f)}</li>`),
   ];
   const more = items.length > MAX_ENTRIES
      ? `<li class="doc-notice-more">${esc(t('doc_nowiki_more', lang, '… und {n} weitere').replace('{n}', items.length - MAX_ENTRIES))}</li>`
      : '';

   const actions = [];
   if (canEdit && editHref)
      actions.push(`<a class="btn btn-sm" href="${esc(editHref)}">${esc(t('doc_nowiki_edit', lang, 'Startseite anlegen und Dateien verwalten'))}</a>`);
   if (/^skin\./.test(docdir) && ctx.session?.privileges?.includes('admin_page_templates'))
      actions.push(`<a class="btn btn-sm" href="/coop/works/${esc(lang)}/wikipage/portal.admin.pagetemplates/edit.html?skin=${encodeURIComponent(docdir)}&amp;backto=${encodeURIComponent(ctx.url ?? '')}">`
                 + `${esc(t('doc_nowiki_skin', lang, 'Vorlagen dieses Skins bearbeiten'))}</a>`);

   const text = canEdit
      ? t('doc_nowiki_text_edit', lang, 'Das Dokument existiert und enthält die folgenden Dateien und Ordner. Sie können bearbeitet, ergänzt oder gelöscht werden; eine Startseite kann jederzeit angelegt werden.')
      : t('doc_nowiki_text', lang, 'Das Dokument existiert und enthält die folgenden Dateien und Ordner.');

   return `<div class="doc-notice">\n`
        + `<p><strong>${esc(t('doc_nowiki_title', lang, 'Dieses Dokument hat keine Startseite.'))}</strong> ${esc(text)}</p>\n`
        + `<ul class="doc-notice-files">${items.slice(0, MAX_ENTRIES).join('')}${more}</ul>\n`
        + (actions.length ? `<p class="doc-notice-actions">${actions.join(' ')}</p>\n` : '')
        + `</div>\n`;
}
