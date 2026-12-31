/**
 * @desc  Admin page for managing the subdocs list of a multi-folder wiki doc (add, rename, delete subfolders).
 * @args  –
 * @example  #[WikiMultiFolderEdit]#
 */
import { readdir, rmdir, mkdir, chmod } from 'fs/promises';
import path from 'path';
import { query } from '../lib/db.js';
import { config } from '../lib/config.js';
import { ensureLocalDoc } from '../lib/localDoc.js';
import { esc } from '../lib/formHelper.js';

// Permission bits for edit/admin rights (publisher | owner)
const EDIT_MASK = 2 | 16;

async function isFolderEmpty(dirPath) {
   try {
      const entries = await readdir(dirPath);
      return entries.length === 0;
   } catch {
      return true; // doesn't exist → treat as empty
   }
}

async function updateSubdocs(uuid, subdocsJson) {
   await query('UPDATE is_docs SET subdocs = $1 WHERE uuid = $2', [subdocsJson, uuid]);
}

export default async function WikiMultiFolderEdit(ctx, argsStr) {
   // Suppress in book view
   if ((ctx.docfile ?? '').replace(/\.[^.]*$/, '') === '_book') return '';

   const { lang, docdir } = ctx;
   if (((ctx.permissions ?? 0) & EDIT_MASK) === 0) return '';

   const params = ctx.params ?? {};
   const uuid   = ctx.docInfo?.uuid ?? '';
   // subdocs may be a JS object (pg auto-parses JSONB) or a JSON string or null
   const subdocsRaw = ctx.docInfo?.subdocs;
   let subdocsJson = subdocsRaw
      ? (typeof subdocsRaw === 'string' ? subdocsRaw : JSON.stringify(subdocsRaw))
      : '';

   let msg    = '';
   let errmsg = '';

   // Handle form submission
   if (params.command === 'modifysections' && params.form_filled === 'filled' && uuid) {
      const sectionMap = {};   // folder → { sectiontext, sectionprompt }
      const toDelete   = new Set();
      let lastFolderNum = 0;
      let newText   = '';
      let newPrompt = '';

      for (const [key, val] of Object.entries(params)) {
         // Keys look like "files_6:sectiontext", "files_6:delete", "_NEW_:sectiontext"
         const m = key.match(/^([^:]+):(.+)$/);
         if (!m) continue;
         const [, folder, sym] = m;

         if (folder === '_NEW_') {
            if (sym === 'sectiontext')  newText   = String(val ?? '').trim();
            if (sym === 'sectionprompt') newPrompt = String(val ?? '').trim();
            continue;
         }

         const numM = folder.match(/^files_(\d+)$/);
         if (!numM) continue;
         const folderNum = parseInt(numM[1], 10);
         if (folderNum > lastFolderNum) lastFolderNum = folderNum;

         if (sym === 'delete' && String(val).includes('true')) {
            toDelete.add(folder);
         } else if (sym === 'sectiontext' || sym === 'sectionprompt') {
            if (!sectionMap[folder]) sectionMap[folder] = {};
            sectionMap[folder][sym] = String(val ?? '').trim();
         }
      }

      // Validate existing sections
      let faulty = false;
      for (const [folder, sec] of Object.entries(sectionMap)) {
         if (toDelete.has(folder)) continue;
         if (!sec.sectiontext || !sec.sectionprompt) {
            errmsg += 'Abschnittstexte dürfen nicht leer sein!<br>';
            faulty = true;
            break;
         }
      }

      // Validate new section
      if (!faulty) {
         if ((newText && !newPrompt) || (!newText && newPrompt)) {
            errmsg += 'Abschnittstexte dürfen nicht leer sein!<br>';
            faulty = true;
         }
      }

      if (!faulty) {
         // Handle deletions
         for (const folder of toDelete) {
            const dirPath = path.join(config.workbase, lang, docdir, folder);
            if (!(await isFolderEmpty(dirPath))) {
               // Find the display name for the error message
               const displayText = sectionMap[folder]?.sectiontext ?? folder;
               errmsg += `Der Ordner (Abschnitt) "${esc(displayText)}" ist nicht leer und kann nicht gelöscht werden!<br>`;
            } else {
               try { await rmdir(dirPath); } catch { /* ignore */ }
               delete sectionMap[folder];
            }
         }

         if (!errmsg) {
            // Add new section if provided
            if (newText && newPrompt) {
               const newFolder = `files_${lastFolderNum + 1}`;
               sectionMap[newFolder] = { sectiontext: newText, sectionprompt: newPrompt };
               // Create folder on filesystem
               try {
                  await ensureLocalDoc(lang, docdir);
                  await mkdir(path.join(config.workbase, lang, docdir, newFolder), { recursive: true });
                  await chmod(path.join(config.workbase, lang, docdir, newFolder), 0o775);
               } catch { /* ignore */ }
            }

            // Build JSON and save
            const subdirs = Object.entries(sectionMap)
               .filter(([, sec]) => sec.sectiontext && sec.sectionprompt)
               .map(([folder, sec]) => ({
                  folder,
                  text:   sec.sectiontext,
                  prompt: sec.sectionprompt,
               }));
            const newJson = JSON.stringify({ subdirs });

            if (newJson !== subdocsJson) {
               await updateSubdocs(uuid, newJson);
               subdocsJson = newJson;
               if (ctx.docInfo) ctx.docInfo.subdocs = newJson;
               msg = 'Die Änderungen wurden übernommen<br>';
            }
         }
      }
   }

   // Reload sections from (possibly updated) subdocsJson
   let sections = [];
   try {
      sections = JSON.parse(subdocsJson)?.subdirs ?? [];
   } catch { /* empty */ }
   sections = [...sections].sort((a, b) => (a.text ?? '').localeCompare(b.text ?? '', 'de'));

   const pageUrl = esc((ctx.url ?? '').split('?')[0]);
   let out = '';

   if (errmsg) {
      out += `<div class="error">${errmsg}</div>\n`;
   } else if (msg) {
      out += `<div class="info">${msg}</div>\n`;
   }

   out += `<a href="" onclick="unfold('edit_features'); return false;"><p class="button">Dateien bearbeiten</p></a>\n`;
   out += `<a href="" onclick="unfold('add_section'); return false;"><p class="button">Unterordner bearbeiten</p></a>\n`;

   // Section edit form
   out += `<div class="add_section" style="display:block;margin-top:2em;margin-bottom:2em;border:1px solid gray;padding:2em;">\n`;
   out += `<form name="actionform" id="actionform" action="${pageUrl}" method="post" accept-charset="UTF-8">\n`;
   out += `<p>Der Ablageordner kann mehrere Unterordner haben. In jeden Unterordner können Dateien hochgeladen werden.\n`;
   out += `(Unterordner können selbst keine Unterordner haben!)<br>\n`;
   out += `Mit diesem Formular können Überschriften und Tastentexte der Unterordner geändert werden, Unterordner gelöscht oder ein neuer angelegt werden.<br>\n`;
   out += `Sie können nur gelöscht werden wenn sie leer sind.<br>\n`;
   out += `Die Unterordner werden alphabetisch nach Überschrift sortiert. Deshalb kann es sinnvoll sein, Zahlen an den Anfang zu stellen!</p>\n`;
   out += `<p style="color:#b02a1b;">Überschrift und Tastentexte dürfen nicht leer gelassen werden!</p>\n`;
   out += `<input type="hidden" name="command"     value="modifysections">\n`;
   out += `<input type="hidden" name="form_filled" value="filled">\n`;
   out += `<table>\n`;
   out += `<tr><th>Löschen</th><th>Überschrift:</th><th>Tastentext:</th></tr>\n`;

   for (const { folder, text, prompt } of sections) {
      const f = esc(folder);
      out += `<tr>\n`;
      out += `<td style="width:1%">\n`;
      out += `<input type="hidden" id="${f}:type_delete" name="${f}:type_delete" value="checkbox">\n`;
      out += `<input type="hidden" id="H_${f}:delete"   name="${f}:delete"      value="false">\n`;
      out += `<input type="checkbox" id="${f}:delete"   name="${f}:delete"      value="true">\n`;
      out += `</td>\n`;
      out += `<td><input type="text" size="50" id="${f}:sectiontext"   name="${f}:sectiontext"   value="${esc(text   ?? '')}"></td>\n`;
      out += `<td><input type="text" size="12" id="${f}:sectionprompt" name="${f}:sectionprompt" value="${esc(prompt ?? '')}"></td>\n`;
      out += `</tr>\n`;
   }

   // New section row
   out += `<tr><td colspan="3" style="height:2px;border-top:2px solid #aaa;"></td></tr>\n`;
   out += `<tr>\n`;
   out += `<td style="width:1%"><b>Neu:</b></td>\n`;
   out += `<td><input type="text" size="50" id="_NEW_:sectiontext"   name="_NEW_:sectiontext"></td>\n`;
   out += `<td><input type="text" size="12" id="_NEW_:sectionprompt" name="_NEW_:sectionprompt"></td>\n`;
   out += `</tr>\n`;
   out += `<tr><td></td><td><button class="submit">Änderungen übernehmen</button></td><td></td></tr>\n`;
   out += `</table>\n`;
   out += `</form>\n`;

   // Reset checkboxes on load
   out += `<script>\n`;
   out += `(function() { var cb = document.querySelectorAll('#actionform input[type="checkbox"]'); for (var i = 0; i < cb.length; i++) cb[i].checked = false; })();\n`;
   out += `</script>\n`;
   out += `</div>`;

   return out;
}
