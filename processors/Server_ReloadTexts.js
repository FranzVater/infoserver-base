/**
 * @desc  Reloads the in-memory texts and processor-privileges caches without restarting the server (requires permission 16).
 * @args  –
 * @example  #[Server_ReloadTexts]#
 */
import { t, loadTexts } from '../lib/texts.js';
import { loadProcessorPrivs } from '../lib/processorPrivs.js';
import { esc }                from '../lib/formHelper.js';

export default async function Server_ReloadTexts(ctx) {
   const lang = ctx.lang ?? 'de';
   if (!(ctx.permissions & 16)) {
      return `<div class="error">${t('ui_access_denied', lang)}</div>`;
   }

   try {
      await loadTexts();
      await loadProcessorPrivs();
      return `<div class="info">${t('reloadtexts_done', lang)}</div>
<p><a href="/coop/works/${ctx.lang ?? 'de'}/wikipage/portal.admin.dashboard/_wiki.html" class="btn">← Dashboard</a></p>`;
   } catch (e) {
      return `<div class="error">${t('reloadtexts_error', lang)}: ${esc(e.message)}</div>`;
   }
}
