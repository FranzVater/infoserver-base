// Lokale Kopie geteilter Docs ("copy on write").
// Viele Docs einer Instanz sind Symlinks auf infoserver-base (z.B. portal.admin.*).
// Würde dort hineingeschrieben, änderte das die Base und damit alle Instanzen.
// Darum wird ein solcher Doc-Ordner vor dem ersten Schreibzugriff durch eine
// echte Kopie ersetzt; die Herkunft steht in .base-origin im Doc-Ordner.

import { lstat, realpath, readlink, readdir, readFile, symlink, cp, rm, rename, unlink, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { config } from './config.js';
import { msg, error } from './log.js';

const run = promisify(execFile);
export const ORIGIN_FILE = '.base-origin';

// Laufende Kopien je Ordner: gleichzeitige Schreibzugriffe warten auf dieselbe Kopie
const pending = new Map();

function docPath(lang, docdir) {
   if (!/^[a-z]{2}$/.test(lang ?? '')) return null;
   if (!docdir || /[/\\]/.test(docdir) || docdir === '.' || docdir === '..') return null;
   return path.join(config.workbase, lang, docdir);
}

// Ziel des Doc-Ordners, wenn er ein Symlink aus der Instanz heraus ist (geteiltes Doc), sonst null
export async function sharedDocTarget(lang, docdir) {
   const dir = docPath(lang, docdir);
   if (!dir) return null;
   try {
      if (!(await lstat(dir)).isSymbolicLink()) return null;
      const target = await realpath(dir);
      const root   = await realpath(config.workbase);
      return target === root || target.startsWith(root + path.sep) ? null : target;
   } catch {
      return null;   // fehlt oder toter Link: nichts zu kopieren
   }
}

async function baseCommit(target) {
   try {
      const { stdout } = await run('git', ['-C', target, 'log', '-1', '--format=%H', '--', '.']);
      return stdout.trim() || null;
   } catch {
      return null;
   }
}

// Symlinks der Kopie: bleibt das Ziel im Doc, gilt der relative Link auch in der Kopie;
// zeigt er nach außen, wird er absolut gemacht, damit er am neuen Ort weiter stimmt
async function fixSymlinks(copyDir, sourceDir) {
   for (const e of await readdir(copyDir, { recursive: true, withFileTypes: true })) {
      if (!e.isSymbolicLink()) continue;
      const linkPath = path.join(e.parentPath, e.name);
      const value    = await readlink(linkPath);
      if (path.isAbsolute(value)) continue;
      const origDir  = path.join(sourceDir, path.relative(copyDir, e.parentPath));
      const resolved = path.resolve(origDir, value);
      if (resolved === sourceDir || resolved.startsWith(sourceDir + path.sep)) continue;
      await unlink(linkPath);
      await symlink(resolved, linkPath);
   }
}

async function makeLocal(lang, docdir, target) {
   const dir  = docPath(lang, docdir);
   const link = await readlink(dir);
   const tmp  = `${dir}.localcopy-${process.pid}-${Date.now()}`;
   try {
      await cp(target, tmp, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true });
      await fixSymlinks(tmp, target);
      await writeFile(path.join(tmp, ORIGIN_FILE), JSON.stringify({
         source: target, link, commit: await baseCommit(target), copied: new Date().toISOString(),
      }, null, 2) + '\n', 'utf8');
      await unlink(dir);          // entfernt nur den Symlink, nie sein Ziel
      await rename(tmp, dir);
   } catch (e) {
      await rm(tmp, { recursive: true, force: true }).catch(() => {});
      throw e;
   }
   await run('chown', ['-R', 'portal:www-data', dir]).catch(() => {});
   msg(`localDoc: ${lang}/${docdir} lokal kopiert (vorher Symlink ${link})`);
}

// Vor jedem Schreibzugriff in workbase/<lang>/<docdir> aufrufen.
// true, wenn eine lokale Kopie angelegt wurde.
export async function ensureLocalDoc(lang, docdir) {
   const target = await sharedDocTarget(lang, docdir);
   if (!target) return false;
   const key = `${lang}/${docdir}`;
   if (!pending.has(key)) {
      pending.set(key, makeLocal(lang, docdir, target)
         .catch(e => { error(`localDoc: ${key}: ${e.message}`); throw e; })
         .finally(() => pending.delete(key)));
   }
   await pending.get(key);
   return true;
}

// Wie ensureLocalDoc, für einen absoluten Pfad unterhalb von workbase/<lang>/<docdir>/
export async function ensureLocalForPath(absPath) {
   const rel = path.relative(config.workbase, path.resolve(absPath)).split(path.sep);
   if (rel.length < 3 || rel[0] === '..' || path.isAbsolute(rel[0])) return false;
   return ensureLocalDoc(rel[0], rel[1]);
}

// ── Übersicht und Zurücksetzen (Prozessor LocalDocCopies) ────────────────────

// Inhalt von .base-origin oder null, wenn der Doc-Ordner keine lokale Kopie ist
export async function readOrigin(lang, docdir) {
   const dir = docPath(lang, docdir);
   if (!dir) return null;
   try {
      if ((await lstat(dir)).isSymbolicLink()) return null;
      return JSON.parse(await readFile(path.join(dir, ORIGIN_FILE), 'utf8'));
   } catch {
      return null;
   }
}

// Alle lokalen Kopien einer Sprache: [{ docdir, origin }]
export async function listLocalCopies(lang) {
   const out = [];
   let entries = [];
   try { entries = await readdir(path.join(config.workbase, lang), { withFileTypes: true }); } catch { return out; }
   for (const e of entries) {
      if (!e.isDirectory() || /\._deleted_\d+$/.test(e.name)) continue;   // beiseitegelegte Kopien
      const origin = await readOrigin(lang, e.name);
      if (origin) out.push({ docdir: e.name, origin });
   }
   return out.sort((a, b) => a.docdir.localeCompare(b.docdir));
}

// Dateien eines Ordners (relativ, ohne .base-origin) -> Map<rel, lstat>
async function fileMap(dir) {
   const map = new Map();
   let entries = [];
   try { entries = await readdir(dir, { recursive: true, withFileTypes: true }); } catch { return map; }
   for (const e of entries) {
      if (e.isDirectory()) continue;
      const abs = path.join(e.parentPath, e.name);
      const rel = path.relative(dir, abs);
      if (rel === ORIGIN_FILE) continue;
      map.set(rel, await lstat(abs));
   }
   return map;
}

async function sameFile(a, b, sa, sb) {
   if (sa.isSymbolicLink() || sb.isSymbolicLink())
      return sa.isSymbolicLink() && sb.isSymbolicLink() && await readlink(a) === await readlink(b);
   if (sa.size !== sb.size) return false;
   if (sa.size > 20 * 1024 * 1024) return sa.mtimeMs === sb.mtimeMs;   // große Dateien nicht einlesen
   return (await readFile(a)).equals(await readFile(b));
}

// Vergleich lokale Kopie <-> Base: [{ file, status: 'changed'|'local'|'base' }]
export async function compareWithBase(lang, docdir, origin) {
   const dir   = docPath(lang, docdir);
   const local = await fileMap(dir);
   const base  = await fileMap(origin.source);
   const out   = [];
   for (const [rel, st] of local) {
      if (!base.has(rel)) out.push({ file: rel, status: 'local' });
      else if (!(await sameFile(path.join(dir, rel), path.join(origin.source, rel), st, base.get(rel))))
         out.push({ file: rel, status: 'changed' });
   }
   for (const rel of base.keys()) if (!local.has(rel)) out.push({ file: rel, status: 'base' });
   return out.sort((a, b) => a.file.localeCompare(b.file));
}

// Commits der Base am Quellordner seit der Kopie: [{ hash, date, subject }] oder null (unbekannt)
export async function baseChangesSince(origin) {
   if (!origin?.commit) return null;
   try {
      const { stdout } = await run('git', ['-C', origin.source, 'log', '--format=%h%x09%ad%x09%s',
         '--date=short', `${origin.commit}..HEAD`, '--', '.']);
      return stdout.split('\n').filter(Boolean).map(l => {
         const [hash, date, ...subject] = l.split('\t');
         return { hash, date, subject: subject.join('\t') };
      });
   } catch {
      return null;
   }
}

// Unified diff einer Datei (Base -> lokal), höchstens maxBytes
export async function diffFile(lang, docdir, origin, rel, maxBytes = 200_000) {
   const dir = docPath(lang, docdir);
   const a = path.resolve(origin.source, rel), b = path.resolve(dir, rel);
   if (!a.startsWith(origin.source + path.sep) || !b.startsWith(dir + path.sep)) return '';
   try {
      const { stdout } = await run('diff', ['-u', '--label', `Basis/${rel}`, '--label', `lokal/${rel}`, a, b],
         { maxBuffer: maxBytes * 2 });
      return stdout;
   } catch (e) {
      // diff: Exit 1 = Unterschiede gefunden, 2 = Fehler (z.B. Datei fehlt auf einer Seite)
      return e.code === 1 ? String(e.stdout).slice(0, maxBytes) : `(kein Vergleich möglich: ${e.stderr || e.message})`;
   }
}

// Lokale Kopie verwerfen und wieder den Symlink auf die Base setzen.
// Die Kopie bleibt als <docdir>._deleted_<ms> liegen (wie beim Löschen über DocAdminForm).
export async function resetToBase(lang, docdir) {
   const dir    = docPath(lang, docdir);
   const origin = await readOrigin(lang, docdir);
   if (!dir || !origin?.link) throw new Error('keine lokale Kopie');
   if (!(await lstat(origin.source).catch(() => null))?.isDirectory())
      throw new Error(`Base-Ordner fehlt: ${origin.source}`);
   const backup = `${dir}._deleted_${Date.now()}`;
   await rename(dir, backup);
   try {
      await symlink(origin.link, dir);
   } catch (e) {
      await rename(backup, dir).catch(() => {});
      throw e;
   }
   await run('chown', ['-h', 'portal:www-data', dir]).catch(() => {});
   msg(`localDoc: ${lang}/${docdir} auf Base zurückgesetzt, Kopie in ${path.basename(backup)}`);
   return path.basename(backup);
}
