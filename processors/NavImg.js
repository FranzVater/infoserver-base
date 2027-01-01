/**
 * @desc  Renders a navigation image that is only shown when the current user has access to the target link.
 * @args  -img <url>  Image URL.  [-href <url>  Link target.]  [-alt <string>  Alt text.]  [-class <string>  CSS class.]
 * @example  #[NavImg -img /public/img/logo.png -href /coop/works/de/wikipage/site/index.html -alt Home]#
 */
import { worksDocPath } from '../lib/linkTarget.js';
import { parseArgs }  from '../lib/parseArgs.js';
import { checkAccess } from '../lib/session.js';

export default async function NavImg(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params);
   const href = opts.href ?? '';
   const img  = opts.img  ?? '';
   const cls  = opts.class ?? '';
   const alt  = opts.alt  ?? '';
   if (!img) return '';

   // Check accessibility for internal works links
   let accessible = !!href;
   if (href) {
      const docPath = worksDocPath(href, ctx.url);
      if (docPath) {
         const access = await checkAccess(docPath, ctx.session);
         accessible = access !== 'nosession' && access !== 'nopermission';
      }
   }

   const activeCls   = cls;
   const disabledCls = cls ? `${cls}_disabled` : 'disabled';

   if (accessible) {
      const tag = `<img src="${img}" class="${activeCls}" alt="${alt}">`;
      return `<a class="linkimg" href="${href}">${tag}</a>`;
   }
   return `<img src="${img}" class="${disabledCls}" alt="${alt}">`;
}
