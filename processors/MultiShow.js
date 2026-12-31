/**
 * @desc  Full-screen slideshow with several image tracks (MultiShow). Configuration in show.json of the doc,
 *        images below files/. With ?edit=1 (Contribute) the editor, with ?edit=files the image folder.
 * @args  –
 * @example  #[MultiShow]#
 */
import { esc }            from '../lib/formHelper.js';
import { t }              from '../lib/texts.js';
import { readConfig, configVersion, layoutCss } from '../lib/multishow.js';
import MultiShowEdit      from './MultiShowEdit.js';

const CONTRIBUTE = 4;

// JSON inside <script>: no "</script" and no HTML comment openers
export const jsonScript = v => JSON.stringify(v).replace(/</g, '\\u003c');

export default async function MultiShow(ctx) {
   const lang   = ctx.lang ?? 'de';
   const docdir = ctx.docdir;
   const canEdit = ((ctx.permissions ?? 0) & CONTRIBUTE) !== 0;
   const edit   = String(ctx.params?.edit ?? '');

   if (edit && canEdit) return MultiShowEdit(ctx);

   const pageUrl = `/coop/works/${lang}/wikipage/${docdir}/${ctx.docfile ?? '_wiki.html'}`;
   const editBtn = canEdit
      ? `<a id="ms_editbtn" href="${esc(pageUrl)}?edit=1" title="${esc(t('ms_edit', lang, 'Show bearbeiten'))}">⚙</a>\n`
      : '';
   let out = `<link rel="stylesheet" href="/public/js/multishow/multishow.css">\n`;

   const cfg = await readConfig(lang, docdir);
   const images = cfg ? cfg.series.reduce((n, s) => n + s.images.length, 0) : 0;
   if (!cfg || !images) {
      return out + `<div class="ms_empty">${esc(t('ms_empty', lang, 'Diese Show enthält noch keine Bilder.'))}`
         + (canEdit ? ` <a href="${esc(pageUrl)}?edit=1">${esc(t('ms_edit', lang, 'Show bearbeiten'))}</a>` : '')
         + `</div>\n`;
   }

   out += `<style>\n${layoutCss(cfg)}\n${cfg.css}\n</style>\n<div id="ms_stage">\n`;
   cfg.tracks.forEach((tr, i) => {
      const n = i + 1;
      out += `<div id="track${n}">`
           + `<img id="track${n}_img2" class="track_bgimg" src="" alt="">`
           + `<img id="track${n}_img" class="fade" src="" alt="">`
           + `<div id="track${n}_html" class="track_html" style="display:none"></div></div>\n`;
   });
   out += `</div>\n${editBtn}`;

   const version  = await configVersion(lang, docdir);
   const watchUrl = `/node/ajax/multishow/version?lang=${encodeURIComponent(lang)}&docdir=${encodeURIComponent(docdir)}`;
   out += `<script src="/public/js/multishow/multishow.js"></script>\n`
        + `<script>MultiShow.start(${jsonScript(cfg)});`
        + ` MultiShow.watch(${jsonScript(watchUrl)}, ${version}, 60000);</script>\n`;
   return out;
}
