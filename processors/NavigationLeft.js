
import { t }               from '../lib/texts.js';/**
 * @desc  Renders the site's left-navigation tile linking back to the start page.
 * @args  –
 * @example  #[NavigationLeft]#
 */
export default async function NavigationLeft(ctx) {
   if (ctx.docfile === '_book.html') return '';
   const lang = ctx.lang ?? 'de';
   return `   <div class="navtile_row_navi4">\n` +
      `      <a href="/coop/works/${lang}/wikipage/site/index.html">` +
      `<div class="navtile navtile_navi4 navtile_green">` +
      `<div class="navtile_text">${t('nav_home', lang)}</div></div></a>\n` +
      `   </div>\n`;
}
