import { query } from './db.js';
import { msg, error as logError } from './log.js';

// Loaded once at startup: Map<"symbol\0lang", text>
let cache = null;

export async function loadTexts() {
   try {
      const rows = await query('SELECT symbol, language, text FROM is_texts');
      cache = new Map();
      for (const r of rows)
         cache.set(`${r.symbol}\0${r.language}`, r.text ?? '');
      msg(`texts: ${cache.size / 2 | 0} symbols loaded`);
   } catch (e) {
      logError('texts: DB load failed:', e.message);
      cache = new Map();
   }
}

// Synchronous lookup — call after loadTexts() has resolved.
// Fallback chain: requested lang → 'de' → hardcoded fallback string.
export function t(symbol, lang, fallback = '') {
   if (!cache) return fallback;
   return cache.get(`${symbol}\0${lang}`)
       ?? cache.get(`${symbol}\0de`)
       ?? fallback;
}
