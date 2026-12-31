/**
 * @desc  Renders a photo/video album browser with upload, rename, delete, and caption-edit capabilities.
 * @args  [-album <string>  Album folder path relative to the photostock base.]  [-readonly 1  Suppress write actions.]
 * @example  #[PhotostockAlbum -album meine-fotos]#
 */
import { readdir, readFile, writeFile, rename, unlink, mkdir, stat } from 'fs/promises';
import { existsSync, createReadStream }                        from 'fs';
import path                                                    from 'path';
import { execFile }                                            from 'node:child_process';
import { promisify }                                           from 'node:util';
import { createHash }                                          from 'node:crypto';
import { parseArgs }                                           from '../lib/parseArgs.js';
import { config }                                             from '../lib/config.js';
import { t }                                                  from '../lib/texts.js';
import { sessionMemorySet }                                   from '../lib/session.js';
import { sanitizeName, safeRel, parentRel, folderStats, moveTargets,
         moveFolder, deleteFolder, MOVE_ERRORS, albumTargets, freeName, moveFile,
         isMediaFile, ALBUM_ICON }                         from '../lib/photostock.js';
import { uploadProgressScript, uploadProgressHtml }         from '../lib/uploadProgress.js';
import { ensureLocalDoc }                                     from '../lib/localDoc.js';
import { postOnClick }                                        from '../lib/formHelper.js';

const execFileAsync = promisify(execFile);

const esc        = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const urlEncPath = s => String(s ?? '').replace(/ /g,'%20').replace(/\+/g,'%2B').replace(/&/g,'%26');
const urlEncFull = s => String(s ?? '').replace(/ /g,'%20').replace(/\+/g,'%2B').replace(/&/g,'%26').replace(/\//g,'%2F');

const VIDEO_EXTS = new Set(['.mp4','.mov','.webm','.avi','.mkv']);

function parseIni(text) {
   const data = {};
   let section = '';
   for (const raw of String(text ?? '').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith(';') || line.startsWith('#')) continue;
      const secM = line.match(/^\[(.+)\]$/);
      if (secM) { section = secM[1].trim(); continue; }
      const eq = line.indexOf('=');
      if (eq > 0 && section) {
         if (!data[section]) data[section] = {};
         data[section][line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
      }
   }
   return data;
}

const META_DEFAULTS = {
   Title:'', Headline:'', Description:'', DateTime:'', City:'', Location:'',
   Country:'', CountryCode:'', TagsList:'', Identifier:'', Rights:'',
   Persons:'', Events:'', Tags:'', GeneIndividuals:'',
   GPSLatitude:'', GPSLongitude:'', GPSLatitudeRef:'', GPSLongitudeRef:'',
   GPSAltitude:'', GPSAltitudeRef:'',
};

// Parse exiftool DMS string like "50 deg 2' 59.00\" N" → decimal degrees
function parseDMS(s) {
   const m = /(\d+)\s+deg\s+(\d+)'\s*([\d.]+)"\s*([NSEW]?)/i.exec(String(s ?? ''));
   if (!m) return null;
   let d = parseFloat(m[1]) + parseFloat(m[2]) / 60 + parseFloat(m[3]) / 3600;
   if (m[4].toUpperCase() === 'S' || m[4].toUpperCase() === 'W') d = -d;
   return d;
}

// Build GPS display HTML and short decimal string from meta object
function formatGPS(meta, lang) {
   const lat = parseDMS(meta.GPSLatitude);
   const lon = parseDMS(meta.GPSLongitude);
   if (lat === null || lon === null) return { display: '', short: '' };

   const latRef    = lat >= 0 ? 'N' : 'S';
   const lonRef    = lon >= 0 ? 'E' : 'W';
   const latAbs    = Math.abs(lat).toFixed(6);
   const lonAbs    = Math.abs(lon).toFixed(6);
   const latMinus  = lat < 0 ? '-' : '';
   const lonMinus  = lon < 0 ? '-' : '';
   const short     = `${latMinus}${latAbs},${lonMinus}${lonAbs}`;

   const alt = meta.GPSAltitude ? ` ${esc(meta.GPSAltitude)}` : '';
   const osmUrl   = `http://openstreetmap.org/?mlat=${latMinus}${latAbs}&amp;mlon=${lonMinus}${lonAbs}&amp;zoom=16&amp;layers=M`;
   const gmapUrl  = `https://www.google.de/maps?q=${latAbs}${latRef},${lonAbs}${lonRef}&amp;zoom=16`;
   const gsatUrl  = `https://www.google.de/maps?q=${latAbs}${latRef},${lonAbs}${lonRef}&amp;zoom=16&amp;t=h`;
   const geUrl    = `https://earth.google.com/web/search/${latAbs}${latRef}+${lonAbs}${lonRef}`;

   const display =
      `(${latAbs}&deg;&nbsp;${latRef}, ${lonAbs}&deg;&nbsp;${lonRef})${alt}` +
      ` <span class="maplinks">` +
      ` (<a href="${osmUrl}" target="osmmap">${t('photostock_link_osm', lang, 'Open Street Map')}</a>)` +
      ` (<a href="${gmapUrl}" target="googlemap">${t('photostock_link_gmap', lang, 'Google Maps Karte')}</a>)` +
      ` (<a href="${gsatUrl}" target="googlemap">${t('photostock_link_gsat', lang, 'Google Maps Sat')}</a>)` +
      ` (<a href="${geUrl}" target="googlemap">${t('photostock_link_gearth', lang, 'Google Earth')}</a>)` +
      `</span>`;

   return { display, short };
}

// Aufnahmedatum für das Feld "Datum": DateTime ist das (bearbeitbare)
// ACDSee-Feld und bei Kamera- und Handybildern leer; dann gilt das
// EXIF-Aufnahmedatum.
// Reihenfolge: eigenes Datum, EXIF-Aufnahme, EXIF/QuickTime-Erstellung,
// IPTC/XMP DateCreated (nur wenn es nicht der Tag der letzten Bearbeitung ist).
export function captureDate(m) {
   // nur echte Daten (Jahr ≥ 1000); ungültige kommen als "0000:00:00" oder ":  :"
   const ok = v => { v = String(v ?? '').trim(); return /^[1-9]\d{3}/.test(v) ? v : ''; };
   return ok(m.DateTime) || ok(m.DateTimeOriginal) || ok(m.CreateDate) || ok(m.DateCreated);
}

async function readMeta(metaFile) {
   try {
      const ini  = parseIni(await readFile(metaFile, 'utf8'));
      const meta = { ...META_DEFAULTS, ...(ini['Meta'] ?? {}) };
      meta.DateTime = captureDate(meta);
      return meta;
   } catch { return { ...META_DEFAULTS }; }
}

async function getPhotos(albumDir) {
   let files = [];
   try {
      const entries = await readdir(albumDir, { withFileTypes: true });
      files = entries
         .filter(e => e.isFile() && isMediaFile(e.name))
         .map(e => e.name).sort();
   } catch { return []; }

   try {
      const sortFile = path.join(albumDir, 'album.sort');
      const content  = await readFile(sortFile, 'utf8');
      const eol      = content.includes('\r\n') ? '\r\n' : '\n';
      const sortLines = content.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const fileSet  = new Set(files);
      const ordered  = sortLines.filter(f => fileSet.has(f));
      const rest     = files.filter(f => !new Set(ordered).has(f));
      if (rest.length) {
         const tail = (content.endsWith(eol) ? content : content + eol) + rest.join(eol) + eol;
         await writeFile(sortFile, tail, 'utf8');
         await execFileAsync('chown', ['portal:www-data', sortFile]).catch(() => {});
      }
      return [...ordered, ...rest];
   } catch { return files; }
}

// Remove (new name null) or rename entries in album.sort, keeping order and
// line endings. Without album.sort there is nothing to do.
async function editAlbumSort(albumDir, changes) {
   const sortFile = path.join(albumDir, 'album.sort');
   let text;
   try { text = await readFile(sortFile, 'utf8'); } catch { return; }
   const eol = text.includes('\r\n') ? '\r\n' : '\n';
   const out = [];
   for (const line of text.split(/\r?\n/)) {
      const name = line.trim();
      if (!changes.has(name)) { out.push(line); continue; }
      if (changes.get(name)) out.push(changes.get(name));
   }
   const next = out.join(eol);
   if (next !== text) { try { await writeFile(sortFile, next, 'utf8'); } catch {} }
}

// Vorschaubilder von Videos sind immer JPGs (ein einzelnes extrahiertes
// Frame) und können daher nicht denselben Dateinamen wie das Quellvideo
// tragen — die Endung bestimmt beim Ausliefern den Content-Type
// (reply.type(mime) in server.js), ein als .mp4 benanntes JPG würde vom
// Browser als Video-Content-Type ausgeliefert und nicht als <img> gerendert.
function previewFilename(pic) {
   return VIDEO_EXTS.has(path.extname(pic).toLowerCase())
      ? `${path.parse(pic).name}.jpg`
      : pic;
}

async function ensurePreview(previewfsdir, srcFile, pic) {
   const dest   = path.join(previewfsdir, previewFilename(pic));
   // Neu erzeugen, wenn das Original neuer ist (unter gleichem Namen ersetzt)
   try {
      const [src, prev] = await Promise.all([stat(srcFile), stat(dest)]);
      if (prev.mtimeMs >= src.mtimeMs) return true;
   } catch {}
   const isVideo = VIDEO_EXTS.has(path.extname(pic).toLowerCase());
   try {
      await mkdir(previewfsdir, { recursive: true });
      if (isVideo) {
         // Erstes Frame (bei 1s, falls das Video so kurz ist notfalls das
         // allererste) extrahieren und auf Thumbnail-Größe skalieren.
         try {
            await execFileAsync('ffmpeg', [
               '-y', '-ss', '00:00:01', '-i', srcFile,
               '-frames:v', '1',
               '-vf', 'scale=200:200:force_original_aspect_ratio=decrease',
               dest,
            ]);
         } catch {
            await execFileAsync('ffmpeg', [
               '-y', '-i', srcFile,
               '-frames:v', '1',
               '-vf', 'scale=200:200:force_original_aspect_ratio=decrease',
               dest,
            ]);
         }
      } else {
         await execFileAsync('convert', [
            srcFile,
            '-auto-orient',
            '-thumbnail', '200x200>',
            '-quality', '80',
            dest,
         ]);
      }
      await execFileAsync('chown', ['portal:www-data', dest]);
      return true;
   } catch {
      return false;
   }
}

async function previewUrl(previewfsdir, previewsurl, storageurl, albumfsdir, pic) {
   const ok = await ensurePreview(previewfsdir, path.join(albumfsdir, pic), pic);
   return ok ? `${previewsurl}/${esc(previewFilename(pic))}` : `${storageurl}/${esc(pic)}`;
}

// ── Meta + sort generation ────────────────────────────────────────────────────

const EXIF_ITEM_NAMES = `[ExifItemNames]

Description=xmp:Description
Headline=xmp:Headline
Title=xmp:Title
DateTime=xmp-acdsee:DateTime
City=xmp:City
Location=xmp:Location
Country=xmp:Country
CountryCode=xmp:CountryCode
TagsList=xmp:TagsList
Identifier=xmp-dc:Identifier
Rights=xmp:Rights
RegionName=xmp-mwg-rs:RegionName
RegionType=xmp-mwg-rs:RegionType
RegionAreaW=xmp-mwg-rs:RegionAreaW
RegionAreaH=xmp-mwg-rs:RegionAreaH
RegionAreaX=xmp-mwg-rs:RegionAreaX
RegionAreaY=xmp-mwg-rs:RegionAreaY
RegionAppliedToDimensionsH=xmp-mwg-rs:RegionAppliedToDimensionsH
RegionAppliedToDimensionsW=xmp-mwg-rs:RegionAppliedToDimensionsW
RegionAreaUnit=xmp-mwg-rs:RegionAreaUnit
RegionAppliedToDimensionsUnit=xmp-mwg-rs:RegionAppliedToDimensionsUnit
GPSLatitudeRef=GPSLatitudeRef
GPSLongitudeRef=GPSLongitudeRef
GPSLatitude=GPSLatitude
GPSLongitude=GPSLongitude
GPSAltitude=GPSAltitude
GPSAltitudeRef=GPSAltitudeRef
FileModifyDate=FileModifyDate
CreateDate=CreateDate
DateTimeOriginal=DateTimeOriginal
DateCreated=DateCreated
`;

function computeHash(filePath) {
   return new Promise((resolve, reject) => {
      const h = createHash('sha256');
      createReadStream(filePath)
         .on('data', d => h.update(d))
         .on('end',  () => resolve(h.digest('hex').toUpperCase()))
         .on('error', reject);
   });
}

function buildMetaContent(f) {
   return EXIF_ITEM_NAMES + [
      '[Meta]', '',
      `Description=${f.Description ?? ''}`,
      `Headline=${f.Headline ?? ''}`,
      `Title=${f.Title ?? ''}`,
      `DateTime=${f.DateTime ?? ''}`,
      `City=${f.City ?? ''}`,
      `Location=${f.Location ?? ''}`,
      `Country=${f.Country ?? ''}`,
      `CountryCode=${f.CountryCode ?? ''}`,
      `TagsList=${f.TagsList ?? ''}`,
      `Identifier=${f.Identifier ?? ''}`,
      `Rights=${f.Rights ?? ''}`,
      `RegionName=${f.RegionName ?? ''}`,
      `RegionType=${f.RegionType ?? ''}`,
      `RegionAreaW=${f.RegionAreaW ?? ''}`,
      `RegionAreaH=${f.RegionAreaH ?? ''}`,
      `RegionAreaX=${f.RegionAreaX ?? ''}`,
      `RegionAreaY=${f.RegionAreaY ?? ''}`,
      `RegionAppliedToDimensionsH=${f.RegionAppliedToDimensionsH ?? ''}`,
      `RegionAppliedToDimensionsW=${f.RegionAppliedToDimensionsW ?? ''}`,
      `RegionAreaUnit=${f.RegionAreaUnit ?? ''}`,
      `RegionAppliedToDimensionsUnit=${f.RegionAppliedToDimensionsUnit ?? ''}`,
      `GPSLatitudeRef=${f.GPSLatitudeRef ?? ''}`,
      `GPSLongitudeRef=${f.GPSLongitudeRef ?? ''}`,
      `GPSLatitude=${f.GPSLatitude ?? ''}`,
      `GPSLongitude=${f.GPSLongitude ?? ''}`,
      `GPSAltitude=${f.GPSAltitude ?? ''}`,
      `GPSAltitudeRef=${f.GPSAltitudeRef ?? ''}`,
      `GeneIndividuals=${f.GeneIndividuals ?? ''}`,
      `Persons=${f.Persons ?? ''}`,
      `Tags=${f.Tags ?? ''}`,
      `FileModifyDate=${f.FileModifyDate ?? ''}`,
      `CreateDate=${f.CreateDate ?? ''}`,
      `DateTimeOriginal=${f.DateTimeOriginal ?? ''}`,
      `DateCreated=${f.DateCreated ?? ''}`,
      `Events=${f.Events ?? ''}`,
      `Hash=${f.Hash ?? ''}`,
      `MetaVersion=${META_VERSION}`,
   ].join('\n') + '\n';
}

// Fields taken freshly from the image on every (re)generation; all others keep
// a value already present in the .meta (manual edits survive a refresh).
const EXIF_FRESH = new Set(['GPSLatitudeRef', 'GPSLongitudeRef', 'GPSLatitude', 'GPSLongitude',
   'GPSAltitude', 'GPSAltitudeRef', 'FileModifyDate', 'CreateDate', 'DateTimeOriginal', 'DateCreated', 'Hash']);

// 2: Video-Zeiten in Ortszeit (QuickTimeUTC), DateCreated, DateTime aus EXIF.
// Ältere .meta von Videos und von Bildern ohne Datum werden einmal neu gelesen.
const META_VERSION = '2';

// exiftool placeholders for empty GPS blocks (e.g. location removed by Android)
const EXIF_EMPTY = new Set(['Unknown ()', 'undef']);

// Create the .meta of a photo, or refresh it when it is incomplete (no Hash,
// e.g. after a failed exiftool run), older than the image (re-upload, rotation)
// or from before META_VERSION with a date that may be wrong or missing.
export async function ensurePhotoMeta(imgFile, metaFile) {
   let existing = null;
   try { existing = parseIni(await readFile(metaFile, 'utf8')); } catch { /* file missing */ }
   const staleDate = existing?.Meta && existing.Meta.MetaVersion !== META_VERSION
                  && (VIDEO_EXTS.has(path.extname(imgFile).toLowerCase()) || !captureDate(existing.Meta));
   if (existing?.ExifItemNames && existing.Meta?.Hash && !staleDate) {
      try {
         const [img, meta] = await Promise.all([stat(imgFile), stat(metaFile)]);
         if (img.mtimeMs <= meta.mtimeMs) return;   // up to date
      } catch { return; }
   }
   const keep = { ...(existing?.Meta ?? {}) };
   // DateTime, das nur aus dem EXIF-Datum übernommen wurde, neu berechnen
   // (bei Videos war es UTC); ein eigenes Datum bleibt.
   if (keep.DateTime && [keep.CreateDate, keep.DateTimeOriginal, keep.DateCreated].includes(keep.DateTime))
      keep.DateTime = '';

   let exif = {};
   try {
      const { stdout } = await execFileAsync('exiftool', [
         '-j', '-d', '%Y-%m-%d %H:%M:%S', '-api', 'QuickTimeUTC',
         '-Title', '-Headline', '-Description',
         '-XMP-acdsee:DateTime',
         '-City', '-Location', '-Sub-location', '-Country', '-CountryCode',
         '-TagsList', '-Identifier', '-Rights',
         '-GPSLatitudeRef', '-GPSLongitudeRef',
         '-GPSLatitude', '-GPSLongitude',
         '-GPSAltitude', '-GPSAltitudeRef',
         '-CreateDate', '-DateTimeOriginal', '-FileModifyDate',
         '-DateTimeCreated', '-DateCreated', '-ModifyDate',
         imgFile,
      ]);
      exif = JSON.parse(stdout)[0] ?? {};
   } catch {}

   const hash = await computeHash(imgFile).catch(() => '');
   const raw  = k => { const v = String(exif[k] ?? ''); return EXIF_EMPTY.has(v) ? '' : v; };
   const kept = k => EXIF_EMPTY.has(keep[k]) ? '' : (keep[k] || '');
   const g    = k => EXIF_FRESH.has(k) ? (raw(k) || kept(k)) : (kept(k) || raw(k));
   // IPTC: DateTimeCreated (zusammengesetzt aus Datum und Uhrzeit) vor DateCreated.
   // Bildbearbeitungen (Scans) setzen es oft auf den Tag der Bearbeitung —
   // dann ist es kein Aufnahmedatum und bleibt leer.
   const created  = raw('DateTimeCreated') || raw('DateCreated');
   const modified = raw('ModifyDate');
   exif.DateCreated = created && created.slice(0, 10) !== modified.slice(0, 10) ? created : '';
   const date = captureDate({ DateTime: g('DateTime'), DateTimeOriginal: g('DateTimeOriginal'),
                              CreateDate: g('CreateDate'), DateCreated: g('DateCreated') });

   try {
      await writeFile(metaFile, buildMetaContent({
         ...keep,                                   // Persons, Tags, Events, Regions, …
         Description: g('Description'), Headline: g('Headline'), Title: g('Title'),
         DateTime: date, City: g('City'),
         Location: g('Location') || g('Sub-location'),
         Country: g('Country'), CountryCode: g('CountryCode'),
         TagsList: g('TagsList'), Identifier: g('Identifier'), Rights: g('Rights'),
         GPSLatitudeRef: g('GPSLatitudeRef'), GPSLongitudeRef: g('GPSLongitudeRef'),
         GPSLatitude: g('GPSLatitude'), GPSLongitude: g('GPSLongitude'),
         GPSAltitude: g('GPSAltitude'), GPSAltitudeRef: g('GPSAltitudeRef'),
         FileModifyDate: g('FileModifyDate'), CreateDate: g('CreateDate'),
         DateTimeOriginal: g('DateTimeOriginal'), DateCreated: g('DateCreated'),
         Hash: hash || keep.Hash || '',
      }), 'utf8');
      await execFileAsync('chown', ['portal:www-data', metaFile]);
   } catch {}
}

// ── Tag lists (from photostock.ini) ──────────────────────────────────────────

let _tagsCache = null;

async function readPhotostockTags(docdir, lang) {
   if (_tagsCache) return _tagsCache;
   const globalIni = path.join(config.instanceDir, 'siteadmin', 'config', 'photostock.ini');
   const albumIni  = path.join(config.workbase, lang, docdir, 'photos', 'tags.ini');
   let merged = { Persons: {}, Events: {}, Countries: {}, Tags: {} };
   for (const iniPath of [globalIni, albumIni]) {
      try {
         const ini = parseIni(await readFile(iniPath, 'utf8'));
         for (const sec of ['Persons', 'Events', 'Countries', 'Tags'])
            if (ini[sec]) Object.assign(merged[sec], ini[sec]);
      } catch {}
   }
   _tagsCache = merged;
   return merged;
}

async function addTagToAlbumIni(docdir, lang, section, sym, displayName) {
   const iniPath = path.join(config.workbase, lang, docdir, 'photos', 'tags.ini');
   let ini = {};
   try { ini = parseIni(await readFile(iniPath, 'utf8')); } catch {}
   if (!ini[section]) ini[section] = {};
   ini[section][sym] = displayName;
   // Rebuild file
   let out = '';
   for (const [sec, entries] of Object.entries(ini)) {
      out += `[${sec}]\n\n`;
      for (const [k, v] of Object.entries(entries)) out += `${k}=${v}\n`;
      out += '\n';
   }
   try {
      await writeFile(iniPath, out, 'utf8');
      await execFileAsync('chown', ['portal:www-data', iniPath]);
   } catch {}
   _tagsCache = null; // invalidate cache
}

function sanitizeSym(name) {
   return name.replace(/[^a-zA-Z0-9_äöüÄÖÜß]/g, '').slice(0, 40) || 'Tag' + Date.now();
}

// ── Meta edit form ────────────────────────────────────────────────────────────

function makeSelectOpts(map, storedDisplayNames) {
   const sel = new Set(
      String(storedDisplayNames ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
   );
   return Object.entries(map)
      .map(([k, v]) => {
         const chosen = sel.has(v.toLowerCase()) ? ' selected' : '';
         return `<option value="${esc(k)}"${chosen}>${esc(v)}</option>`;
      }).join('');
}

function makeMetaForm(tags, meta, lang) {
   const g  = k => String(meta[k] ?? '');
   const R  = (label, content) =>
      `<tr><td style="padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top">${esc(label)}:</td>`
      + `<td style="padding:2px 0;width:100%">${content}</td></tr>\n`;
   const TI = (id, val) =>
      `<input type="text" id="form_${id}_0" name="${id}" value="${esc(val)}" style="width:100%">`;
   const TA = (id, val) =>
      `<textarea id="form_${id}_0" name="${id}" rows="3" style="width:100%">${esc(val)}</textarea>`;
   const S1 = (id, opts) =>
      `<select id="form_${id}_0" name="${id}" class="chosen-select" style="width:100%">`
      + `<option value=""></option>${opts}</select>`;
   const SM = (id, opts) =>
      `<select id="form_${id}_0" name="${id}" class="chosen-select-multi" multiple="multiple" style="width:100%">`
      + opts + `</select>`;

   let h = `<table id="metaform" style="width:100%;border-collapse:collapse;margin-top:0.5em">\n`;
   h += R(t('photostock_label_title',       lang, 'Titel'),          TI('meta_Title',       g('Title')));
   h += R(t('photostock_label_headline',    lang, 'Headline'),       TI('meta_Headline',    g('Headline')));
   h += R(t('photostock_label_description', lang, 'Beschreibung'),   TA('meta_Description', g('Description')));
   h += R(t('photostock_label_date',        lang, 'Datum'),          TI('meta_DateTime',    g('DateTime')));
   h += R(t('photostock_label_city',        lang, 'Ort'),            TI('meta_City',        g('City')));
   h += R(t('photostock_label_location',    lang, 'Lokalität'),      TI('meta_Location',    g('Location')));
   h += R(t('photostock_label_country',     lang, 'Land'),           S1('meta_CountryCode', makeSelectOpts(tags.Countries, g('CountryCode'))));
   h += R(t('photostock_label_events',      lang, 'Ereignisse'),     SM('meta_Events',      makeSelectOpts(tags.Events,   g('Events'))));
   h += R(t('photostock_label_new_event',   lang, 'Neues Ereignis'), TI('meta_NewEvent',    ''));
   h += R(t('photostock_label_persons',     lang, 'Personen'),       SM('meta_Persons',     makeSelectOpts(tags.Persons,  g('Persons'))));
   h += R(t('photostock_label_new_person',  lang, 'Neue Person'),    TI('meta_NewPerson',   ''));
   h += R(t('photostock_label_tags',        lang, 'Tags'),           SM('meta_Tags',        makeSelectOpts(tags.Tags,     g('Tags'))));
   h += R(t('photostock_label_new_tag',     lang, 'Neuer Tag'),      TI('meta_NewTag',      ''));
   h += R(t('photostock_label_geo',         lang, 'GEO'),            TI('meta_GPS',         ''));
   const RO = (label, id) =>
      `<tr><td style="padding:3px 8px 3px 0;white-space:nowrap;vertical-align:top;color:#888">${esc(label)}:</td>`
      + `<td style="padding:2px 0;width:100%"><input type="text" id="${id}" name="${id}" value="" readonly`
      + ` style="width:100%;background:#f4f4f4;color:#555;border:1px solid #ddd;"></td></tr>\n`;
   h += `<tr><td colspan="2"><hr style="border:none;border-top:1px solid #ddd;margin:0.4em 0"></td></tr>\n`;
   h += RO(t('photostock_label_filename', lang, 'Dateiname'), 'form_FileName');
   h += RO(t('photostock_label_path',     lang, 'Pfad'),      'form_FilePath');
   h += `</table>\n`;
   return h;
}

async function ensureAlbumSort(albumfsdir) {
   const sortFile = path.join(albumfsdir, 'album.sort');
   if (existsSync(sortFile)) return;
   let files = [];
   try {
      const entries = await readdir(albumfsdir, { withFileTypes: true });
      files = entries
         .filter(e => e.isFile() && isMediaFile(e.name))
         .map(e => e.name).sort();
   } catch { return; }
   if (!files.length) return;
   try {
      await writeFile(sortFile, files.join('\n') + '\n', 'utf8');
      await execFileAsync('chown', ['portal:www-data', sortFile]);
   } catch {}
}

function fmtSize(bytes) {
   if (bytes < 1024)         return `${bytes} B`;
   if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
   return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// SVGs for the tab buttons injected into .control
const SVG_GALLERY = '<svg width="30" height="30" viewBox="0 0 24 24" fill="white" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="2" width="9" height="9" rx="1"/><rect x="13" y="2" width="9" height="9" rx="1"/><rect x="2" y="13" width="9" height="9" rx="1"/><rect x="13" y="13" width="9" height="9" rx="1"/></svg>';
const SVG_FILES   = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" xmlns="http://www.w3.org/2000/svg"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="7" y1="9" x2="17" y2="9"/><line x1="7" y1="13" x2="17" y2="13"/><line x1="7" y1="17" x2="12" y2="17"/></svg>';
const SVG_EDIT    = '<svg width="30" height="30" viewBox="0 0 24 24" fill="white" xmlns="http://www.w3.org/2000/svg"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';

export default async function PhotostockAlbum(ctx, argsStr) {
   const p    = ctx.params ?? {};
   const opts = parseArgs(argsStr ?? '', p);

   const album   = p.album  ?? opts.album  ?? '';
   const view    = p.view   ?? opts.view   ?? 'gallery';
   const editP   = p.edit   ?? opts.edit   ?? '0';
   const isEdit  = editP === '1' || editP === 'true';
   const isGallery = view !== 'files';

   const mayCreate = ((ctx.permissions ?? 0) & 28) !== 0;

   const { lang, docdir } = ctx;
   const T = (s, f) => t(s, lang, f);
   const photofilebase   = path.join(config.workbase, lang, docdir, 'photos', 'images');
   const previewfilebase = path.join(config.workbase, lang, docdir, 'photos', 'previews');

   const pageUrl    = ctx.url?.split('?')[0] ?? '';
   const dirUrl     = pageUrl.replace(/\/[^/]+$/, '');
   const photobase  = `${dirUrl}/photos/images`;
   const previewbase= `${dirUrl}/photos/previews`;

   const cleanalbum  = album.replace(/^\.\//, '');
   if (cleanalbum.split(/[\\/]/).includes('..')) return '';
   const albumfsdir  = cleanalbum ? path.join(photofilebase, cleanalbum) : photofilebase;
   const albumEnc    = urlEncFull(album);
   const useSkin     = p.skin         ?? 'skin.site';
   const usePT       = p.pagetemplate ?? 'pt_photostock';

   const tabBase    = `${pageUrl}?album=${albumEnc}&skin=${useSkin}&pagetemplate=${usePT}`;
   const galleryUrl = `${tabBase}&view=gallery`;
   const filesUrl   = `${tabBase}&view=files`;
   const editUrl    = isEdit ? `${tabBase}&view=gallery&edit=0` : `${tabBase}&view=gallery&edit=1`;
   const editTip    = isEdit ? T('photostock_tab_edit_off', 'Bearbeiten beenden') : T('photostock_tab_edit_on', 'Bearbeiten');

   // ── Album management (POST only): rename, move, delete the current album ──
   const albumAction = mayCreate && cleanalbum ? String(ctx.body?.pstAction ?? '') : '';
   // every change below (album actions, ?action=…) writes into the doc folder
   if (mayCreate && (albumAction || p.action)) await ensureLocalDoc(lang, docdir);
   if (albumAction) {
      const say     = async msg => { if (ctx.session?.sid) await sessionMemorySet(ctx.session.sid, 'Message', msg); };
      const errMsg  = key => T(`photostock_err_${key}`, MOVE_ERRORS[key] ?? MOVE_ERRORS.failed);
      const aname   = path.basename(cleanalbum);
      const viewUrl = rel => `${pageUrl}?album=${urlEncFull(rel)}&skin=${useSkin}&pagetemplate=${usePT}&view=gallery&edit=1`;
      if (albumAction === 'albumRename' || albumAction === 'albumMove') {
         let to = '', err = '';
         if (albumAction === 'albumRename') {
            const name = sanitizeName(ctx.body.newname);
            to = name ? [parentRel(cleanalbum), name].filter(Boolean).join('/') : '';
         } else {
            const dest = safeRel(ctx.body.dest);
            if (dest === null) err = 'no_target';
            else to = [dest, aname].filter(Boolean).join('/');
         }
         err = err || await moveFolder(photofilebase, previewfilebase, cleanalbum, to);
         if (err) {
            await say(errMsg(err));
            ctx.redirect = viewUrl(cleanalbum);
         } else {
            await say(albumAction === 'albumRename'
               ? `${T('photostock_label_album', 'Album')} „${esc(aname)}“ ${T('photostock_msg_renamed_to', 'umbenannt in')} „${esc(path.basename(to))}“.`
               : `${T('photostock_label_album', 'Album')} „${esc(aname)}“ ${T('photostock_msg_moved_to', 'verschoben nach')} „${esc(parentRel(to) || T('photostock_label_top', 'Start'))}“.`);
            ctx.redirect = viewUrl(to);
         }
      } else if (albumAction === 'albumDelete' && ctx.body.confirm === '1') {
         const err = await deleteFolder(photofilebase, previewfilebase, cleanalbum);
         await say(err ? errMsg(err) : `${T('photostock_label_album', 'Album')} „${esc(aname)}“ ${T('photostock_msg_deleted', 'gelöscht.')}`);
         ctx.redirect = err ? viewUrl(cleanalbum)
            : `${dirUrl}/photos.html?layout=levels&album=${urlEncFull(parentRel(cleanalbum))}&skin=${useSkin}&pagetemplate=pt_photostock`;
      }
      if (ctx.redirect) return '';
   }

   // ── Mutation: save metadata ───────────────────────────────────────────────
   if (isEdit && mayCreate && p.action === 'sendMetaPhoto') {
      const selected = getSelectedPhotos();
      if (selected.length) {
         const toNames = async (symArr, section, newName) => {
            const tags = await readPhotostockTags(docdir, lang);
            const map  = tags[section] ?? {};
            const names = (Array.isArray(symArr) ? symArr : String(symArr ?? '').split(','))
               .map(s => s.trim()).filter(Boolean)
               .map(sym => map[sym] ?? sym);
            if (newName) {
               const sym = sanitizeSym(newName);
               await addTagToAlbumIni(docdir, lang, section, sym, newName);
               names.push(newName);
            }
            return [...new Set(names)].join(',');
         };

         const tags       = await readPhotostockTags(docdir, lang);
         const ccCode     = String(p.meta_CountryCode ?? '').trim();
         const countryVal = tags.Countries[ccCode] ?? '';
         const newPersons = await toNames(p.meta_Persons ?? [], 'Persons', String(p.meta_NewPerson ?? '').trim());
         const newEvents  = await toNames(p.meta_Events  ?? [], 'Events',  String(p.meta_NewEvent  ?? '').trim());
         const newTags    = await toNames(p.meta_Tags     ?? [], 'Tags',    String(p.meta_NewTag    ?? '').trim());

         for (const fname of selected) {
            const safe = path.basename(fname);
            if (!safe || safe.includes('..')) continue;
            const metaFile = path.join(albumfsdir, path.parse(safe).name + '.meta');
            const existing = await readMeta(metaFile);
            const updated = {
               ...existing,
               Title:       String(p.meta_Title       ?? existing.Title       ?? ''),
               Headline:    String(p.meta_Headline    ?? existing.Headline    ?? ''),
               Description: String(p.meta_Description ?? existing.Description ?? ''),
               DateTime:    String(p.meta_DateTime    ?? existing.DateTime    ?? ''),
               City:        String(p.meta_City        ?? existing.City        ?? ''),
               Location:    String(p.meta_Location    ?? existing.Location    ?? ''),
               CountryCode: ccCode,
               Country:     countryVal || existing.Country || '',
               Persons:     newPersons,
               Events:      newEvents,
               Tags:        newTags,
            };
            try {
               await writeFile(metaFile, buildMetaContent(updated), 'utf8');
               await execFileAsync('chown', ['portal:www-data', metaFile]);
            } catch {}
         }
      }
   }

   // ── Mutations (files view) ────────────────────────────────────────────────
   if (mayCreate && p.action === 'saveAlbumSort') {
      const sortFile = path.join(albumfsdir, 'album.sort');
      const content  = String(p.albumsort_content ?? '');
      try {
         await writeFile(sortFile, content, 'utf8');
         await execFileAsync('chown', ['portal:www-data', sortFile]);
      } catch {}
   }
   if (mayCreate && p.action === 'rebuildAlbumSort') {
      const sortFile = path.join(albumfsdir, 'album.sort');
      try {
         const entries = await readdir(albumfsdir, { withFileTypes: true });
         const names   = entries.filter(e => e.isFile() && isMediaFile(e.name)).map(e => e.name);
         const withDate = await Promise.all(names.map(async n => {
            const meta = await readMeta(path.join(albumfsdir, path.parse(n).name + '.meta'));
            return { n, dt: meta.DateTime || '' };
         }));
         withDate.sort((a, b) => {
            if (a.dt && b.dt) return a.dt.localeCompare(b.dt);
            if (a.dt) return -1;
            if (b.dt) return  1;
            return a.n.localeCompare(b.n);
         });
         const files = withDate.map(x => x.n);
         await writeFile(sortFile, files.join('\n') + (files.length ? '\n' : ''), 'utf8');
         await execFileAsync('chown', ['portal:www-data', sortFile]);
      } catch {}
   }
   if (mayCreate && p.action === 'deleteFile' && p.filename) {
      const fname = path.basename(p.filename);
      if (fname && !fname.includes('..')) {
         try { await unlink(path.join(albumfsdir, fname)); } catch {}
         try { await unlink(path.join(albumfsdir, path.parse(fname).name + '.meta')); } catch {}
         try { await unlink(path.join(previewfilebase, cleanalbum, previewFilename(fname))); } catch {}
         if (!existsSync(path.join(albumfsdir, fname))) await editAlbumSort(albumfsdir, new Map([[fname, null]]));
      }
   }
   if (mayCreate && p.action === 'renameFile' && p.oldname && p.newname) {
      const old = path.basename(p.oldname);
      const neo = path.basename(p.newname);
      if (old && neo && !old.includes('..') && !neo.includes('..') && !neo.includes('/')) {
         const srcF = path.join(albumfsdir, old);
         const dstF = path.join(albumfsdir, neo);
         if (existsSync(srcF) && !existsSync(dstF)) {
            try { await rename(srcF, dstF); await editAlbumSort(albumfsdir, new Map([[old, neo]])); } catch {}
            const oldMeta = path.join(albumfsdir, path.parse(old).name + '.meta');
            const newMeta = path.join(albumfsdir, path.parse(neo).name + '.meta');
            try { await rename(oldMeta, newMeta); } catch {}
            const srcP = path.join(previewfilebase, cleanalbum, previewFilename(old));
            const dstP = path.join(previewfilebase, cleanalbum, previewFilename(neo));
            try { await rename(srcP, dstP); } catch {}
         }
      }
   }

   // ── Gallery mutations (rotate, flip, delete, symbol) ─────────────────────
   function getSelectedPhotos() {
      const sel = [];
      let i = 0;
      while (p[`previewpic_${i}`] !== undefined) {
         const val = p[`preview_${i}`];
         const checked = Array.isArray(val) ? val.includes('true') : val === 'true';
         if (checked) sel.push(String(p[`previewpic_${i}`]));
         i++;
      }
      return sel;
   }

   if (isEdit && mayCreate && p.action === 'deletePhoto') {
      const gone = new Map();
      for (const fname of getSelectedPhotos()) {
         const safe = path.basename(fname);
         if (!safe || safe.includes('..')) continue;
         try { await unlink(path.join(albumfsdir, safe)); } catch {}
         try { await unlink(path.join(albumfsdir, path.parse(safe).name + '.meta')); } catch {}
         try { await unlink(path.join(previewfilebase, cleanalbum, previewFilename(safe))); } catch {}
         if (!existsSync(path.join(albumfsdir, safe))) gone.set(safe, null);
      }
      if (gone.size) await editAlbumSort(albumfsdir, gone);
   }

   // Ausgewählte Bilder samt .meta und Vorschau in ein anderes Album verschieben.
   // Gleichnamige Dateien im Ziel bleiben erhalten, das verschobene Bild
   // bekommt dann einen freien Namen ("name (2).jpg").
   if (isEdit && mayCreate && p.action === 'movePhoto') {
      const say  = async msg => { if (ctx.session?.sid) await sessionMemorySet(ctx.session.sid, 'Message', msg); };
      const dest = safeRel(p.dest);
      const ok   = dest && dest !== cleanalbum && (await albumTargets(photofilebase)).includes(dest);
      if (!ok) {
         await say(T('photostock_err_no_album', 'Bitte ein anderes Album als Ziel wählen.'));
      } else {
         const destDir  = path.join(photofilebase, dest);
         const destPrev = path.join(previewfilebase, dest);
         const gone = new Map(), added = [], failed = [];
         for (const fname of getSelectedPhotos()) {
            const safe = path.basename(fname);
            if (!safe || safe.includes('..') || !isMediaFile(safe) || !existsSync(path.join(albumfsdir, safe))) continue;
            const neo = freeName(destDir, safe);
            try {
               await moveFile(path.join(albumfsdir, safe), path.join(destDir, neo));
            } catch { failed.push(safe); continue; }
            const metaSrc = path.join(albumfsdir, path.parse(safe).name + '.meta');
            if (existsSync(metaSrc))
               await moveFile(metaSrc, path.join(destDir, path.parse(neo).name + '.meta')).catch(() => {});
            const prevSrc = path.join(previewfilebase, cleanalbum, previewFilename(safe));
            if (existsSync(prevSrc)) {
               await mkdir(destPrev, { recursive: true }).catch(() => {});
               await moveFile(prevSrc, path.join(destPrev, previewFilename(neo))).catch(() => {});
            }
            gone.set(safe, null);
            added.push(neo);
         }
         if (gone.size) await editAlbumSort(albumfsdir, gone);
         // Im Ziel ans Ende der Sortierung, falls es dort eine album.sort gibt
         if (added.length) {
            const sortFile = path.join(destDir, 'album.sort');
            try {
               const text = await readFile(sortFile, 'utf8');
               const eol  = text.includes('\r\n') ? '\r\n' : '\n';
               await writeFile(sortFile, text.replace(/[\r\n]*$/, '') + eol + added.join(eol) + eol, 'utf8');
            } catch { /* keine album.sort: neue Bilder stehen ohnehin am Ende */ }
         }
         let msg = `${added.length} ${added.length === 1 ? T('photostock_label_photo', 'Foto') : T('photostock_label_photos', 'Fotos')} `
                 + `${T('photostock_msg_moved_to', 'verschoben nach')} „${esc(dest.split('/').join(' / '))}“.`;
         if (failed.length) msg += ` ${T('photostock_msg_not_moved', 'Nicht verschoben:')} ${esc(failed.join(', '))}`;
         await say(msg);
      }
   }

   const ROTATE_ARGS = {
      turn90leftPhoto:  ['-rotate', '-90'],
      turn90rightPhoto: ['-rotate',  '90'],
      turn180Photo:     ['-rotate', '180'],
      flipPhoto:        ['-flop'],
   };
   if (isEdit && mayCreate && ROTATE_ARGS[p.action]) {
      for (const fname of getSelectedPhotos()) {
         const safe = path.basename(fname);
         if (!safe || safe.includes('..') || VIDEO_EXTS.has(path.extname(safe).toLowerCase())) continue;
         const imgFile = path.join(albumfsdir, safe);
         const tmpFile = imgFile + '.tmp';
         if (existsSync(imgFile)) {
            try {
               await execFileAsync('convert', [imgFile, ...ROTATE_ARGS[p.action], '+repage', tmpFile]);
               await rename(tmpFile, imgFile);
               await execFileAsync('chown', ['portal:www-data', imgFile]);
               try { await unlink(path.join(previewfilebase, cleanalbum, safe)); } catch {}
            } catch { try { await unlink(tmpFile); } catch {} }
         }
      }
   }

   if (isEdit && mayCreate && p.action === 'makeSymbolPhoto') {
      const selected = getSelectedPhotos();
      const fname    = selected.length ? path.basename(selected[0]) : '';
      if (fname && !fname.includes('..') && !VIDEO_EXTS.has(path.extname(fname).toLowerCase())) {
         const imgFile  = path.join(albumfsdir, fname);
         const iconFile = path.join(albumfsdir, ALBUM_ICON);
         if (existsSync(imgFile)) {
            try {
               await execFileAsync('convert', [imgFile, '-auto-orient', '-thumbnail', '100x75>', '-quality', '85', iconFile]);
               await execFileAsync('chown', ['portal:www-data', iconFile]);
            } catch {}
         }
      }
   }

   // ── Tab buttons via JS into .control (before the gear menu, which stays last) ─
   let ret = '';
   const jsPU  = JSON.stringify(pageUrl);
   const jsBQ  = JSON.stringify(tabBase);
   ret += `<script>(function(){\n`;
   ret += `  var c=document.querySelector('.control');if(!c)return;\n`;
   ret += `  var bs='display:flex;justify-content:center;align-items:center;width:64px;height:64px;margin-bottom:6px;border-radius:6px;text-decoration:none;';\n`;
   ret += `  var grd='background-image:radial-gradient(100% 100% at 100% 0,#5adaff 0,#5468ff 100%)';\n`;
   ret += `  var grdA='background-image:radial-gradient(100% 100% at 100% 0,#ffd 0,#fa0 100%)';\n`;
   ret += `  function addBtn(href,tip,html,act){var a=document.createElement('a');a.href=href;a.title=tip;a.innerHTML=html;a.className='control_tab';a.style.cssText=bs+(act?grdA:grd);a.addEventListener('click',function(e){if(typeof lastselected!=='undefined'){e.preventDefault();location.href=href.replace(/&lastselected=[^&]*/g,'')+'&lastselected='+encodeURIComponent(lastselected);}});c.insertBefore(a,c.querySelector('.control_pagemenu'));}\n`;
   ret += `  addBtn(${JSON.stringify(galleryUrl)},${JSON.stringify(T('photostock_tab_gallery', 'Galerie'))},${JSON.stringify(SVG_GALLERY)},${isGallery});\n`;
   ret += `  addBtn(${JSON.stringify(filesUrl)},${JSON.stringify(T('photostock_tab_files', 'Dateien'))},${JSON.stringify(SVG_FILES)},${!isGallery});\n`;
   if (mayCreate && isGallery) {
      ret += `  addBtn(${JSON.stringify(editUrl)},${JSON.stringify(editTip)},${JSON.stringify(SVG_EDIT)},${isEdit});\n`;
   }
   // first tab button opens the group: spacing comes from .control_group_start in the skin CSS
   ret += `  var f=c.querySelector('.control_tab');if(f)f.classList.add('control_group_start');\n`;
   ret += `})();\n</script>\n`;

   // ── Files view ────────────────────────────────────────────────────────────
   if (!isGallery) {
      const subdirUp  = cleanalbum ? `photos/images/${cleanalbum}` : 'photos/images';
      const backUrl   = ctx.url ?? '';

      // album.sort editor
      const sortFile    = path.join(albumfsdir, 'album.sort');
      const sortSaveUrl = `${tabBase}&view=files&action=saveAlbumSort`;
      let   sortContent = '';
      try { sortContent = await readFile(sortFile, 'utf8'); } catch {}
      ret += `<details style="padding:0.5em 0.6em;border-bottom:1px solid #eee;">\n`;
      ret += `  <summary style="cursor:pointer;font-weight:bold;">album.sort</summary>\n`;
      ret += `  <form method="post" action="${esc(sortSaveUrl)}" style="margin-top:0.4em;">\n`;
      ret += `    <textarea name="albumsort_content" rows="8" style="width:100%;font-family:monospace;font-size:0.85em;box-sizing:border-box;">${esc(sortContent)}</textarea>\n`;
      if (mayCreate) {
         const rebuildUrl  = `${tabBase}&view=files&action=rebuildAlbumSort`;
         const rebuildMsg  = T('photostock_msg_confirm_rebuild_sort', 'album.sort neu aus den Bildern aufbauen? Die bisherige Reihenfolge geht verloren.');
         ret += `    <button type="submit" class="btn btn-primary" style="margin-top:0.3em;">${T('but_save', 'Speichern')}</button>\n`;
         ret += `    <a href="${esc(rebuildUrl)}" onclick="${postOnClick(rebuildMsg)}" style="margin-left:1em;">${T('photostock_but_rebuild_sort', 'Neu aufbauen')}</a>\n`;
      }
      ret += `  </form>\n</details>\n`;

      if (mayCreate) {
         ret += uploadProgressScript(lang);
         ret += `<div class="photo-upload-area" style="padding:0.6em;border-bottom:1px solid #eee;">\n`;
         ret += `  <form id="photo-upload-form" style="display:flex;align-items:center;gap:0.6em;">\n`;
         ret += `    <input type="file" name="the_file" multiple accept="image/*,video/*">\n`;
         ret += `    <button type="submit" class="btn btn-primary">${T('but_upload', 'Hochladen')}</button>\n`;
         ret += `  </form>\n`;
         ret += `  ${uploadProgressHtml()}\n`;
         ret += `  <script>(function(){var f=document.getElementById('photo-upload-form');f.addEventListener('submit',function(e){e.preventDefault();`
              + `var inp=f.querySelector('input[type=file]');if(!inp.files.length)return;var fd=new FormData();`
              + `fd.append('lang',${JSON.stringify(lang)});fd.append('docdir',${JSON.stringify(docdir)});fd.append('subdir',${JSON.stringify(subdirUp).replace(/</g,'\\u003c')});`
              + `for(var i=0;i<inp.files.length;i++)fd.append('the_file',inp.files[i]);`
              + `isUpload('/node/files/upload',fd,f.parentNode.querySelector('.upload_progress'),${JSON.stringify(backUrl).replace(/</g,'\\u003c')},f.querySelector('button'));});})();</script>\n`;
         ret += `</div>\n`;
      }

      let rawfiles = [];
      try {
         const entries = await readdir(albumfsdir, { withFileTypes: true });
         rawfiles = entries
            .filter(e => e.isFile() && isMediaFile(e.name))
            .map(e => e.name).sort();
      } catch {}

      if (!rawfiles.length) {
         ret += `<div style="padding:0.8em;color:#888;">${T('photostock_msg_no_photos', 'Keine Fotos in diesem Album.')}</div>\n`;
      } else {
         const delBase    = `${tabBase}&view=files&action=deleteFile&filename=`;
         const renameBase = `${tabBase}&view=files&action=renameFile&oldname=`;
         const msgNewFilename = T('photostock_msg_new_filename', 'Neuer Dateiname:');
         ret += `<script>function pstRename(f,b){var n=prompt(${JSON.stringify(msgNewFilename)},f);if(n&&n!==f){var x=document.createElement('form');x.method='post';x.action=b+encodeURIComponent(f)+'&newname='+encodeURIComponent(n);document.body.appendChild(x);x.submit();}}</script>\n`;
         ret += `<table class="photo-file-list" style="width:100%;border-collapse:collapse;">\n`;
         ret += `<thead><tr style="border-bottom:2px solid #ccc;"><th style="text-align:left;padding:.3em .5em;">${T('photostock_label_filename', 'Dateiname')}</th><th style="text-align:right;padding:.3em .5em;">${T('photostock_label_size', 'Größe')}</th><th></th></tr></thead><tbody>\n`;
         for (const fname of rawfiles) {
            let fsize = 0;
            try { const s = await import('fs/promises'); fsize = (await s.stat(path.join(albumfsdir, fname))).size; } catch {}
            const fe  = esc(fname);
            const fjs = JSON.stringify(fname);
            const fenc = urlEncPath(fname);
            ret += `<tr style="border-bottom:1px solid #eee;">`;
            ret += `<td style="padding:.3em .5em;">${fe}</td>`;
            ret += `<td style="text-align:right;padding:.3em .5em;font-size:.85em;color:#666;">${fmtSize(fsize)}</td>`;
            if (mayCreate) {
               const delMsg = `${T('photostock_msg_confirm_del_pre', 'Foto')} „${fe}“ ${T('photostock_msg_confirm_del_suf', 'wirklich löschen?')}`;
               ret += `<td style="padding:.3em .5em;white-space:nowrap;">`;
               ret += `<a href="#" onclick="pstRename(${esc(fjs)},${esc(JSON.stringify(renameBase))});return false;" style="margin-right:1em;">${T('but_rename', 'Umbenennen')}</a>`;
               ret += `<a href="${esc(delBase + fenc)}" onclick="${postOnClick(delMsg)}" style="color:var(--danger,#c00);">${T('but_file_delete', 'Löschen')}</a>`;
               ret += `</td>`;
            } else { ret += `<td></td>`; }
            ret += `</tr>\n`;
         }
         ret += `</tbody></table>\n`;
      }
      return ret;
   }

   // Album group in the command column: rename / move via dialog, delete with count
   async function albumManagement() {
      const aname   = path.basename(cleanalbum);
      const parent  = parentRel(cleanalbum);
      const { photos: nPhotos, folders: nFolders } = await folderStats(albumfsdir);
      const targets = (await moveTargets(photofilebase))
         .filter(r => r !== parent && r !== cleanalbum && !r.startsWith(cleanalbum + '/'));
      const options = targets.map(r =>
         `<option value="${esc(r)}">${r ? esc(r.split('/').join(' / ')) : esc(T('photostock_label_top_level', 'Start (oberste Ebene)'))}</option>`).join('');
      const action  = `${tabBase}&view=gallery&edit=1`;
      let delMsg = `${T('photostock_label_album', 'Album')} „${aname}“ ${T('photostock_msg_del_with', 'mit')} ${nPhotos} ${nPhotos === 1 ? T('photostock_label_photo', 'Foto') : T('photostock_label_photos', 'Fotos')}`;
      if (nFolders) delMsg += ` ${T('photostock_msg_del_in', 'in')} ${nFolders} ${nFolders === 1 ? T('photostock_label_subfolder', 'Unterordner') : T('photostock_label_subfolders', 'Unterordnern')}`;
      delMsg += ` ${T('photostock_msg_del_question', 'endgültig löschen?')}\n\n${T('photostock_msg_del_hint', 'Die Vorschaubilder werden mit gelöscht. Das lässt sich nicht rückgängig machen.')}`;
      const jsMsg = JSON.stringify(delMsg).replace(/</g, '\\u003c');

      let h = `  <div class="command_album" style="margin-top:1em;padding-top:.5em;border-top:1px solid #ccc;">\n`;
      h += `    <div style="font-weight:bold;font-size:.9em;margin-bottom:.3em;">${T('photostock_label_album', 'Album')}</div>\n`;
      h += `    <button class="command_button" type="button" onclick="pstAlbumDlg('albumRename')">${T('photostock_but_album_rename', 'Umbenennen')}</button>\n`;
      if (targets.length) h += `    <button class="command_button" type="button" onclick="pstAlbumDlg('albumMove')">${T('photostock_but_album_move', 'Verschieben')}</button>\n`;
      h += `    <button class="command_button" type="button" onclick="if(confirm(${esc(jsMsg)}))document.getElementById('pst-album-del').submit();">${T('photostock_but_album_delete', 'Album löschen')}</button>\n`;
      h += `  </div>\n`;
      h += `  <form id="pst-album-del" method="post" action="${esc(action)}" style="display:none;"><input type="hidden" name="pstAction" value="albumDelete"><input type="hidden" name="confirm" value="1"></form>\n`;
      h += `  <dialog id="pst-album-dlg" style="border:1px solid #bbb;border-radius:6px;padding:1em;min-width:22em;max-width:90vw;">\n`;
      h += `    <form method="post" action="${esc(action)}">\n`;
      h += `      <input type="hidden" name="pstAction" id="pst-album-action">\n`;
      h += `      <div style="font-weight:bold;margin-bottom:.6em;">${T('photostock_label_album', 'Album')}: ${esc(aname)}</div>\n`;
      h += `      <div data-mode="albumRename"><label>${T('photostock_label_new_name', 'Neuer Name:')}<br><input type="text" name="newname" value="${esc(aname)}" required style="width:100%;box-sizing:border-box;"></label></div>\n`;
      h += `      <div data-mode="albumMove"><label>${T('photostock_label_move_to', 'Verschieben nach:')}<br><select name="dest" style="width:100%;">${options}</select></label></div>\n`;
      h += `      <p style="margin:.8em 0 0;"><button type="submit">OK</button> <button type="button" onclick="this.closest('dialog').close()">${T('but_cancel', 'Abbrechen')}</button></p>\n`;
      h += `    </form>\n  </dialog>\n`;
      h += `  <script>function pstAlbumDlg(mode){var d=document.getElementById('pst-album-dlg');document.getElementById('pst-album-action').value=mode;`
         + `d.querySelectorAll('[data-mode]').forEach(function(x){var on=x.dataset.mode===mode;x.hidden=!on;x.querySelectorAll('input,select').forEach(function(i){i.disabled=!on;});});d.showModal();}</script>\n`;
      return h;
   }

   // ── Gallery view ──────────────────────────────────────────────────────────
   const photos = await getPhotos(albumfsdir);
   if (!photos.length) {
      ret += `<div style="padding:1em;color:#888;">${T('photostock_msg_no_photos', 'Keine Fotos in diesem Album.')}</div>\n`;
      return ret;
   }

   await ensureAlbumSort(albumfsdir);

   const psTagsForEdit = isEdit ? await readPhotostockTags(docdir, lang) : null;

   const storageurl    = urlEncPath(`${photobase}/${cleanalbum}`);
   const previewsurl   = urlEncPath(`${previewbase}/${cleanalbum}`);
   const previewfsdir  = path.join(previewfilebase, cleanalbum);

   const formAction = isEdit ? `${tabBase}&view=gallery&edit=1` : tabBase;

   ret += `<div id="previews" class="previews">\n`;
   ret += `<form id="photoAction" action="${esc(formAction)}" method="post">\n`;
   ret += `<div id="previewframe" class="previewframe" style="display:flex;align-items:top;flex-wrap:wrap">\n`;

   if (isEdit) {
      ret += `<div id="selectall" style="height:2em;width:100%;margin-left:20px;margin-top:4px;margin-bottom:4px;">${T('photostock_label_select_all', 'Alle auswählen/abwählen')}: <input type="checkbox" id="form_selectall" onclick="selectall()"></div>\n`;
   }

   const firstPhoto = photos[0];
   const isFirstVideo = VIDEO_EXTS.has(path.extname(firstPhoto).toLowerCase());

   for (let i = 0; i < photos.length; i++) {
      const pic      = photos[i];
      const metaFile = path.join(albumfsdir, path.parse(pic).name + '.meta');
      await ensurePhotoMeta(path.join(albumfsdir, pic), metaFile);
      const meta = await readMeta(metaFile);

      ret += `<div id="preview_box${i}" class="photo_preview_box" style="display:flex;align-items:center;">\n`;
      // data-src: the photo/video itself; a video's preview is a .jpg, so the
      // original cannot be derived from the preview URL
      ret += `  <img id="preview${i}" class="photo_preview" alt="${esc(pic)}" data-src="${storageurl}/${esc(pic)}" src="${await previewUrl(previewfsdir, previewsurl, storageurl, albumfsdir, pic)}" onclick="loadPhoto('${i}','${isEdit ? '1' : '0'}')">\n`;

      if (isEdit) {
         ret += `  <input type="hidden" id="type_preview_${i}" name="type_preview_${i}" value="checkbox">\n`;
         ret += `  <input type="hidden" id="form_previewH_${i}" name="preview_${i}" value="false">\n`;
         ret += `  <input type="checkbox" id="form_preview_${i}" name="preview_${i}" value="true">\n`;
         ret += `  <input type="hidden" id="form_previewpic_${i}" name="previewpic_${i}" value="${esc(pic)}">\n`;
      }

      ret += `  <div class="previewmeta">\n`;
      ret += `    <div id="${i}_city">${esc(meta.City)}</div>\n`;
      ret += `    <div id="${i}_countrycode">${esc(meta.CountryCode)}</div>\n`;
      ret += `    <div id="${i}_country"></div>\n`;
      ret += `    <div id="${i}_events">${esc(meta.Events)}</div>\n`;
      ret += `    <div id="${i}_location">${esc(meta.Location)}</div>\n`;
      ret += `    <div id="${i}_date">${esc(meta.DateTime)}</div>\n`;
      ret += `    <div id="${i}_title">${esc(meta.Title)}</div>\n`;
      ret += `    <div id="${i}_headline">${esc(meta.Headline)}</div>\n`;
      ret += `    <div id="${i}_description">${esc(meta.Description)}</div>\n`;
      const _gps = formatGPS(meta, lang);
      ret += `    <div id="${i}_gps">${_gps.display}</div>\n`;
      ret += `    <div id="${i}_gpsshort">${esc(_gps.short)}</div>\n`;
      ret += `    <div id="${i}_name">${esc(pic)}</div>\n`;
      ret += `    <div id="${i}_album">${esc(album)}</div>\n`;
      ret += `    <div id="${i}_tags">${esc(meta.Tags)}</div>\n`;
      ret += `    <div id="${i}_persons">${esc(meta.Persons)}</div>\n`;
      ret += `    <div id="${i}_personsyms">${esc(meta.GeneIndividuals)}</div>\n`;
      ret += `  </div>\n</div>\n`;
   }

   ret += `</div>\n`; // previewframe

   // Main image + metadata
   ret += `<div class="mainmeta" id="mainmeta">\n`;
   if (isFirstVideo) {
      ret += `  <div class="mainphoto"><img id="photo" style="visibility:hidden;height:1px;max-width:500px;" src="" alt="Photo" onclick="fullscreenImage();return false"></div>\n`;
      ret += `  <div class="mainvideo"><video controls id="video" src="${esc(storageurl)}/${esc(firstPhoto)}" onclick="fullscreenImage();return false"></video></div>\n`;
   } else {
      ret += `  <div class="mainphoto"><img id="photo" style="visibility:visible;max-height:500px;max-width:500px;" src="${esc(storageurl)}/${esc(firstPhoto)}" alt="Photo" onclick="fullscreenImage();return false"></div>\n`;
      ret += `  <div class="mainvideo"><video controls id="video" style="visibility:hidden;height:1px;" src="" onclick="fullscreenImage();return false"></video></div>\n`;
   }

   // Metadata display — read-only OR edit form, both inside .meta inside #mainmeta
   ret += `  <div class="meta">\n`;
   if (isEdit) {
      ret += `<div style="padding-left:1em;max-width:600px;">\n`;
      ret += makeMetaForm(psTagsForEdit, {}, lang);
   } else {
      ret += `    <table class="table_fine">\n`;
      for (const [id, sym, fb] of [
         ['title',       'photostock_label_title',       'Titel'],
         ['headline',    'photostock_label_headline',    'Headline'],
         ['description', 'photostock_label_description', 'Beschreibung'],
         ['city',        'photostock_label_city',        'Ort'],
         ['country',     'photostock_label_country',     'Land'],
         ['location',    'photostock_label_location',    'Lokalität'],
         ['events',      'photostock_label_events',      'Ereignisse'],
         ['date',        'photostock_label_date',        'Datum'],
         ['persons',     'photostock_label_persons',     'Personen'],
         ['tags',        'photostock_label_tags',        'Tags'],
         ['gps',         'photostock_label_gps',         'GPS'],
         ['album',       'photostock_label_album',       'Album'],
         ['name',        'photostock_label_name',        'Name'],
      ]) {
         ret += `      <tr><td>${T(sym, fb)}:</td><td><div class="meta_value" id="photo_${id}"></div></td></tr>\n`;
      }
      ret += `    </table>\n`;
   }
   ret += `  </div>\n`; // .meta

   if (isEdit) {
      ret += `</div>\n`; // close the shared padding wrapper
   }

   ret += `</div>\n`; // #mainmeta

   const albumUp  = path.dirname(album) === '.' ? '' : path.dirname(album);
   const albumurl = `./photos.html?album=${urlEncFull(albumUp)}&layout=${esc(p.layout ?? 'levels')}`;

   ret += `<input id="action" name="action" type="hidden" value="nothing">\n`;
   ret += `<input id="move_dest" name="dest" type="hidden" value="">\n`;
   ret += `<input name="album" type="hidden" value="${esc(album)}">\n`;
   ret += `<input id="albumurl" name="albumurl" type="hidden" value="${esc(albumurl)}">\n`;
   ret += `<input id="thisurl" name="thisurl" type="hidden" value="${esc(ctx.url ?? '')}">\n`;
   ret += `</form>\n`;

   if (isEdit) {
      ret += `<div id="command" class="command">\n`;
      ret += `  <div id="cmd_error" class="cmd_error"></div>\n`;
      ret += `  <button class="command_button" onclick="command_turn90leftPhoto()">${T('photostock_but_rotate_left',  '90° links')}</button>\n`;
      ret += `  <button class="command_button" onclick="command_turn90rightPhoto()">${T('photostock_but_rotate_right', '90° rechts')}</button>\n`;
      ret += `  <button class="command_button" onclick="command_turn180Photo()">${T('photostock_but_rotate_180',   '180°')}</button>\n`;
      ret += `  <button class="command_button" onclick="command_flipPhoto()">${T('photostock_but_flip',          'Spiegeln')}</button>\n`;
      ret += `  <button class="command_button" onclick="command_deletePhoto()">${T('photostock_but_delete',        'Löschen')}</button>\n`;
      ret += `  <button class="command_button" onclick="command_movePhoto()">${T('photostock_but_move',          'Verschieben')}</button>\n`;
      ret += `  <button class="command_button" onclick="command_makeSymbol()">${T('photostock_but_album_icon',    'Album-Icon')}</button>\n`;
      ret += `  <button class="command_button" onclick="command_sendMetaPhoto()">${T('photostock_but_meta',          'Metadaten ändern')}</button>\n`;
      ret += `</div>\n`;
      const albums = (await albumTargets(photofilebase)).filter(r => r !== cleanalbum);
      ret += `<dialog id="pst-move-dlg" style="border:1px solid #bbb;border-radius:6px;padding:1em;min-width:22em;max-width:90vw;">\n`
           + `  <div style="font-weight:bold;margin-bottom:.6em;">${T('photostock_label_move_photos', 'Ausgewählte Bilder verschieben')}</div>\n`
           + `  <label>${T('photostock_label_filter', 'Suchen:')}<br><input type="search" id="pst-move-filter" style="width:100%;box-sizing:border-box;" oninput="pstMoveFilter(this.value)"></label>\n`
           + `  <label style="display:block;margin-top:.5em;">${T('photostock_label_move_to_album', 'In Album:')}<br>`
           + `<select id="pst-move-select" size="12" style="width:100%;">`
           + albums.map(r => `<option value="${esc(r)}">${esc(r.split('/').join(' / '))}</option>`).join('')
           + `</select></label>\n`
           + `  <p style="margin:.8em 0 0;"><button type="button" onclick="pstMoveOk()">OK</button> `
           + `<button type="button" onclick="this.closest('dialog').close()">${T('but_cancel', 'Abbrechen')}</button></p>\n`
           + `</dialog>\n`;
      ret += `<script>\n`;
      ret += `function showCmdError(m){var e=document.getElementById('cmd_error');if(!e)return;e.textContent=m;setTimeout(function(){e.textContent='';},3000);}\n`;
      ret += `function requireChecked(){var c=document.querySelectorAll('#previewframe input[type="checkbox"]:checked');if(!c.length){showCmdError(${JSON.stringify(T('photostock_msg_no_selection','Bitte Bilder auswählen.'))});return false;}return true;}\n`;
      ret += `function requirePhoto(){var fn=document.getElementById('form_FileName');if(!fn||!fn.value){showCmdError(${JSON.stringify(T('photostock_msg_no_photo','Bitte Bild auswählen.'))});return false;}return true;}\n`;
      ret += `function submitCommand(a){document.getElementById('action').value=a;document.getElementById('photoAction').setAttribute('action',updateLastSelected());document.getElementById('photoAction').submit();}\n`;
      ret += `function command_turn90leftPhoto(){if(!requireChecked())return;submitCommand('turn90leftPhoto');}\n`;
      ret += `function command_turn90rightPhoto(){if(!requireChecked())return;submitCommand('turn90rightPhoto');}\n`;
      ret += `function command_turn180Photo(){if(!requireChecked())return;submitCommand('turn180Photo');}\n`;
      ret += `function command_flipPhoto(){if(!requireChecked())return;submitCommand('flipPhoto');}\n`;
      ret += `function command_deletePhoto(){if(!requireChecked())return;if(confirm(${JSON.stringify(T('photostock_msg_confirm_delete','Sollen die ausgewählten Bilder wirklich gelöscht werden?'))})){submitCommand('deletePhoto');}}\n`;
      ret += `function command_movePhoto(){if(!requireChecked())return;var d=document.getElementById('pst-move-dlg');document.getElementById('pst-move-filter').value='';pstMoveFilter('');d.showModal();}\n`;
      ret += `function pstMoveFilter(q){q=q.toLowerCase();document.querySelectorAll('#pst-move-select option').forEach(function(o){o.hidden=q&&o.textContent.toLowerCase().indexOf(q)<0;});}\n`;
      ret += `function pstMoveOk(){var s=document.getElementById('pst-move-select');if(!s.value){return;}document.getElementById('move_dest').value=s.value;document.getElementById('pst-move-dlg').close();submitCommand('movePhoto');}\n`;
      ret += `function command_makeSymbol(){if(!requireChecked())return;submitCommand('makeSymbolPhoto');}\n`;
      ret += `function command_sendMetaPhoto(){if(!requireChecked())return;submitCommand('sendMetaPhoto');}\n`;
      ret += `</script>\n`;
   }

   ret += `</div>\n`; // previews

   return ret;
}
