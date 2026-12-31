#!/usr/bin/env node
/**
 * Bringt die .meta-Dateien eines Fotobestands auf den aktuellen Stand
 * (ensurePhotoMeta aus PhotostockAlbum.js): fehlende anlegen, veraltete neu
 * auslesen. Dasselbe passiert sonst beim ersten Anzeigen eines Albums; bei
 * vielen Videos oder Bildern ohne Datum dauert diese erste Anzeige dann lange.
 *
 * Als portal aus /home/portal/infoserver-node/ aufrufen:
 *   node --preserve-symlinks ../infoserver-base/tools/photostock_refresh_meta.js <images-Verzeichnis>
 * z.B. .../works/content/de/FranzV/photos/images
 */

import { readdir } from 'node:fs/promises';
import path        from 'node:path';
import { isMediaFile }     from '../lib/photostock.js';
import { ensurePhotoMeta } from '../processors/PhotostockAlbum.js';

const root = process.argv[2];
if (!root) {
   console.error('Aufruf: photostock_refresh_meta.js <images-Verzeichnis>');
   process.exit(1);
}

let count = 0;
async function walk(dir) {
   let entries;
   try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
   for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { await walk(full); continue; }
      if (!e.isFile() || !isMediaFile(e.name)) continue;
      await ensurePhotoMeta(full, path.join(dir, path.parse(e.name).name + '.meta'));
      if (++count % 500 === 0) console.log(`${count} Dateien …`);
   }
}

await walk(path.resolve(root));
console.log(`fertig: ${count} Dateien geprüft`);
process.exit(0);
