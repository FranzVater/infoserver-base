/**
 * @desc  Renders a series of numbered navigation tiles from href_N/text_N/color_N argument groups.
 * @args  -href_1 <url>  First tile link.  -text_1 <string>  First tile label.  [-color_1 <string>  First tile colour.]  [... up to href_19/text_19.]
 * @example  #[NavigationItems -href_1 /coop/works/de/wikipage/site/index.html -text_1 Start]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import path from 'path';

// Phase-1: no session system — ifsession_N checks are skipped; all tiles with
// an href_N present are rendered.
export default async function NavigationItems(ctx, argsStr) {
   // Book-page guard
   const base = path.basename(ctx.docfile ?? '', path.extname(ctx.docfile ?? ''));
   if (base === '_book') return '';

   const opts = parseArgs(argsStr, ctx.params);
   let out = '';

   for (let nav = 1; nav < 20; nav++) {
      const href  = opts[`href_${nav}`];
      if (href === undefined) continue;

      const text  = (opts[`text_${nav}`]  ?? '').replace(/\\n/g, '<br>');
      const color = opts[`color_${nav}`]  ?? '';
      const colorClass = color ? ` navtile_${color}` : '';

      out += `<div class="navtile_row_navi4">\n`;
      out += `   <a href="${href}">` +
             `<div class="navtile navtile_navi4${colorClass}">` +
             `<div class="navtile_text">${text}</div></div></a>\n`;
      out += `</div>\n`;
   }

   return out;
}
