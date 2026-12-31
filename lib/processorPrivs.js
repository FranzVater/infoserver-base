import { query } from './db.js';
import { msg, error as logError } from './log.js';

// Loaded once at startup and on reload: Map<processorName, needpriv>
let cache = null;

export async function loadProcessorPrivs() {
   try {
      const rows = await query('SELECT processor, needpriv FROM is_processors');
      cache = new Map();
      for (const r of rows)
         cache.set(r.processor, r.needpriv ?? '');
      msg(`processorPrivs: ${cache.size} entries loaded`);
   } catch (e) {
      logError('processorPrivs: DB load failed:', e.message);
      cache = new Map();
   }
}

// Returns required privilege string, or '' if none required / not in table.
export function getProcessorPriv(name) {
   if (!cache) return '';
   return cache.get(name) ?? '';
}
