/**
 * @desc  Editor of a MultiShow (called by MultiShow with ?edit=1 / ?edit=files; needs Contribute).
 *        Settings, tracks and image series; the image folder files/ is managed like a cloud folder.
 * @args  –
 * @example  #[MultiShowEdit]#
 */
import { esc }            from '../lib/formHelper.js';
import { t }              from '../lib/texts.js';
import { readConfig, defaultConfig, listImagesWithThumbs, configVersion, LAYOUTS, ASPECTS, IMAGE_DIR } from '../lib/multishow.js';
import CloudDocTree       from './CloudDocTree.js';

const CONTRIBUTE = 4, UPLOAD = 8;
const jsonScript = v => JSON.stringify(v).replace(/</g, '\\u003c');

export default async function MultiShowEdit(ctx) {
   const lang   = ctx.lang ?? 'de';
   const docdir = ctx.docdir;
   const perms  = ctx.permissions ?? 0;
   if (!(perms & CONTRIBUTE))
      return `<div class="error">${esc(t('msg_no_permission', lang, 'Keine Berechtigung.'))}</div>`;

   const pageUrl = `/coop/works/${lang}/wikipage/${docdir}/${ctx.docfile ?? '_wiki.html'}`;
   const title   = ctx.docInfo?.title || docdir;
   const tab     = String(ctx.params?.edit) === 'files' ? 'files' : 'settings';
   const canUpload = (perms & UPLOAD) !== 0;

   let out = `<link rel="stylesheet" href="/public/js/multishow/editor.css">\n<div class="mse">\n`
      + `<div class="mse_head"><h1>${esc(t('ms_edit_title', lang, 'Show bearbeiten'))}: ${esc(title)}</h1>\n`
      + `<nav class="mse_tabs">`
      + `<a href="${esc(pageUrl)}?edit=1"${tab === 'settings' ? ' class="active"' : ''}>${esc(t('ms_tab_settings', lang, 'Einstellungen und Serien'))}</a>`
      + `<a href="${esc(pageUrl)}?edit=files"${tab === 'files' ? ' class="active"' : ''}>${esc(t('ms_tab_files', lang, 'Bilder verwalten'))}</a>`
      + `<a href="${esc(pageUrl)}" target="_blank" class="mse_view">${esc(t('ms_view', lang, 'Show ansehen'))} ↗</a>`
      + `<a href="/coop/works/${esc(lang)}/wikipage/multishow/_wiki.html" class="mse_view">${esc(t('ms_all', lang, 'Alle Shows'))}</a>`
      + `</nav></div>\n`;

   if (tab === 'files') {
      out += `<p class="mse_hint">${esc(t('ms_files_hint', lang,
         'Bilder liegen im Ordner „files“ der Show. Unterordner helfen beim Sortieren; in den Serien wählst du die Bilder dann aus.'))}</p>\n`;
      if (!canUpload)
         out += `<p class="mse_hint">${esc(t('ms_no_upload', lang, 'Zum Hochladen, Umbenennen und Löschen fehlt dir das Upload-Recht für diese Show.'))}</p>\n`;
      out += await CloudDocTree({
         ...ctx,
         params: { path: String(ctx.params?.path ?? '') },
         cloudView: { url: `${pageUrl}?edit=files`, subdir: IMAGE_DIR, rootLabel: t('ms_files_root', lang, 'Bilder') },
      }, '');
      return out + `</div>\n`;
   }

   const data = {
      lang, docdir, pageUrl, canUpload,
      config:  await readConfig(lang, docdir) ?? defaultConfig(),
      version: await configVersion(lang, docdir),
      images:  await listImagesWithThumbs(lang, docdir),
      layouts: Object.fromEntries(Object.entries(LAYOUTS).map(([k, v]) => [k, { label: v.label, cells: v.cells, full: v.k === 0 }])),
      aspects: Object.keys(ASPECTS),
   };
   out += `<div id="mse_app"></div>\n`
        + `<script type="application/json" id="mse_data">${jsonScript(data)}</script>\n`
        + `<script src="/public/js/multishow/editor.js"></script>\n`;
   return out + `</div>\n`;
}
