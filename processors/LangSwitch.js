/**
 * @desc  Language switcher: links to the current page in the other languages of the instance.
 * @args  –
 * @example  #[LangSwitch]#
 */
import { existsSync, readdirSync } from 'node:fs';
import path       from 'node:path';
import { config } from '../lib/config.js';
import { esc }    from '../lib/formHelper.js';

const PAGE_URL = /^(\/coop\/(?:public|works)\/)([a-z]{2})(\/[^?#]*)(\?[^#]*)?/;

// Sprachen, in denen es diese Seite gibt (Unterordner von works/content)
function languagesWithPage(docdir, docfile) {
   try {
      return readdirSync(config.workbase)
         .filter(l => /^[a-z]{2}$/.test(l) && existsSync(path.join(config.workbase, l, docdir, docfile)))
         .sort();
   } catch { return []; }
}

export default function LangSwitch(ctx) {
   const m = PAGE_URL.exec(ctx.url ?? '');
   if (!m || !ctx.docdir || !ctx.docfile) return '';
   const [, prefix, current, rest, query = ''] = m;
   const langs = languagesWithPage(ctx.docdir, ctx.docfile);
   if (!langs.some(l => l !== current)) return '';   // nur eine Sprache: kein Umschalter

   const items = langs.map(l => {
      const label = l.toUpperCase();
      if (l === current) return `<span aria-current="true">${label}</span>`;
      // ein ?lang= in der Adresse muss mitwechseln
      const href = prefix + l + rest + query.replace(/([?&]lang=)[a-z]{2}(?=&|$)/, `$1${l}`);
      return `<a href="${esc(href)}" hreflang="${l}" lang="${l}">${label}</a>`;
   });
   return `<nav class="lang-switch" aria-label="Sprache / Language">${items.join('')}</nav>`;
}
