// Folder operations for the photostock (albums and boards) shared by
// PhotostockDirtree and PhotostockAlbum.
//
// All paths are relative to <doc>/photos/images ("rel", e.g. "urlaub/2025_baltrum");
// every operation keeps <doc>/photos/previews in step. A rel path is accepted
// only after safeRel(), so it can never leave the images folder.

import { readdir, rename, rm, mkdir, copyFile, unlink } from 'fs/promises';
import { existsSync }                 from 'fs';
import path                           from 'path';

export const MEDIA_EXTS = new Set(['.jpg','.jpeg','.png','.gif','.tiff','.bmp','.mp4','.mov','.webm','.avi','.mkv']);

// The album symbol lives in the album folder but is not one of its photos
export const ALBUM_ICON = 'album_icon.png';

export function isMediaFile(name) {
   return name !== ALBUM_ICON && MEDIA_EXTS.has(path.extname(name).toLowerCase());
}

// Album/board name as typed by the user (mirrors ::PhotoStock::SanitizeFilename)
export function sanitizeName(name) {
   return String(name ?? '').replace(/[^\w\s\-äöüÄÖÜß.()\[\]]/g, '').trim().replace(/\s+/g, '_').slice(0, 80);
}

// Normalised relative path, '' for the top level, null if it contains '..'
export function safeRel(rel) {
   const segs = String(rel ?? '').split(/[\\/]/).filter(s => s && s !== '.');
   if (segs.includes('..')) return null;
   return segs.join('/');
}

export function parentRel(rel) {
   const i = rel.lastIndexOf('/');
   return i < 0 ? '' : rel.slice(0, i);
}

// Number of media files and subfolders below dir (recursive)
export async function folderStats(dir) {
   let photos = 0, folders = 0;
   let entries;
   try { entries = await readdir(dir, { withFileTypes: true }); } catch { return { photos, folders }; }
   for (const e of entries) {
      if (e.isDirectory()) {
         folders++;
         const sub = await folderStats(path.join(dir, e.name));
         photos += sub.photos; folders += sub.folders;
      } else if (e.isFile() && isMediaFile(e.name)) {
         photos++;
      }
   }
   return { photos, folders };
}

// All folders below imagesBase: [{ rel, hasMedia }] in tree order
export async function listFolders(imagesBase, rel = '') {
   const out = [];
   let entries;
   try { entries = await readdir(rel ? path.join(imagesBase, rel) : imagesBase, { withFileTypes: true }); } catch { return out; }
   for (const e of entries.filter(e => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name, 'de'))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      let hasMedia = false;
      try {
         hasMedia = (await readdir(path.join(imagesBase, r), { withFileTypes: true }))
            .some(x => x.isFile() && isMediaFile(x.name));
      } catch {}
      out.push({ rel: r, hasMedia });
      out.push(...await listFolders(imagesBase, r));
   }
   return out;
}

// Possible destinations for moving: the top level ('') and every folder without
// photos of its own (boards, also still empty ones)
export async function moveTargets(imagesBase) {
   return ['', ...(await listFolders(imagesBase)).filter(f => !f.hasMedia).map(f => f.rel)];
}

// Albums that can take photos: folders without subfolders and without the
// board marker (same rule as PhotostockDirtree)
export async function albumTargets(imagesBase) {
   const all = await listFolders(imagesBase);
   return all.map(f => f.rel).filter(r =>
      !all.some(o => o.rel.startsWith(r + '/')) && !existsSync(path.join(imagesBase, r, '.board')));
}

// Free file name in dir: "name.ext", else "name (2).ext", "name (3).ext", …
// (checks the .meta too, it shares the base name)
export function freeName(dir, name) {
   const { name: base, ext } = path.parse(name);
   for (let n = 1; ; n++) {
      const cand = n === 1 ? name : `${base} (${n})${ext}`;
      if (!existsSync(path.join(dir, cand)) && !existsSync(path.join(dir, path.parse(cand).name + '.meta')))
         return cand;
   }
}

// rename, with copy + delete when source and target are on different file systems
export async function moveFile(src, dst) {
   try { await rename(src, dst); }
   catch (e) {
      if (e.code !== 'EXDEV') throw e;
      await copyFile(src, dst);
      await unlink(src);
   }
}

// Move/rename fromRel to toRel (both already safeRel'd), previews included.
// Returns '' on success, otherwise an error key for the caller's message.
export async function moveFolder(imagesBase, previewsBase, fromRel, toRel) {
   if (!fromRel || !toRel)                         return 'invalid';
   if (toRel === fromRel)                          return 'same';
   if (toRel.startsWith(fromRel + '/'))            return 'into_itself';
   const src = path.join(imagesBase, fromRel);
   const dst = path.join(imagesBase, toRel);
   if (!existsSync(src))                           return 'missing';
   if (existsSync(dst))                            return 'exists';
   if (!existsSync(path.dirname(dst)))             return 'no_target';
   try { await rename(src, dst); } catch {         return 'failed'; }

   const psrc = path.join(previewsBase, fromRel);
   if (existsSync(psrc)) {
      const pdst = path.join(previewsBase, toRel);
      try {
         await mkdir(path.dirname(pdst), { recursive: true });
         if (!existsSync(pdst)) await rename(psrc, pdst);
      } catch { /* previews are regenerated if missing */ }
   }
   return '';
}

// Delete rel recursively, previews included. Returns '' or an error key.
export async function deleteFolder(imagesBase, previewsBase, rel) {
   if (!rel) return 'invalid';
   const dir = path.join(imagesBase, rel);
   if (!existsSync(dir)) return 'missing';
   try { await rm(dir, { recursive: true, force: true }); } catch { return 'failed'; }
   try { await rm(path.join(previewsBase, rel), { recursive: true, force: true }); } catch {}
   return '';
}

// User-facing text for an error key
export const MOVE_ERRORS = {
   invalid:     'Ungültiger Name.',
   same:        'Name bzw. Ziel ist unverändert.',
   into_itself: 'Ein Ordner kann nicht in sich selbst verschoben werden.',
   missing:     'Der Ordner existiert nicht (mehr).',
   exists:      'Am Ziel gibt es bereits einen Ordner mit diesem Namen.',
   no_target:   'Der Zielordner existiert nicht.',
   failed:      'Die Aktion ist fehlgeschlagen.',
};
