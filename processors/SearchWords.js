/**
 * @desc  Renders a full-text search input form. Submits to the current page with ?q=.
 * @args  –
 * @example  #[SearchWords]#
 */
import { esc } from '../lib/formHelper.js';
import { t }   from '../lib/texts.js';

export default async function SearchWords(ctx, argsStr) {
   const lang = ctx.lang ?? 'de';
   const q    = ctx.params?.q ?? '';

   return `<form method="get" action="./_wiki.html">
<div style="display:flex;gap:0.5em;align-items:center;margin-bottom:1em;">
  <input type="text" name="q" value="${esc(q)}"
         placeholder="${esc(t('search_placeholder', lang, 'Suchbegriff…'))}"
         style="flex:1;padding:0.4em 0.7em;font-size:1em;border:1px solid #aaa;border-radius:4px;"
         autofocus>
  <button type="submit" class="btn">${esc(t('search_submit', lang, 'Suchen'))}</button>
</div>
</form>\n`;
}
