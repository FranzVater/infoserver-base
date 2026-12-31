/**
 * @desc  Renders a table of docs from is_docs matching a path pattern and/or publisher groups and doctypes.
 * @args  -pattern <string>  SQL LIKE pattern for is_docs.path (default works/<lang>/% when -publisher or -doctype is given).  [-publisher <string>  Comma-separated group IDs (is_docs.publisher).]  [-doctype <string>  Comma-separated doctypes.]  [-show desc|path  Display mode.]  [-columns <string>  Comma-separated access columns to show.]  [-guipage <string>  Processing segment.]
 * @example  #[WikiIndex -pattern works/de/portal.%]#  #[WikiIndex -publisher $(groups) -doctype info -show "title"]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { esc }       from '../lib/formHelper.js';

export default async function WikiIndex(ctx, argsStr) {
   const urlP = ctx.params ?? {};

   const opts = {
      pattern:    '',
      publisher:  '',
      doctype:    '',
      show:       'desc',
      parameters: '',
      guipage:    'wikipage',
      columns:    'publisher,audience,contribute',
   };
   Object.assign(opts, parseArgs(argsStr, urlP));

   // Replace #userID# with the session user ID (mirrors Works::Index in Tcl)
   opts.pattern = opts.pattern.replace(/#userID#/g, ctx.session?.userid ?? '');

   const list = s => String(s ?? '').split(',').map(x => x.trim()).filter(Boolean);
   const publishers = list(opts.publisher).filter(x => /^\d+$/.test(x));
   const doctypes   = list(opts.doctype);
   // a -publisher argument that expanded to nothing (e.g. empty $(groups)) must not list everything
   if (/(^|\s)-publisher\b/.test(argsStr ?? '') && !publishers.length) return '';
   if (!opts.pattern && (publishers.length || doctypes.length)) opts.pattern = `works/${ctx.lang ?? 'de'}/%`;
   if (!opts.pattern) return '';

   const params = [opts.pattern];
   let where = 'path LIKE $1';
   if (publishers.length) { params.push(publishers); where += ` AND publisher = ANY($${params.length}::bigint[])`; }
   if (doctypes.length)   { params.push(doctypes);   where += ` AND doctype = ANY($${params.length})`; }

   const rows = await query(
      `SELECT path, title FROM is_docs WHERE ${where} ORDER BY ${opts.show === 'doc' ? 'path' : 'title'}`,
      params
   );

   const paramSuffix = opts.parameters
      ? '?' + opts.parameters.trim().split(/\s+/).join('&')
      : '';

   let out = '';
   for (const r of rows) {
      // path format: works/{lang}/{doc}  →  branch=works, lang, doc
      const parts = String(r.path).split('/');
      if (parts.length < 3) continue;
      const [branch, lang, ...docParts] = parts;
      const doc  = docParts.join('/');
      const desc = esc(r.title || doc);
      const href = esc(`/coop/${branch}/${lang}/${opts.guipage}/${doc}/_wiki.html${paramSuffix}`);
      out += `<div><a href="${href}">${desc}</a></div>\n`;
   }
   return out;
}
