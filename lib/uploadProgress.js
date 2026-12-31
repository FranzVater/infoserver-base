// Shared upload progress bar for processors that upload via /node/files/upload.
//
// uploadProgressScript(lang) — client function isUpload(url, formData, wrap, back, btn),
//    defined once per page even if several processors emit it.
// uploadProgressHtml()       — the bar markup; pass its element as `wrap`.

import { t } from './texts.js';
import { IMAGE_EXTS, VIDEO_EXTS, UPLOAD_LIMITS, formatSize } from './uploadLimits.js';

// JSON.stringify yields a safe JS string literal; '<' is escaped so the
// text cannot close the surrounding <script> element.
const js = s => JSON.stringify(s).replace(/</g, '\\u003c');

export function uploadProgressScript(lang) {
   const T = {
      file:    t('upload_file',     lang, 'Datei'),
      files:   t('upload_files',    lang, 'Dateien'),
      start:   t('upload_start',    lang, 'Beginne Upload von {n} …'),
      percent: t('upload_percent',  lang, '{pct}% von {n} hochgeladen …'),
      done:    t('upload_done',     lang, 'Fertig, Seite wird aktualisiert …'),
      failed:  t('upload_failed',   lang, 'Fehler beim Hochladen (Status {status}).'),
      network: t('upload_network',  lang, 'Netzwerkfehler beim Hochladen.'),
      tooBig:  t('upload_too_large', lang, '{name} ist zu groß ({size}, erlaubt sind {max}).'),
   };
   const L = {
      image: UPLOAD_LIMITS.image, video: UPLOAD_LIMITS.video, other: UPLOAD_LIMITS.other,
      imageExts: IMAGE_EXTS, videoExts: VIDEO_EXTS,
      label: { image: formatSize(UPLOAD_LIMITS.image), video: formatSize(UPLOAD_LIMITS.video), other: formatSize(UPLOAD_LIMITS.other) },
   };
   return `<script>
window.isUpload = window.isUpload || function(url, fd, wrap, back, btn){
   var T = {file:${js(T.file)},files:${js(T.files)},start:${js(T.start)},percent:${js(T.percent)},done:${js(T.done)},failed:${js(T.failed)},network:${js(T.network)},tooBig:${js(T.tooBig)}};
   var L = ${js(L)};
   var bar = wrap.querySelector('.upload_bar'), text = wrap.querySelector('.upload_text');
   var n = fd.getAll('the_file').length, nf = n + ' ' + (n === 1 ? T.file : T.files);
   function say(s, v){ text.textContent = s.replace('{n}', nf).replace('{pct}', v).replace('{status}', v); }
   function fail(s, v){ say(s, v); if (btn) btn.disabled = false; }
   function mb(b){ var m = b / 1048576; return m >= 1024 ? (Math.round(m / 102.4) / 10) + ' GB' : Math.max(1, Math.round(m)) + ' MB'; }

   // same limits as the server, checked here so a too large file is not sent first
   function kind(f){
      var ext = (f.name.split('.').pop() || '').toLowerCase();
      return L.imageExts.indexOf(ext) >= 0 ? 'image' : L.videoExts.indexOf(ext) >= 0 ? 'video' : 'other';
   }
   var big = fd.getAll('the_file').filter(function(f){ return f.size > L[kind(f)]; });
   if (big.length) {
      wrap.style.display = 'block';
      text.textContent = big.map(function(f){ return T.tooBig.replace('{name}', f.name).replace('{size}', mb(f.size)).replace('{max}', L.label[kind(f)]); }).join(' ');
      return;
   }

   wrap.style.display = 'block';
   if (btn) btn.disabled = true;
   bar.style.width = '0%';
   say(T.start);

   var xhr = new XMLHttpRequest();
   xhr.open('POST', url, true);
   xhr.upload.onprogress = function(e){
      if (!e.lengthComputable) return;
      var pct = Math.round(e.loaded / e.total * 100);
      bar.style.width = pct + '%';
      say(T.percent, pct);
   };
   xhr.onload = function(){
      if (xhr.status >= 200 && xhr.status < 400) {
         bar.style.width = '100%';
         say(T.done);
         window.location.href = back || window.location.href;
      } else fail(T.failed, xhr.status);
   };
   xhr.onerror = function(){ fail(T.network); };
   xhr.send(fd);
};
</script>\n`;
}

export function uploadProgressHtml() {
   return `<div class="upload_progress" style="display:none;margin-top:0.5em;">`
        + `<div style="background:#eee;border:1px solid #ccc;border-radius:4px;height:18px;width:100%;max-width:300px;overflow:hidden;">`
        + `<div class="upload_bar" style="background:#036;height:100%;width:0%;"></div>`
        + `</div>`
        + `<div class="upload_text" style="font-size:0.85em;color:#666;margin-top:2px;"></div>`
        + `</div>`;
}
