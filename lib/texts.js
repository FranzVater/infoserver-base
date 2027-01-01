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
      msg(`texts: ${new Set(rows.map(r => r.symbol)).size} symbols, ${cache.size} texts loaded`);
   } catch (e) {
      logError('texts: DB load failed:', e.message);
      cache = new Map();
   }
}

// Synchronous lookup — call after loadTexts() has resolved.
// Fallback chain: requested lang → 'de' → fallback. Without a fallback argument a missing
// text shows up as "[symbol]"; pass '' for optional texts (e.g. help texts).
export function t(symbol, lang, fallback) {
   return cache?.get(`${symbol}\0${lang}`)
       ?? cache?.get(`${symbol}\0de`)
       ?? fallback
       ?? `[${symbol}]`;
}

// Like t(), with placeholders: tf('x', lang, { n: 3 }) replaces {n} in the text.
export function tf(symbol, lang, vars = {}) {
   return t(symbol, lang).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
