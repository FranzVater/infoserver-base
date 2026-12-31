import { readFile } from 'fs/promises';
import path from 'path';

// Parse a simple INI file: [Section] headers + Key=Value pairs.
// Returns a flat dict: { 'Section.Key': 'value', ... }
function parseIni(text) {
   const vars = {};
   let section = '';
   for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith(';') || line.startsWith('#')) continue;
      const secMatch = line.match(/^\[(.+)\]$/);
      if (secMatch) {
         section = secMatch[1].trim();
         continue;
      }
      const eqIdx = line.indexOf('=');
      if (eqIdx > 0 && section) {
         const key   = line.slice(0, eqIdx).trim();
         const value = line.slice(eqIdx + 1).trim();
         vars[`${section}.${key}`] = value;
      }
   }
   return vars;
}

// Load context variables for a page.
// ctx.params.context selects a named context (folder context.{name}/context.ini),
// otherwise loads from docdir/context.ini.
// Stores result in ctx.variables (flat dict Section.Key → value).
export async function loadContext(ctx, workbase) {
   const { lang, docdir } = ctx;
   // from the URL: a plain name only, never a path to another doc's context.ini / context.local.ini
   const raw         = String(ctx.params?.context ?? '');
   const contextName = /^[\w.-]+$/.test(raw) ? raw : '';

   let ctxFile;
   if (contextName) {
      ctxFile = path.join(workbase, lang, `context.${contextName}`, 'context.ini');
   } else {
      ctxFile = path.join(workbase, lang, docdir, 'context.ini');
   }

   ctx.variables = {};
   try {
      const text = await readFile(ctxFile, 'utf8');
      ctx.variables = parseIni(text);
   } catch {
      // No context file — variables stays empty
   }

   // context.local.ini next to it: credentials kept out of git, overrides context.ini
   try {
      const text = await readFile(path.join(path.dirname(ctxFile), 'context.local.ini'), 'utf8');
      Object.assign(ctx.variables, parseIni(text));
   } catch {
      // No local file
   }
}
