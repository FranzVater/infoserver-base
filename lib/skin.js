import { stat as fsStat, readFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

async function isFile(p) {
   try { return (await fsStat(p)).isFile(); } catch { return false; }
}

// Resolve a static file from the instance workbase only (no shared fallback).
// subpath example: "skin.site/skin/screen.css"
export async function resolveStaticFile(lang, subpath) {
   const inst = path.resolve(path.join(config.workbase, lang, subpath));
   if (inst.startsWith(config.workbase) && await isFile(inst)) return inst;
   return null;
}

// Plain file/folder name (e.g. "skin.site", "pt_overlay"): no path parts, no "..".
// Skin and page template can come from the URL (?skin=, ?pagetemplate=) and must
// never reach files outside <skin>/skin/.
export function safeName(s) {
   const v = String(s ?? '');
   return /^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(v) && !v.includes('..') ? v : null;
}

// Read a page template HTML file from the instance workbase. A missing
// template is an instance configuration error: log it, return null.
// optional: true for templates with a planned fallback (e.g. <pt>_edit -> pt_desktop_1_edit),
// a missing file is then not logged.
export async function readSkinTemplate(lang, skinName, templateName, { optional = false } = {}) {
   if (!/^[a-z]{2}$/.test(String(lang)) || !safeName(skinName) || !safeName(templateName)) {
      process.stderr.write(`Warning: invalid skin template name: ${lang}/${skinName}/${templateName}\n`);
      return null;
   }
   const file = path.join(config.workbase, lang, skinName, 'skin', templateName);
   try {
      return await readFile(file, 'utf8');
   } catch (e) {
      if (optional && e.code === 'ENOENT') return null;
      process.stderr.write(`Warning: skin template not found: ${file} (${e.code ?? e.message})\n`);
      return null;
   }
}
