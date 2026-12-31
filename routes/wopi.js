// Routes: wopi (registered on import, see infoserver-node/server.js)
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat as fsStat, writeFile, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { checkAccess } from '../lib/session.js';
import { config } from '../lib/config.js';
import { esc } from '../lib/formHelper.js';
import { ensureLocalDoc } from '../lib/localDoc.js';
import { msg, error } from '../lib/log.js';
import { chownAsync, getSession, signImgPath, signDocId } from '../lib/http.js';
import { resolveInside, docFolder } from '../lib/fileAccess.js';
import { app } from '../lib/app.js';

// ── Collabora / WOPI ─────────────────────────────────────────────────────────

const WOPI_TYPES = new Set(['.odt', '.docx', '.ods', '.xlsx']);

// token → { filepath, canWrite, expires, filename, userid }
// GET /node/imgserve — permanente, HMAC-gesicherte Bild-URLs für eingebettete Dokument-Bilder.
// Kein Session-Cookie nötig (Collabora/coolwsd hat keines), aber HMAC verhindert
// Zugriff auf beliebige Pfade ohne Kenntnis des Server-Secrets.
app.get('/node/imgserve', async (req, reply) => {
   const { lang = 'de', docdir = '', relpath = '', sig = '' } = req.query ?? {};
   if (!docdir || !relpath || sig !== signImgPath(lang, docdir, relpath))
      return reply.status(403).send('Forbidden');
   const docRoot  = docFolder(lang, docdir);
   const segments = relpath.split('/').filter(Boolean);
   const filePath = docRoot && segments.length && resolveInside(docRoot, ...segments);
   if (!filePath) return reply.status(403).send('Forbidden');
   const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg']);
   const ext = path.extname(filePath).toLowerCase();
   if (!IMAGE_EXTS.has(ext)) return reply.status(403).send('Forbidden');
   const MIME = { '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.png':'image/png',
                  '.gif':'image/gif', '.webp':'image/webp', '.svg':'image/svg+xml' };
   try {
      const s = await fsStat(filePath);
      reply.header('Content-Type', MIME[ext] ?? 'application/octet-stream')
           .header('Content-Length', s.size)
           .header('Cache-Control', 'private, max-age=86400');
      return reply.send(createReadStream(filePath));
   } catch { return reply.status(404).send('Not found'); }
});

const wopiTokens = new Map();
// token → { lockId, expires }
const wopiLocks  = new Map();

setInterval(() => {
   const now = Date.now();
   for (const [k, v] of wopiTokens) if (v.expires < now) wopiTokens.delete(k);
   for (const [k, v] of wopiLocks)  if (v.expires < now) wopiLocks.delete(k);
}, 60_000);

// Cache für Collabora discovery (urlsrc-Templates pro Dateiendung)
let _discoveryCache = null;
let _discoveryCacheAt = 0;

async function getCollaboraActionUrl(ext) {
   if (!_discoveryCache || Date.now() - _discoveryCacheAt > 3_600_000) {
      try {
         const r = await fetch('http://localhost:9980/hosting/discovery');
         _discoveryCache = await r.text();
         _discoveryCacheAt = Date.now();
      } catch { return null; }
   }
   const extName = ext.replace(/^\./, '');
   // Lookahead stellt sicher, dass das gesamte <action .../> Element gematcht wird,
   // auch wenn urlsrc "/" enthält (z.B. https://...)
   const actionRe = new RegExp(`<action(?=[^>]+ext="${extName}")[^>]*/>`, 'gi');
   const matches  = _discoveryCache.match(actionRe) ?? [];
   const action   = matches.find(a => /name="edit"/.test(a)) ?? matches[0];
   if (!action) return null;
   const m = action.match(/urlsrc="([^"]+)"/);
   return m ? m[1] : null;
}

// GET /node/wopi/open — erzeugt WOPI-Token und gibt Editor-URL zurück
app.get('/node/wopi/open', async (req, reply) => {
   const session = await getSession(req);
   if (!session) return reply.send({ Result: 'ERROR', Message: 'Nicht angemeldet' });
   const { lang = 'de', docdir = '', subdir = '', file = '' } = req.query ?? {};
   if (!docdir || !file) return reply.send({ Result: 'ERROR', Message: 'Parameter fehlt' });
   const ext = path.extname(file).toLowerCase();
   if (!WOPI_TYPES.has(ext)) return reply.send({ Result: 'ERROR', Message: 'Dateityp nicht unterstützt' });

   const docPath = `works/${lang}/${docdir}`;
   const access  = await checkAccess(docPath, session);
   if (access === 'nosession' || access === 'nopermission')
      return reply.send({ Result: 'ERROR', Message: 'Keine Berechtigung' });

   const filepath = path.join(config.workbase, lang, docdir, ...(subdir ? [subdir] : []), file);
   try { await fsStat(filepath); } catch { return reply.send({ Result: 'ERROR', Message: 'Datei nicht gefunden' }); }

   const canWrite = !!(access & 4);
   const token    = randomBytes(16).toString('base64url');
   const docId    = signDocId(lang, docdir, subdir, file);
   wopiTokens.set(token, {
      filepath, canWrite, expires: Date.now() + 7_200_000, filename: file,
      userid: String(session.userid ?? '0'), username: session.fullname || session.login || 'User',
      lang, docdir, subdir, docId,
   });
   return reply.send({ Result: 'OK', Records: { url: `/node/wopi/editor?t=${token}` } });
});

// GET /node/wopi/editor — Portal-Seite mit Collabora-iframe + Bildergalerie
app.get('/node/wopi/editor', async (req, reply) => {
   const token = req.query.t ?? '';
   const entry = wopiTokens.get(token);
   if (!entry || entry.expires < Date.now()) return reply.status(410).type('text/html').send('<p>Session abgelaufen. Bitte erneut öffnen.</p>');
   const ext       = path.extname(entry.filename).toLowerCase();
   const actionUrl = await getCollaboraActionUrl(ext);
   if (!actionUrl) return reply.status(503).type('text/html').send('<p>Collabora nicht erreichbar.</p>');
   const wopiSrc  = `http://localhost:3001/wopi/files/${entry.docId}`;
   const collabUrl = actionUrl + 'WOPISrc=' + encodeURIComponent(wopiSrc) + '&access_token=' + encodeURIComponent(token);
   const origin    = new URL(collabUrl).origin;
   const html = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(entry.filename)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;overflow:hidden;font:13px/1.4 sans-serif}
body{display:flex;flex-direction:column;background:#1c1c1c}
#bar{display:flex;align-items:center;gap:6px;padding:3px 8px;background:#2d2d2d;color:#ccc;flex-shrink:0;min-height:30px}
.fn{color:#fff;font-weight:600;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#bar button,#bar a{background:none;border:none;color:#999;cursor:pointer;font-size:13px;text-decoration:none;padding:2px 5px;border-radius:3px}
#bar button:hover,#bar a:hover{background:#444;color:#fff}
#layout{display:flex;flex:1;overflow:hidden}
#panel{width:174px;min-width:174px;background:#222;display:flex;flex-direction:column;border-right:1px solid #3a3a3a;overflow:hidden;transition:width .15s,min-width .15s}
#panel.hide{width:0;min-width:0;border-right:none}
#ph{padding:4px 7px;background:#2a2a2a;color:#bbb;font-size:11px;font-weight:600;display:flex;align-items:center;justify-content:space-between;flex-shrink:0;white-space:nowrap;overflow:hidden}
#ph button{background:none;border:none;cursor:pointer;color:#777;font-size:14px;padding:0 2px}
#ph button:hover{color:#fff}
#imgs{flex:1;overflow-y:auto;padding:4px;display:flex;flex-wrap:wrap;gap:3px;align-content:flex-start}
.th{width:78px;cursor:pointer;border:2px solid transparent;border-radius:3px;overflow:hidden}
.th:hover{border-color:#4e9af1}
.th img{width:74px;height:54px;object-fit:cover;display:block;background:#333}
.th span{display:block;font-size:9px;color:#888;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 2px}
#upd{padding:5px;border-top:1px solid #333;flex-shrink:0}
#upd label{display:block;padding:4px;text-align:center;background:#333;color:#aaa;border-radius:3px;cursor:pointer;font-size:11px}
#upd label:hover{background:#444;color:#fff}
#upd input{display:none}
#cf{flex:1;overflow:hidden}
#cf iframe{width:100%;height:100%;border:none;display:block}
</style>
</head>
<body>
<div id="bar">
  <button id="tog" title="Bildergalerie ein-/ausblenden">&#x1F5BC;</button>
  <span class="fn">${esc(entry.filename)}</span>
  <button id="dlbtn" title="Datei herunterladen">&#x2B07; Herunterladen</button>
  <button id="prbtn" title="Als PDF drucken">&#x1F5A8; Drucken</button>
  <a href="javascript:history.back()">&#x2190; Zur\xFCck</a>
</div>
<div id="layout">
  <div id="panel">
    <div id="ph"><span>Bilder im Ordner</span><button id="ref" title="Aktualisieren">&#x21BB;</button></div>
    <div id="imgs"></div>
    <div id="upd"><label><input type="file" id="ufile" accept="image/*" multiple>+ Bild hochladen</label></div>
  </div>
  <div id="cf"><iframe src="${esc(collabUrl)}" allow="fullscreen; clipboard-read; clipboard-write; downloads; popups; popups-to-escape-sandbox"></iframe></div>
</div>
<script>
(function(){
var T=${JSON.stringify(token)},LANG=${JSON.stringify(entry.lang)},DOCDIR=${JSON.stringify(entry.docdir)},SUBDIR=${JSON.stringify(entry.subdir)};
var ORIGIN=${JSON.stringify(origin)};
var fr=document.querySelector('#cf iframe');
// COOL requires Host_PostmessageReady before it accepts any postMessages.
// Listen for App_LoadingStatus and reply immediately.
window.addEventListener('message',function(e){
  if(!e.data)return;
  try{
    var m=typeof e.data==='string'?JSON.parse(e.data):e.data;
    if(m.MessageId==='App_LoadingStatus'){
      fr.contentWindow.postMessage(JSON.stringify({MessageId:'Host_PostmessageReady'}),ORIGIN);
    }
  }catch(err){}
});
document.getElementById('tog').onclick=function(){document.getElementById('panel').classList.toggle('hide');};
function saveAndThen(btn, label, action) {
  var orig=btn.textContent;
  btn.textContent='Speichere…';
  btn.disabled=true;
  fr.contentWindow.postMessage(JSON.stringify({MessageId:'Action_Save',Values:{DontTerminateEdit:true,DontSaveIfUnmodified:false,Notify:true}}),ORIGIN);
  setTimeout(function(){btn.textContent=orig;btn.disabled=false;action();},2500);
}
document.getElementById('dlbtn').onclick=function(){
  saveAndThen(this,'',function(){window.location='/node/wopi/dl/'+encodeURIComponent(T);});
};
document.getElementById('prbtn').onclick=function(){
  saveAndThen(this,'',function(){window.open('/node/wopi/printpdf/'+encodeURIComponent(T),'_blank');});
};
function insertImg(url,name,el){
  var absUrl=location.protocol+'//'+location.host+url;
  if(el){el.style.outline='2px solid #4e9af1';setTimeout(function(){el.style.outline='';},600);}
  try{
    fr.contentWindow.postMessage(JSON.stringify({MessageId:'Grab_Focus'}),ORIGIN);
    setTimeout(function(){
      fr.contentWindow.postMessage(JSON.stringify({MessageId:'Action_InsertGraphic',Values:{url:absUrl}}),ORIGIN);
    },80);
  }catch(e){alert('Einf\xFCgen fehlgeschlagen: '+e);}
}
function loadImgs(){
  var c=document.getElementById('imgs');
  c.innerHTML='<div style="color:#555;font-size:11px;padding:10px 6px">Lade…</div>';
  fetch('/node/wopi/imgfiles?t='+encodeURIComponent(T))
    .then(function(r){return r.json();})
    .then(function(d){
      c.innerHTML='';
      if(!d.files||!d.files.length){c.innerHTML='<div style="color:#555;font-size:11px;padding:10px 6px">Keine Bilder vorhanden</div>';return;}
      d.files.forEach(function(f){
        var div=document.createElement('div');div.className='th';
        div.title=f.relpath+' - Klick: Bild einf\xFCgen';
        var nm=f.name.replace(/&/g,'&amp;').replace(/</g,'&lt;');
        div.innerHTML='<img src="'+f.url+'" loading="lazy"><span>'+nm+'</span>';
        div.onclick=function(){insertImg(f.url,f.name,this);};
        c.appendChild(div);
      });
    })
    .catch(function(){c.innerHTML='<div style="color:#f66;font-size:11px;padding:8px">Fehler beim Laden</div>';});
}
document.getElementById('ref').onclick=loadImgs;
loadImgs();
document.getElementById('ufile').onchange=function(){
  if(!this.files.length)return;
  var fd=new FormData();
  fd.append('lang',LANG);fd.append('docdir',DOCDIR);fd.append('subdir',SUBDIR);
  fd.append('back','/node/wopi/editor?t='+T);
  for(var i=0;i<this.files.length;i++)fd.append('the_file',this.files[i]);
  fetch('/node/files/upload',{method:'POST',body:fd}).then(function(){loadImgs();}).catch(function(e){alert('Upload-Fehler: '+e);});
  this.value='';
};
})();
</script>
</body>
</html>`;
   return reply.type('text/html').send(html);
});

// GET /node/wopi/imgfiles — Bildliste für die Galerie (erstellt temporäre Tokens)
app.get('/node/wopi/imgfiles', async (req, reply) => {
   const token = req.query.t ?? '';
   const entry = wopiTokens.get(token);
   if (!entry || entry.expires < Date.now()) return reply.send({ files: [] });
   const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg']);
   const docRoot = docFolder(entry.lang, entry.docdir);
   if (!docRoot) return reply.send({ files: [] });
   // Nur Bilder aus dem Verzeichnis anzeigen, in dem das Dokument liegt
   const walkDir = path.dirname(entry.filepath);
   const relBase = entry.subdir || '';
   const { lang: eLang, docdir: eDocdir } = entry;
   async function walk(dir, rel, depth) {
      if (depth > 4) return [];
      const result = [];
      try {
         const entries = await readdir(dir, { withFileTypes: true });
         for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
            if (result.length >= 200) break;
            if (/^\.|^_/.test(e.name)) continue;
            const relThis = rel ? `${rel}/${e.name}` : e.name;
            if (e.isDirectory()) { result.push(...await walk(path.join(dir, e.name), relThis, depth + 1)); continue; }
            if (!e.isFile()) continue;
            if (!IMAGE_EXTS.has(path.extname(e.name).toLowerCase())) continue;
            const sig = signImgPath(eLang, eDocdir, relThis);
            const url = `/node/imgserve?lang=${encodeURIComponent(eLang)}&docdir=${encodeURIComponent(eDocdir)}&relpath=${encodeURIComponent(relThis)}&sig=${sig}`;
            result.push({ name: e.name, relpath: relThis, url });
         }
      } catch {}
      return result;
   }
   return reply.send({ files: await walk(walkDir, relBase, 0) });
});

// GET /node/wopi/img/:token — Bilddatei für Galerie-Vorschau und Einfügen
app.get('/node/wopi/img/:token', async (req, reply) => {
   const entry = wopiTokens.get(req.params.token);
   if (!entry || entry.expires < Date.now()) return reply.status(404).send('Not found');
   const MIME = { '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.png':'image/png',
                  '.gif':'image/gif', '.webp':'image/webp', '.svg':'image/svg+xml' };
   const mime = MIME[path.extname(entry.filename).toLowerCase()] ?? 'application/octet-stream';
   try {
      const s = await fsStat(entry.filepath);
      reply.header('Content-Type', mime).header('Content-Length', s.size);
      return reply.send(createReadStream(entry.filepath));
   } catch { return reply.status(404).send('Not found'); }
});

const EMBED_SCRIPT = path.join(import.meta.dirname, 'lib', 'embedOdfImages.py');
const ODF_EXTS     = new Set(['.odt', '.ods', '.odp']);

// GET /node/wopi/dl/:token — Dokument als Download ausliefern.
// ODF-Dateien werden vor dem Download nachbearbeitet: verlinkte imgserve-Bilder
// werden als eingebettete Dateien in das ODF-ZIP eingebettet.
app.get('/node/wopi/dl/:token', async (req, reply) => {
   const entry = wopiTokens.get(req.params.token);
   if (!entry || entry.expires < Date.now()) return reply.status(410).type('text/html').send('<p>Session abgelaufen.</p>');
   const EXT_MIME = {
      '.odt':'application/vnd.oasis.opendocument.text',
      '.ods':'application/vnd.oasis.opendocument.spreadsheet',
      '.odp':'application/vnd.oasis.opendocument.presentation',
      '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation',
   };
   const ext  = path.extname(entry.filename).toLowerCase();
   const mime = EXT_MIME[ext] ?? 'application/octet-stream';
   const encoded = encodeURIComponent(entry.filename);

   try {
      const s = await fsStat(entry.filepath);
      reply.header('Content-Type', mime)
           .header('Content-Length', s.size)
           .header('Content-Disposition', `attachment; filename="${entry.filename}"; filename*=UTF-8''${encoded}`);
      return reply.send(createReadStream(entry.filepath));
   } catch { return reply.status(404).send('Not found'); }
});

// GET /node/wopi/printpdf/:token — Dokument per Collabora in PDF konvertieren und als PDF öffnen
app.get('/node/wopi/printpdf/:token', async (req, reply) => {
   const entry = wopiTokens.get(req.params.token);
   if (!entry || entry.expires < Date.now()) return reply.status(410).type('text/html').send('<p>Session abgelaufen.</p>');
   let fileData;
   try { fileData = await readFile(entry.filepath); } catch { return reply.status(404).send('Datei nicht gefunden'); }

   const boundary = 'WOPIBound' + randomBytes(8).toString('hex');
   const header   = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="data"; filename="${entry.filename}"\r\nContent-Type: application/octet-stream\r\n\r\n`
   );
   const footer   = Buffer.from(`\r\n--${boundary}--\r\n`);
   const body     = Buffer.concat([header, fileData, footer]);

   let resp;
   try {
      resp = await fetch('http://localhost:9980/cool/convert-to/pdf', {
         method:  'POST',
         headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
         body,
      });
   } catch (e) {
      return reply.status(502).type('text/plain').send('Collabora nicht erreichbar: ' + e.message);
   }
   if (!resp.ok) return reply.status(502).type('text/plain').send('PDF-Konvertierung fehlgeschlagen (' + resp.status + ')');

   const pdf     = Buffer.from(await resp.arrayBuffer());
   const pdfName = path.basename(entry.filename, path.extname(entry.filename)) + '.pdf';
   const encoded = encodeURIComponent(pdfName);
   reply.header('Content-Type', 'application/pdf')
        .header('Content-Length', pdf.length)
        .header('Content-Disposition', `inline; filename="${pdfName}"; filename*=UTF-8''${encoded}`);
   return reply.send(pdf);
});

// GET /wopi/files/:docId — CheckFileInfo
app.get('/wopi/files/:docId', async (req, reply) => {
   const token = req.query.access_token ?? '';
   const entry = wopiTokens.get(token);
   if (!entry || entry.expires < Date.now() || entry.docId !== req.params.docId)
      return reply.status(404).send('Not found');
   let size = 0, mtime = new Date();
   try { const s = await fsStat(entry.filepath); size = s.size; mtime = s.mtime; } catch {}
   const iso = mtime.toISOString().replace(/(\d{3})Z$/, '$1000Z');
   return reply.send({
      BaseFileName:        entry.filename,
      Size:                size,
      Version:             iso,
      UserId:              entry.userid,
      UserFriendlyName:          entry.username ?? entry.userid,
      UserCanWrite:              entry.canWrite,
      DisableExport:             true,
      DisablePrint:              true,
      SupportsUpdate:            true,
      SupportsLocks:             true,
      SupportsExtendedLockLength: true,
      SupportsFolders:           false,
      SupportsRename:            false,
      SupportsDeleteFile:        false,
      SupportsPutRelative:       false,
      LastModifiedTime:          iso,
   });
});

// GET /wopi/files/:docId/contents — GetFile
app.get('/wopi/files/:docId/contents', async (req, reply) => {
   const token = req.query.access_token ?? '';
   const entry = wopiTokens.get(token);
   if (!entry || entry.expires < Date.now() || entry.docId !== req.params.docId)
      return reply.status(404).send('Not found');
   try {
      const s = await fsStat(entry.filepath);
      reply.header('Content-Length', s.size);
      return reply.send(createReadStream(entry.filepath));
   } catch { return reply.status(404).send('Not found'); }
});

// POST /wopi/files/:docId/contents — PutFile
app.post('/wopi/files/:docId/contents', async (req, reply) => {
   const token = req.query.access_token ?? '';
   const entry = wopiTokens.get(token);
   if (!entry || entry.expires < Date.now() || entry.docId !== req.params.docId)
      return reply.status(404).send('Not found');
   if (!entry.canWrite) return reply.status(403).send('Read only');

   const reqLock = req.headers['x-wopi-lock'] ?? '';
   const lock    = wopiLocks.get(entry.docId);
   if (lock && lock.lockId !== reqLock && lock.expires > Date.now())
      return reply.status(409).header('X-WOPI-Lock', lock.lockId).send('Conflict');

   // req.body ist Buffer (via addContentTypeParser für application/octet-stream)
   const buf = req.body;
   if (!buf || !buf.length) return reply.status(400).send('Empty body');
   await ensureLocalDoc(entry.lang, entry.docdir);
   await writeFile(entry.filepath, buf);
   chownAsync(entry.filepath);

   // ODF: verlinkte imgserve-Bilder sofort einbetten (synchron, bevor 200 zurückgeht)
   if (ODF_EXTS.has(path.extname(entry.filepath).toLowerCase())) {
      await new Promise(resolve => {
         execFile('python3', [EMBED_SCRIPT, entry.filepath, config.workbase],
            { timeout: 30_000 },
            (err, _stdout, stderr) => {
               if (stderr) msg('embedOdfImages', stderr.trim());
               if (err) error('embedOdfImages failed:', err.message);
               resolve();
            });
      });
   }

   const s   = await fsStat(entry.filepath);
   const iso = s.mtime.toISOString().replace(/(\d{3})Z$/, '$1000Z');
   return reply.send({ LastModifiedTime: iso });
});

// POST /wopi/files/:docId — Lock / Unlock / RefreshLock / GetLock
app.post('/wopi/files/:docId', async (req, reply) => {
   const token    = req.query.access_token ?? '';
   const entry    = wopiTokens.get(token);
   if (!entry || entry.expires < Date.now() || entry.docId !== req.params.docId)
      return reply.status(404).send('Not found');
   const docId    = entry.docId;
   const override = (req.headers['x-wopi-override'] ?? '').toUpperCase();
   const reqLock  = req.headers['x-wopi-lock'] ?? '';

   if (override === 'GET_LOCK') {
      const l = wopiLocks.get(docId);
      return reply.status(200).header('X-WOPI-Lock', l?.lockId ?? '').send();
   }
   if (override === 'LOCK' || override === 'REFRESH_LOCK') {
      const existing = wopiLocks.get(docId);
      if (existing && existing.lockId !== reqLock && existing.expires > Date.now())
         return reply.status(409).header('X-WOPI-Lock', existing.lockId)
            .header('X-WOPI-Lock-Failure-Reason', 'Locked by another').send();
      const lockId = reqLock || randomBytes(8).toString('hex');
      wopiLocks.set(docId, { lockId, expires: Date.now() + 30 * 60_000 });
      return reply.status(200).header('X-WOPI-Lock', lockId).send();
   }
   if (override === 'UNLOCK') {
      wopiLocks.delete(docId);
      return reply.status(200).header('X-WOPI-Lock', '').send();
   }
   if (override === 'PUT_RELATIVE') {
      if (!entry.canWrite) return reply.status(403).send('Read only');

      const suggested  = req.headers['x-wopi-suggestedtarget']  ?? '';
      const relTarget  = req.headers['x-wopi-relativetarget']   ?? '';
      const allowOver  = (req.headers['x-wopi-overwriterelativetarget'] ?? '').toLowerCase() === 'true';
      const docDir     = path.dirname(entry.filepath);

      let fname;
      if (relTarget) {
         fname = path.basename(relTarget);
         const fpath = path.join(docDir, fname);
         let exists = false;
         try { await fsStat(fpath); exists = true; } catch {}
         if (exists && !allowOver) {
            const ext2 = path.extname(fname);
            const base2 = fname.slice(0, fname.length - ext2.length);
            let n = 1, alt = fname;
            while (true) {
               try { await fsStat(path.join(docDir, alt)); alt = `${base2} (${n++})${ext2}`; } catch { break; }
            }
            return reply.status(409).header('X-WOPI-ValidRelativeTarget', alt).send('Conflict');
         }
      } else if (suggested) {
         const ext2 = suggested.startsWith('.') ? suggested : path.extname(suggested);
         const rawBase = suggested.startsWith('.') ? randomBytes(6).toString('hex') : path.basename(suggested, ext2);
         let candidate = `${rawBase}${ext2}`, n = 1;
         while (true) {
            try { await fsStat(path.join(docDir, candidate)); candidate = `${rawBase} (${n++})${ext2}`; } catch { break; }
         }
         fname = candidate;
      } else {
         return reply.status(400).send('No target specified');
      }

      // Collect body — Buffer from parser or raw stream
      let buf = req.body;
      if (!buf) {
         const chunks = [];
         for await (const chunk of req.raw) chunks.push(chunk);
         buf = Buffer.concat(chunks);
      }
      if (!buf || !buf.length) return reply.status(400).send('Empty body');

      const newPath = path.join(docDir, fname);
      await ensureLocalDoc(entry.lang, entry.docdir);
      await writeFile(newPath, buf);
      chownAsync(newPath);

      const newToken = randomBytes(16).toString('base64url');
      const newDocId = signDocId(entry.lang ?? 'de', entry.docdir ?? '', entry.subdir ?? '', fname);
      wopiTokens.set(newToken, {
         filepath: newPath, canWrite: false,
         expires: Date.now() + 7_200_000, filename: fname,
         userid: entry.userid, username: entry.username,
         lang: entry.lang, docdir: entry.docdir, subdir: entry.subdir, docId: newDocId,
      });
      return reply.send({ Name: fname, Url: `http://localhost:3001/wopi/files/${newDocId}`, AccessToken: newToken, AccessTokenTTL: 7_200_000 });
   }
   return reply.status(501).send('Not implemented');
});
