/**
 * @desc  Renders a single navigation tile with optional colour theme and link.
 * @args  [-href <url>  Link target.]  -text <string>  Tile label (\\n for line breaks).  [-color <string>  Colour variant name.]
 * @example  #[NavTile -href /coop/works/de/wikipage/site/index.html -text Startseite -color green]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import path from 'path';

// Phase-1: no session system — always render the tile as an active link.
// Group/privilege checks (ifsession, needpriv) are skipped.
export default async function NavTile(ctx, argsStr) {
   // Book-page guard
   const base = path.basename(ctx.docfile ?? '', path.extname(ctx.docfile ?? ''));
   if (base === '_book') return '';

   const opts = parseArgs(argsStr, ctx.params);
   const href  = opts.href  ?? '';
   const text  = (opts.text ?? '').replace(/\\n/g, '<br>');
   const color = opts.color ?? '';

   const colorClass = color ? ` navtile_${color}` : '';
   const inner = `<div class="navtile${colorClass}"><div class="navtile_text">${text}</div></div>`;

   if (href) {
      return `<a href="${href}">${inner}</a>`;
   }
   return inner;
}
