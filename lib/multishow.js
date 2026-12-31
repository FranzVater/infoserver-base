// MultiShow: full-screen slideshow with several image tracks. Each show is a doc
// "multishow.<name>" with its configuration in show.json and its images below
// files/. The page itself only holds #[MultiShow]#; the processor builds track
// layout and configuration, the engine is /public/js/multishow/multishow.js.

import { readFile, writeFile, readdir, stat, mkdir, rename } from 'fs/promises';
import { existsSync }    from 'fs';
import { execFile }      from 'node:child_process';
import { promisify }     from 'node:util';
import path              from 'path';
import { config }        from './config.js';

const execFileAsync = promisify(execFile);

export const CONFIG_FILE = 'show.json';
export const IMAGE_DIR   = 'files';
export const THUMB_DIR   = 'thumbs';     // previews for the editor, outside files/
export const DOC_PREFIX  = 'multishow.';

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg']);
export const isImage = name => IMAGE_EXTS.has(path.extname(String(name)).toLowerCase());

// Layouts: K = width/height of the whole stage in units of the image aspect ratio,
// cells as fractions [x, y, w, h] of the stage. "full" fills the window.
export const LAYOUTS = {
   single: { label: '1 Bild',                  k: 1,   cells: [[0, 0, 1, 1]] },
   full:   { label: '1 Bild, fensterfüllend',  k: 0,   cells: [[0, 0, 1, 1]] },
   row2:   { label: '2 Bilder nebeneinander',  k: 2,   cells: [[0, 0, .5, 1], [.5, 0, .5, 1]] },
   main3:  { label: '1 groß, 3 klein rechts',  k: 4/3, cells: [[0, 0, .75, 1], [.75, 0, .25, 1/3], [.75, 1/3, .25, 1/3], [.75, 2/3, .25, 1/3]] },
   grid4:  { label: '4 Bilder (2×2)',          k: 1,   cells: [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]] },
};
export const ASPECTS = { '4:3': 4 / 3, '16:9': 16 / 9, '3:2': 3 / 2, '1:1': 1 };

export function showDir(lang, docdir) { return path.join(config.workbase, lang, docdir); }
const configFile = (lang, docdir) => path.join(showDir(lang, docdir), CONFIG_FILE);

export function defaultConfig() {
   return {
      version: 1,
      layout: 'single', aspect: '4:3', align: 'center',
      background: '#ffffff', backgroundImage: '',
      clockperiod: 1000, changeovertime: 8,
      css: '',
      tracks: [{ series: 0, startnumber: 0, tickdelay: 0, showcaption: true, fade: true, changeovertime: null }],
      series: [{ name: 'Serie 1', changeovertime: null, images: [] }],
   };
}

const int = (v, min, max, dflt) => {
   const n = parseInt(v, 10);
   return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
const optInt = (v, min, max) => (v === null || v === undefined || v === '') ? null : int(v, min, max, null);
const str = (v, max) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);

// Image path relative to the doc folder, always below files/
export function validImagePath(p) {
   const s = String(p ?? '').replace(/^\.\//, '');
   const segs = s.split('/');
   return segs[0] === IMAGE_DIR && segs.length > 1 && !segs.some(x => !x || x === '.' || x === '..' || x.startsWith('.'))
      && isImage(s) ? s : null;
}

// Clean up a configuration from the editor (or an old file): known keys only,
// sane ranges, track list sized to the layout.
export function normalizeConfig(raw) {
   const d = defaultConfig();
   const c = raw && typeof raw === 'object' ? raw : {};
   const layout = LAYOUTS[c.layout] ? c.layout : d.layout;
   const series = (Array.isArray(c.series) ? c.series : []).slice(0, 50).map((s, i) => ({
      name: str(s?.name, 100) || `Serie ${i + 1}`,
      changeovertime: optInt(s?.changeovertime, 1, 3600),
      images: (Array.isArray(s?.images) ? s.images : []).slice(0, 1000)
         .map(im => ({ file: validImagePath(im?.file), text: str(im?.text, 500), changeovertime: optInt(im?.changeovertime, 1, 3600) }))
         .filter(im => im.file),
   }));
   if (!series.length) series.push(d.series[0]);
   const n = LAYOUTS[layout].cells.length;
   const tracksIn = Array.isArray(c.tracks) ? c.tracks : [];
   const tracks = [];
   for (let i = 0; i < n; i++) {
      const t = tracksIn[i] ?? { series: 0, startnumber: i, tickdelay: i };
      tracks.push({
         series:         int(t.series, 0, series.length - 1, 0),
         startnumber:    int(t.startnumber, 0, 9999, 0),
         tickdelay:      int(t.tickdelay, 0, 3600, 0),
         showcaption:    t.showcaption === undefined ? i === 0 : !!t.showcaption && t.showcaption !== '0',
         fade:           t.fade === undefined ? true : !!t.fade && t.fade !== '0',
         changeovertime: optInt(t.changeovertime, 1, 3600),
      });
   }
   const bg = /^#[0-9a-fA-F]{3,8}$/.test(String(c.background ?? '')) ? c.background : d.background;
   return {
      version: 1,
      layout,
      aspect: ASPECTS[c.aspect] ? c.aspect : d.aspect,
      align: c.align === 'left' ? 'left' : 'center',
      background: bg,
      backgroundImage: c.backgroundImage ? (validImagePath(c.backgroundImage) ?? '') : '',
      clockperiod: int(c.clockperiod, 100, 60000, d.clockperiod),
      changeovertime: int(c.changeovertime, 1, 3600, d.changeovertime),
      css: String(c.css ?? '').slice(0, 20000).replace(/<\/style/gi, ''),
      tracks, series,
   };
}

export async function readConfig(lang, docdir) {
   try { return normalizeConfig(JSON.parse(await readFile(configFile(lang, docdir), 'utf8'))); }
   catch { return null; }
}

// Version of the configuration (mtime in ms, 0 = none) — running shows poll it
export async function configVersion(lang, docdir) {
   try { return Math.floor((await stat(configFile(lang, docdir))).mtimeMs); } catch { return 0; }
}

// Atomic write (temp file + rename), so a polling show never reads half a file
export async function writeConfig(lang, docdir, cfg) {
   const file = configFile(lang, docdir);
   const tmp  = `${file}.${process.pid}.tmp`;
   await writeFile(tmp, JSON.stringify(normalizeConfig(cfg), null, 2) + '\n', 'utf8');
   await rename(tmp, file);
   await execFileAsync('chown', ['portal:www-data', file]).catch(() => {});
   return configVersion(lang, docdir);
}

// CSS of the stage and the track cells for a configuration
export function layoutCss(cfg) {
   const L   = LAYOUTS[cfg.layout] ?? LAYOUTS.single;
   const k   = (ASPECTS[cfg.aspect] ?? 4 / 3) * L.k;
   const pct = f => `${+(f * 100).toFixed(4)}%`;
   const stage = L.k === 0
      ? '#ms_stage { position:absolute; left:0; top:0; width:100vw; height:100vh; }'
      : `#ms_stage { position:absolute; top:0; --h: min(100vh, calc(100vw / ${+k.toFixed(6)}));`
        + ` height: var(--h); width: calc(var(--h) * ${+k.toFixed(6)});`
        + ` left: ${cfg.align === 'left' ? '0' : `calc((100vw - var(--h) * ${+k.toFixed(6)}) / 2)`}; }`;
   const cells = L.cells.map(([x, y, w, h], i) =>
      `#track${i + 1} { position:absolute; left:calc(${pct(x)} + 3px); top:calc(${pct(y)} + 3px);`
      + ` width:calc(${pct(w)} - 6px); height:calc(${pct(h)} - 6px); overflow:hidden; }`);
   const bgImg = cfg.backgroundImage ? ` background-image:url("${cfg.backgroundImage}"); background-size:cover; background-position:center;` : '';
   return [
      `html, body { margin:0; padding:0; overflow:hidden; height:100%; }`,
      `body { background-color:${cfg.background};${bgImg} }`,
      stage, ...cells,
   ].join('\n');
}

// All images below files/ (relative to the doc folder), sorted by path
export async function listImages(lang, docdir) {
   const root = path.join(showDir(lang, docdir), IMAGE_DIR);
   const out  = [];
   async function walk(dir, rel) {
      let entries = [];
      try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
         if (e.name.startsWith('.')) continue;
         const p = path.join(dir, e.name), r = `${rel}/${e.name}`;
         let s; try { s = await stat(p); } catch { continue; }
         if (s.isDirectory()) await walk(p, r);
         else if (s.isFile() && isImage(e.name)) out.push({ file: r, mtime: Math.floor(s.mtimeMs) });
      }
   }
   await walk(root, IMAGE_DIR);
   out.sort((a, b) => a.file.localeCompare(b.file, 'de', { numeric: true }));
   return out;
}

// Preview (thumbs/<path below files>) for the editor; regenerated when the image is newer
async function ensureThumb(lang, docdir, img) {
   const src  = path.join(showDir(lang, docdir), img.file);
   const rel  = img.file.slice(IMAGE_DIR.length + 1);
   const dest = path.join(showDir(lang, docdir), THUMB_DIR, rel);
   if (path.extname(src).toLowerCase() === '.svg') return img.file;
   try { if ((await stat(dest)).mtimeMs >= img.mtime) return `${THUMB_DIR}/${rel}`; } catch {}
   try {
      await mkdir(path.dirname(dest), { recursive: true });
      await execFileAsync('convert', [src + '[0]', '-auto-orient', '-thumbnail', '240x240>', '-quality', '80', dest]);
      await execFileAsync('chown', ['-R', 'portal:www-data', path.join(showDir(lang, docdir), THUMB_DIR)]).catch(() => {});
      return `${THUMB_DIR}/${rel}`;
   } catch { return img.file; }
}

// Image list with preview paths; previews are made 4 at a time
export async function listImagesWithThumbs(lang, docdir) {
   const imgs = await listImages(lang, docdir);
   let next = 0;
   async function worker() {
      while (next < imgs.length) { const im = imgs[next++]; im.thumb = await ensureThumb(lang, docdir, im); }
   }
   await Promise.all([worker(), worker(), worker(), worker()]);
   return imgs.map(({ file, thumb }) => ({ file, thumb }));
}

export const showExists = (lang, docdir) => existsSync(showDir(lang, docdir));
