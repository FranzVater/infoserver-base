/**
 * @desc  Renders a list of links to page-creation forms, one per active doctype.
 * @args  [-targeturl <url>  Form page URL (default: pageform.html).]  [-doctypes <string>  Comma-separated doctype filter.]
 * @example  #[PageFormLinkList -targeturl pageform.html]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { esc }       from '../lib/formHelper.js';

export default async function PageFormLinkList(ctx, argsStr) {
   const urlP = ctx.params ?? {};

   const opts = {
      action:    '',
      targeturl: 'pageform.html',
      doctypes:  '',
   };
   Object.assign(opts, parseArgs(argsStr, urlP));

   const rows = await query(
      'SELECT doctype, doctypecmt FROM is_doctypes WHERE active ORDER BY doctypecmt'
   );

   let out = '<ul>\n';
   for (const r of rows) {
      const href = `./${esc(opts.targeturl)}?action=${esc(opts.action)}&amp;doctype=${esc(r.doctype)}`;
      out += `<li><a href="${href}">${esc(r.doctypecmt)}</a></li>\n`;
   }
   out += '</ul>\n';
   return out;
}
