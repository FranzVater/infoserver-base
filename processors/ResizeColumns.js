/**
 * @desc  Injects a CSS style block that overrides the main grid column widths for the current page.
 * @args  [-leftnavi <size>  Left-nav column width.]  [-content <size>  Content column width.]  [-sidekicks <size>  Sidekicks column width.]
 * @example  #[ResizeColumns -leftnavi 0 -content 1fr -sidekicks 0]#
 */
import { parseArgs } from '../lib/parseArgs.js';

export default async function ResizeColumns(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params);
   const leftnavi  = opts.leftnavi  ?? '';
   const content   = opts.content   ?? '';
   const sidekicks = opts.sidekicks ?? '';
   return `<style>main {grid-template-columns: ${leftnavi} ${content} ${sidekicks};} ` +
      `@media (max-width: 768px) { ` +
      `main { grid-template-columns: 1fr; gap: 0.2rem; } ` +
      `.leftnavi, .content, .sidekicks { width: 100%; } ` +
      `}</style>\n`;
}
