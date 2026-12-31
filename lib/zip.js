// ZIP archives as a stream, without writing anything to disk.
// zipStream(entries) -> Readable; entries is an (async) iterable of
//   { name, path }   file from disk (streamed, deflated unless already compressed)
//   { name, data }   Buffer or string
//   { name: 'dir/' } empty folder
// Sizes are unknown when a local header is written (data descriptor, flag bit 3);
// ZIP64 records are added only when an entry, an offset or the entry count needs them.
import { createReadStream } from 'node:fs';
import { readdir, stat, realpath } from 'node:fs/promises';
import { Readable, Transform, PassThrough } from 'node:stream';
import { pipeline } from 'node:stream';
import { createDeflateRaw, deflateRawSync, crc32 } from 'node:zlib';
import path from 'node:path';

const MAX32 = 0xFFFFFFFF;
const MAX16 = 0xFFFF;
// Deflating these gains nothing
const STORED_EXTS = new Set(['zip','gz','tgz','bz2','xz','7z','rar','jpg','jpeg','png','gif','webp',
   'heic','avif','mp3','m4a','aac','ogg','opus','flac','mp4','m4v','mov','mkv','webm','avi',
   'docx','xlsx','pptx','odt','ods','odp','epub']);

function dosDateTime(d) {
   const y = Math.max(d.getFullYear(), 1980);
   return {
      time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
   };
}

function zip64Extra(values) {
   const b = Buffer.alloc(4 + values.length * 8);
   b.writeUInt16LE(0x0001, 0);
   b.writeUInt16LE(values.length * 8, 2);
   values.forEach((v, i) => b.writeBigUInt64LE(BigInt(v), 4 + i * 8));
   return b;
}

function localHeader(e) {
   const extra = e.zip64 ? zip64Extra([0, 0]) : Buffer.alloc(0);
   const h = Buffer.alloc(30);
   h.writeUInt32LE(0x04034b50, 0);
   h.writeUInt16LE(e.zip64 ? 45 : 20, 4);
   h.writeUInt16LE(0x0808, 6);                     // data descriptor + UTF-8 names
   h.writeUInt16LE(e.method, 8);
   h.writeUInt16LE(e.dos.time, 10);
   h.writeUInt16LE(e.dos.date, 12);
   // crc and sizes follow in the data descriptor; ZIP64 marks them as 0xFFFFFFFF
   h.writeUInt32LE(0, 14);
   h.writeUInt32LE(e.zip64 ? MAX32 : 0, 18);
   h.writeUInt32LE(e.zip64 ? MAX32 : 0, 22);
   h.writeUInt16LE(e.nameBuf.length, 26);
   h.writeUInt16LE(extra.length, 28);
   return Buffer.concat([h, e.nameBuf, extra]);
}

function dataDescriptor(e) {
   const b = Buffer.alloc(e.zip64 ? 24 : 16);
   b.writeUInt32LE(0x08074b50, 0);
   b.writeUInt32LE(e.crc >>> 0, 4);
   if (e.zip64) {
      b.writeBigUInt64LE(BigInt(e.csize), 8);
      b.writeBigUInt64LE(BigInt(e.size), 16);
   } else {
      b.writeUInt32LE(e.csize, 8);
      b.writeUInt32LE(e.size, 12);
   }
   return b;
}

function centralHeader(e) {
   const big = [];
   if (e.size   >= MAX32) big.push(e.size);
   if (e.csize  >= MAX32) big.push(e.csize);
   if (e.offset >= MAX32) big.push(e.offset);
   const extra = big.length ? zip64Extra(big) : Buffer.alloc(0);
   const h = Buffer.alloc(46);
   h.writeUInt32LE(0x02014b50, 0);
   h.writeUInt16LE((3 << 8) | 45, 4);              // made by Unix
   h.writeUInt16LE(e.zip64 || big.length ? 45 : 20, 6);
   h.writeUInt16LE(0x0808, 8);
   h.writeUInt16LE(e.method, 10);
   h.writeUInt16LE(e.dos.time, 12);
   h.writeUInt16LE(e.dos.date, 14);
   h.writeUInt32LE(e.crc >>> 0, 16);
   h.writeUInt32LE(Math.min(e.csize, MAX32), 20);
   h.writeUInt32LE(Math.min(e.size, MAX32), 24);
   h.writeUInt16LE(e.nameBuf.length, 28);
   h.writeUInt16LE(extra.length, 30);
   // external attributes: Unix mode in the high word, MS-DOS directory bit
   h.writeUInt32LE(((e.dir ? 0o40755 : 0o100644) << 16 | (e.dir ? 0x10 : 0)) >>> 0, 38);
   h.writeUInt32LE(Math.min(e.offset, MAX32), 42);
   return Buffer.concat([h, e.nameBuf, extra]);
}

function endRecords(count, cdOffset, cdSize) {
   const parts = [];
   if (count >= MAX16 || cdOffset >= MAX32 || cdSize >= MAX32) {
      const z = Buffer.alloc(56);
      z.writeUInt32LE(0x06064b50, 0);
      z.writeBigUInt64LE(44n, 4);
      z.writeUInt16LE(45, 12);
      z.writeUInt16LE(45, 14);
      z.writeBigUInt64LE(BigInt(count), 24);
      z.writeBigUInt64LE(BigInt(count), 32);
      z.writeBigUInt64LE(BigInt(cdSize), 40);
      z.writeBigUInt64LE(BigInt(cdOffset), 48);
      const loc = Buffer.alloc(20);
      loc.writeUInt32LE(0x07064b50, 0);
      loc.writeBigUInt64LE(BigInt(cdOffset + cdSize), 8);
      loc.writeUInt32LE(1, 16);
      parts.push(z, loc);
   }
   const end = Buffer.alloc(22);
   end.writeUInt32LE(0x06054b50, 0);
   end.writeUInt16LE(Math.min(count, MAX16), 8);
   end.writeUInt16LE(Math.min(count, MAX16), 10);
   end.writeUInt32LE(Math.min(cdSize, MAX32), 12);
   end.writeUInt32LE(Math.min(cdOffset, MAX32), 16);
   parts.push(end);
   return Buffer.concat(parts);
}

async function* zipChunks(entries) {
   const central = [];
   let offset = 0;
   for await (const item of entries) {
      const name = String(item.name).replace(/\\/g, '/').replace(/^\/+/, '');
      if (!name) continue;
      const dir = name.endsWith('/') && item.path == null && item.data == null;
      let size = 0, mtime = item.mtime ?? new Date();
      if (item.path != null) {
         const s = await stat(item.path);
         size = s.size; mtime = item.mtime ?? s.mtime;
      }
      const data = item.data == null ? null : Buffer.from(item.data);
      if (data) size = data.length;
      const stored = dir || STORED_EXTS.has(path.extname(name).slice(1).toLowerCase());
      const e = { nameBuf: Buffer.from(name, 'utf8'), dir, method: stored ? 0 : 8, dos: dosDateTime(mtime),
                  offset, crc: 0, size: 0, csize: 0,
                  // deflate may grow incompressible data slightly; leave a margin
                  zip64: size >= MAX32 - 0x100000 };

      const head = localHeader(e);
      yield head; offset += head.length;

      if (data) {
         const out = e.method ? deflateRawSync(data) : data;
         e.crc = crc32(data); e.size = data.length; e.csize = out.length;
         yield out; offset += out.length;
      } else if (item.path != null) {
         const tap = new Transform({ transform(c, enc, cb) { e.crc = crc32(c, e.crc); e.size += c.length; cb(null, c); } });
         const out = e.method ? createDeflateRaw() : new PassThrough();
         pipeline(createReadStream(item.path), tap, out, () => {});
         for await (const c of out) { e.csize += c.length; yield c; }
         offset += e.csize;
      }
      const dd = dataDescriptor(e);
      yield dd; offset += dd.length;
      central.push(e);
   }
   const cdOffset = offset;
   let cdSize = 0;
   for (const e of central) { const c = centralHeader(e); cdSize += c.length; yield c; }
   yield endRecords(central.length, cdOffset, cdSize);
}

export function zipStream(entries) {
   return Readable.from(zipChunks(entries), { objectMode: false });
}

// Entries for all files below dir, named prefix/<relative path>. Hidden files are
// skipped (as in CloudDocTree); symlinks are followed, each real folder only once.
export async function* dirEntries(dir, prefix = '') {
   const seen = new Set();
   async function* walk(abs, rel) {
      let real;
      try { real = await realpath(abs); } catch { return; }
      if (seen.has(real)) return;
      seen.add(real);
      let names;
      try { names = (await readdir(abs)).filter(n => !n.startsWith('.')).sort(); } catch { return; }
      if (!names.length && rel) { yield { name: rel + '/' }; return; }
      for (const n of names) {
         const p = path.join(abs, n), r = rel ? `${rel}/${n}` : n;
         let s;
         try { s = await stat(p); } catch { continue; }       // broken link
         if (s.isDirectory()) yield* walk(p, r);
         else if (s.isFile()) yield { name: r, path: p, mtime: s.mtime };
      }
   }
   yield* walk(dir, prefix.replace(/\/+$/, ''));
}

// Content-Disposition for a download; filename* carries the UTF-8 name
export function attachmentHeader(filename) {
   const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
   return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
