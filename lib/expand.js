import { readFile } from 'fs/promises';
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
import { getProcessorPriv } from './processorPrivs.js';
import { t }                from './texts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROC_DIR  = path.resolve(__dirname, '../processors');

// Cache loaded processor modules (per server run)
const procCache = new Map();

async function loadProcessor(name) {
   // Only plain names: "#[../x]#" in page content must never load a file outside processors/
   if (!/^[A-Za-z0-9_]+$/.test(name)) return null;
   if (procCache.has(name)) return procCache.get(name);
   try {
      const mod = await import(`${PROC_DIR}/${name}.js`);
      const fn  = mod.default ?? null;
      procCache.set(name, fn);
      return fn;
   } catch {
      procCache.set(name, null);
      return null;
   }
}

// Parse "#[Name>Slot -arg val]#"  →  { name, slot, argsStr }
function parseCmd(inner) {
   // "&gt;": so speichern grafische Editoren das ">"
   const gtMatch = inner.match(/^([^>&\s]+)(?:>|&gt;)(\S+)\s*(.*)/s);
   if (gtMatch) return { name: gtMatch[1], slot: gtMatch[2], argsStr: gtMatch[3].trim() };
   const spIdx = inner.search(/\s/);
   if (spIdx === -1) return { name: inner, slot: null, argsStr: '' };
   return { name: inner.slice(0, spIdx), slot: null, argsStr: inner.slice(spIdx + 1).trim() };
}

// Core: replace all #[...]# placeholders in template.
// ctx.fragments accumulates slot content across multiple calls (page-template + content).
export async function expandCommands(template, ctx) {
   ctx.fragments ??= {};

   // Match #[...]# — content may contain #, but not ]# (the closing delimiter)
   const re = /#\[((?:[^\]]|\](?!#))+)\]#/g;

   // Collect matches (indices shift during replacement, so gather first)
   const matches = [...template.matchAll(re)];
   if (matches.length === 0) return template;

   const chunks = [];
   let cursor = 0;

   for (const match of matches) {
      chunks.push(template.slice(cursor, match.index));
      cursor = match.index + match[0].length;

      // $(lang) in Argumenten = Sprache der angezeigten Seite (Links, WikiIndex-Muster)
      // $(text:symbol) = Textbaustein, z.B. für Menü- und Kachelbeschriftungen
      const inner = match[1].trim().replaceAll('$(lang)', ctx.lang ?? 'de')
         .replace(/\$\(text:([A-Za-z0-9_]+)\)/g, (_, sym) => t(sym, ctx.lang ?? 'de').replaceAll('"', '&quot;'));
      const { name, slot, argsStr } = parseCmd(inner);

      let output = '';

      // Slot reference: #[SlotName]# with no args → inject accumulated fragment
      if (!argsStr && ctx.fragments[name] !== undefined) {
         output = ctx.fragments[name];
      } else {
         const proc = await loadProcessor(name);
         if (proc) {
            const needpriv = getProcessorPriv(name);
            if (needpriv && !ctx.session?.privileges?.includes(needpriv)) {
               // silently suppress — user lacks required privilege
            } else {
               try {
                  output = String(await proc(ctx, argsStr) ?? '');
               } catch (e) {
                  output = `<div class="error">Processor ${name}: ${e.message}</div>`;
               }
            }
         } else if (argsStr) {
            // Has args but no processor → real missing proc, warn visibly
            output = `<div class="warn">Processor "${name}" not found</div>`;
         }
         // No args + no proc → empty slot placeholder, render as ''
      }

      if (slot) {
         ctx.fragments[slot] = (ctx.fragments[slot] ?? '') + output;
         output = '';   // rendered at slot position, not here
      }

      chunks.push(output);

      if (ctx.redirect) {
         // Processor triggered a redirect — stop further processing
         chunks.push(template.slice(cursor));
         return chunks.join('');
      }
   }

   chunks.push(template.slice(cursor));
   return chunks.join('');
}
