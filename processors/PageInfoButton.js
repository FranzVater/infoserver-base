/**
 * @desc  Renders a small info button that opens the page-info help overlay in a popup window.
 * @args  –
 * @example  #[PageInfoButton]#
 */
import { esc } from '../lib/formHelper.js';

export default async function PageInfoButton(ctx) {
   const lang   = ctx.lang ?? 'de';
   const suffix = ctx.suffix ?? '';
   const href   = `/coop/works/${lang}/wikipage/help.site/pageinfo.html?page=${encodeURIComponent(suffix)}`;
   return `<a href="javascript:helpWindow('${esc(href)}')"><span class="footer-button noprint">i</span></a>\n`;
}
