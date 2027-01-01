/**
 * @desc  Renders a navigation tile with optional image and access-check on the target link.
 * @args  [-href <url>  Link target.]  -text <string>  Tile label.  [-img <url>  Tile image.]  [-class <string>  CSS class.]  [-width <int>  Image width in px.]  [-hideIfInaccessible <bool>  Render nothing instead of a disabled tile when the target is inaccessible (default false).]
 * @example  #[NavTile2 -href /coop/works/de/wikipage/portal.admin.index/_wiki.html -text Admin -img /public/img/admin.png]#
 */
import { worksDocPath } from '../lib/linkTarget.js';
import { parseArgs }  from '../lib/parseArgs.js';
import path            from 'path';
import { checkAccess } from '../lib/session.js';

export default async function NavTile2(ctx, argsStr) {
   if (path.basename(ctx.docfile ?? '', path.extname(ctx.docfile ?? '')) === '_book') return '';
   // @user is a session placeholder, not a URL param — substitute before parseArgs consumes it
   const resolvedArgs = argsStr.replace(/@user\b/g, String(ctx.session?.userid ?? ''));
   const opts = parseArgs(resolvedArgs, ctx.params);

   const href   = opts.href ?? '';
   const text   = (opts.text ?? '').replace(/\\n/g, '<br>');
   const img    = opts.img     ?? '';
   const cls    = opts.class   ?? '';
   const imgcls = opts.imgclass ?? '';
   const width  = opts.width   ?? '50';

   const imgTag = img
      ? `<img src="${img}"${imgcls ? ` class="${imgcls}"` : ''} alt="" width="${width}px">`
      : '';
   const inner = `${imgTag}<span class="text">${text}</span>`;

   const activeCls   = cls;
   const disabledCls = cls ? `${cls}_disabled` : 'disabled';

   // Check accessibility for internal works links
   let accessible = !!href;
   if (href) {
      const docPath = worksDocPath(href, ctx.url);
      if (docPath) {
         const access = await checkAccess(docPath, ctx.session);
         accessible = access !== 'nosession' && access !== 'nopermission';
      }
   }

   if (accessible) {
      return `<a class="${activeCls}" href="${href}">${inner}</a>`;
   }
   if (opts.hideIfInaccessible === 'true') return '';
   return `<div class="${disabledCls}">${inner}</div>`;
}
