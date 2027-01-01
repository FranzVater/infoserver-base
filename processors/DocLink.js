/**
 * @desc  Renders a navigation link that is only shown when the current user has access to the target doc.
 * @args  -href <url>  Target URL.  -title <string>  Link text.  [-groups <string>  Comma-separated required group IDs.]  [-format <tag>  HTML wrapper tag.]  [-span 1  Wrap in span instead of div.]
 * @example  #[DocLink -href /coop/works/de/wikipage/portal.admin.index/_wiki.html -title Administration]#
 */
import { worksDocPath } from '../lib/linkTarget.js';
import { parseArgs }  from '../lib/parseArgs.js';
import { checkAccess } from '../lib/session.js';
import path from 'path';

export default async function DocLink(ctx, argsStr) {
   // Book-page guard
   const base = path.basename(ctx.docfile ?? '', path.extname(ctx.docfile ?? ''));
   if (base === '_book') return '';

   const opts = parseArgs(argsStr, ctx.params);

   // -groups check: if specified, user must belong to at least one of the groups
   const groupsStr = opts.groups ?? '';
   if (groupsStr) {
      const required     = groupsStr.split(',').map(s => s.trim()).filter(Boolean);
      const sessionGrps  = new Set((ctx.session?.groups ?? []).map(String));
      if (required.length && !required.some(gid => sessionGrps.has(gid))) return '';
   }

   const href   = opts.href    ?? '';

   // Access check for internal works links
   if (href) {
      const docPath = worksDocPath(href, ctx.url);
      if (docPath) {
         const access = await checkAccess(docPath, ctx.session);
         if (access === 'nosession' || access === 'nopermission') return '';
      }
   }
   const title  = opts.title  ?? '';
   const cls    = opts.class  ?? '';
   const target = opts.target ?? '';
   const format = opts.format ?? '';
   const span   = opts.span   ?? '';

   const classAttr  = cls    ? ` class="${cls}"`      : '';
   const targetAttr = target ? ` target="${target}"`  : '';
   const link = `<a href="${href}"${targetAttr}>${title}</a>`;

   if (format) {
      return `<${format}${classAttr}>${link}</${format}>`;
   }
   if (span === '1') {
      return `<span${classAttr}>${link}</span>`;
   }
   // Default: div wrapper
   return `<div${classAttr}>${link}</div>`;
}
