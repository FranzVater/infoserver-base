/**
 * @desc  Renders active sidekick blocks visible to the current user, optionally filtered by CSS selector.
 * @args  [-select <string>  Comma-separated CSS selector list to include only matching sidekicks.]
 * @example  #[SidekicksShow -select news,events]#
 */
import { parseArgs }    from '../lib/parseArgs.js';
import { query }        from '../lib/db.js';
import { expandCommands } from '../lib/expand.js';

export default async function SidekicksShow(ctx, argsStr) {
   const opts        = parseArgs(argsStr, ctx.params);
   const selectors   = opts.select
      ? String(opts.select).split(',').map(s => s.trim()).filter(Boolean)
      : [];
   const sessionGrps = new Set((ctx.session?.groups ?? []).map(String));

   const rows = await query(
      `SELECT h1, h2, text, insertprocessor, picturefile, bgpicturefile, class,
              language, position, viewer, selector
       FROM is_sidekicks
       WHERE active AND language = $1
       ORDER BY position`,
      [ctx.lang ?? 'de']
   );

   let ret = '';
   for (const row of rows) {
      if (selectors.length > 0 && !selectors.includes(row.selector ?? '')) continue;

      const viewer = String(row.viewer ?? '');
      if (viewer && viewer !== '0') {
         if (!ctx.session) continue;
         if (!sessionGrps.has(viewer)) continue;
      }

      const bgimg    = row.bgpicturefile ? ` style="background-image:url(${row.bgpicturefile})"` : '';
      const subclass = row.class ? ` ${row.class}` : '';

      ret += `<div class="sidekick${subclass}"${bgimg}>\n`;

      if (row.insertprocessor) {
         // insertprocessor may be "ProcName" or "ProcName -arg val ..."
         const inner   = String(row.insertprocessor).trim();
         const spIdx   = inner.search(/\s/);
         const procName = spIdx === -1 ? inner : inner.slice(0, spIdx);
         const procArgs = spIdx === -1 ? '' : inner.slice(spIdx + 1).trim();
         // Expand as a single processor call via the template engine
         const tag     = procArgs ? `#[${procName} ${procArgs}]#` : `#[${procName}]#`;
         ret += await expandCommands(tag, ctx);
      } else {
         if (row.picturefile) ret += `<img class="sidekickpicture" src="${row.picturefile}">\n`;
         if (row.h1)          ret += `<h1>${row.h1}</h1>\n`;
         if (row.h2)          ret += `<h2>${row.h2}</h2>\n`;
         ret += `<div>${row.text ?? ''}</div>\n`;
      }

      ret += `</div>\n`;
   }
   return ret;
}
