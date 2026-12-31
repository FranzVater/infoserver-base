/**
 * @desc  Grid of the SVG icons in a folder of the current doc with preview, name, search (name and keywords) and download link.
 * @args  [-dir <string>  Icon folder relative to the doc (default icons).]  [-tags <string>  JSON file name → keywords relative to the doc (optional).]
 * @example  #[IconGallery -dir lucide/icons -tags lucide/tags.json]#
 */
import { readdir, readFile } from 'fs/promises';
import path                  from 'path';
import { parseArgs }         from '../lib/parseArgs.js';
import { config }            from '../lib/config.js';
import { esc }               from '../lib/formHelper.js';
import { t }                 from '../lib/texts.js';

const safeRel = s => {
   const rel = String(s ?? '').replace(/^\.?\/+/, '');
   return rel && !rel.split(/[\\/]/).includes('..') ? rel : null;
};

const STYLE = `<style>
.icg_bar { display:flex; align-items:center; gap:1em; margin:.5em 0 1em; }
.icg_bar input { flex:0 1 22em; padding:.35em .5em; }
.icg_grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(8.5em, 1fr)); gap:.5em; }
.icg_item { display:flex; flex-direction:column; align-items:center; gap:.35em; padding:.7em .3em .5em; border:1px solid #e2e2e2; border-radius:6px; background:#fff; }
.icg_item:hover { border-color:#999; }
.icg_item[hidden] { display:none; }
.icg_item img { width:32px; height:32px; }
.icg_name { font-size:.8em; color:#333; text-align:center; word-break:break-word; }
.icg_item a { font-size:.75em; }
</style>`;

const SCRIPT = `<script>
function icgFilter(inp){
   var q = inp.value.trim().toLowerCase().split(/\\s+/).filter(Boolean), n = 0;
   var box = inp.closest('.icg');
   box.querySelectorAll('.icg_item').forEach(function(el){
      var s = el.dataset.search, on = q.every(function(w){ return s.indexOf(w) >= 0; });
      el.hidden = !on; if (on) n++;
   });
   box.querySelector('.icg_count').textContent = n;
}
</script>`;

export default async function IconGallery(ctx, argsStr) {
   const opts = parseArgs(argsStr ?? '', {});
   const { lang, docdir } = ctx;
   const T   = (s, f) => t(s, lang, f);
   const dir = safeRel(opts.dir ?? 'icons');
   if (!dir) return '';

   let names;
   try {
      names = (await readdir(path.join(config.workbase, lang, docdir, dir)))
         .filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4)).sort();
   } catch {
      return `<div class="warn">${esc(T('icongallery_no_folder', 'Icon-Ordner fehlt'))}: ${esc(dir)}</div>`;
   }

   let tags = {};
   const tagFile = safeRel(opts.tags);
   if (tagFile) {
      try { tags = JSON.parse(await readFile(path.join(config.workbase, lang, docdir, tagFile), 'utf8')); } catch {}
   }

   const dirUrl = (ctx.url ?? '').split('?')[0].replace(/\/[^/]+$/, '') + '/' + dir;
   let out = `${STYLE}\n<div class="icg">\n<div class="icg_bar">`
      + `<input type="search" placeholder="${esc(T('icongallery_search', 'Suchen (Name oder Stichwort) …'))}" oninput="icgFilter(this)">`
      + `<span><span class="icg_count">${names.length}</span> ${esc(T('icongallery_icons', 'Icons'))}</span></div>\n<div class="icg_grid">\n`;
   for (const name of names) {
      const src    = `${dirUrl}/${encodeURIComponent(name)}.svg`;
      const search = [name, ...(Array.isArray(tags[name]) ? tags[name] : [])].join(' ').toLowerCase();
      out += `<div class="icg_item" data-search="${esc(search)}" title="${esc(search)}">`
           + `<img src="${esc(src)}" alt="" loading="lazy">`
           + `<span class="icg_name">${esc(name)}</span>`
           + `<a href="${esc(src)}" download>${esc(T('icongallery_download', 'Download'))}</a></div>\n`;
   }
   return out + `</div>\n</div>\n${SCRIPT}`;
}
