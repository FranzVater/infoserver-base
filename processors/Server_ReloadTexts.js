/**
 * @desc  Reloads the in-memory texts and processor-privileges caches without restarting the server (requires permission 16).
 * @args  –
 * @example  #[Server_ReloadTexts]#
 */
import { loadTexts }           from '../lib/texts.js';
import { loadProcessorPrivs } from '../lib/processorPrivs.js';
import { esc }                from '../lib/formHelper.js';

export default async function Server_ReloadTexts(ctx) {
   if (!(ctx.permissions & 16)) {
      return `<div class="error">Zugriff verweigert.</div>`;
   }

   try {
      await loadTexts();
      await loadProcessorPrivs();
      return `<div class="info">Texte und Prozessor-Privilegien wurden neu geladen.</div>
<p><a href="/coop/works/de/wikipage/portal.admin.dashboard/_wiki.html" class="btn">← Dashboard</a></p>`;
   } catch (e) {
      return `<div class="error">Fehler beim Nachladen: ${esc(e.message)}</div>`;
   }
}
