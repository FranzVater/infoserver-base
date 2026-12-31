/**
 * @desc  Browsable file tree of a doc subdirectory (e.g. a symlinked cloud folder); folders navigate via ?path=, files link directly; every folder can be downloaded as a ZIP. With write permission: rename, move to another folder, delete (non-empty folders after an extra prompt), create folder, upload files and folders.
 * @args  [-subdir <string>  Subdirectory within the doc folder (default: cloud).]  [-viewer <string>  Page used for folder navigation (default: the calling page).]  [-guipage <string>  Processing segment for file links (default: wikipage).]  [-path <string>  Start path inside subdir (URL param path overrides).]  [-readonly 1  Suppress write actions.]
 * @example  #&#91;CloudDocTree -subdir "cloud" -viewer "cloud.html"]#
 */
import { readdir, stat } from 'fs/promises';
import path from 'path';
import { parseArgs } from '../lib/parseArgs.js';
import { esc, ICON_PENCIL, icon } from '../lib/formHelper.js';
import { config } from '../lib/config.js';
import { t } from '../lib/texts.js';
import { uploadProgressScript, uploadProgressHtml } from '../lib/uploadProgress.js';

// Same bit as /node/files/* checks (set for publisher, upload and owner)
const WRITE_BIT = 8;
// Publisher bit: may create share links (as PageFunctions)
const SHARE_BIT = 2;

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

const TEXT_EDIT_EXTS  = new Set(['txt','md','ini','conf','cfg','log','csv','json','xml','yaml','yml','sh','js','css','html','htm','svg','meta','sort','tcl','py','c','h']);
const IMAGE_EXTS      = new Set(['jpg','jpeg','png','gif','webp','svg','bmp']);
const PDF_EXT         = 'pdf';
const WOPI_EXTS       = new Set(['odt','docx','ods','xlsx']);

function fileExt(name) { return path.extname(name).replace('.', '').toLowerCase(); }
function isEditable(name) { return TEXT_EDIT_EXTS.has(fileExt(name)); }
function isImage(name)    { return IMAGE_EXTS.has(fileExt(name)); }
function isPdf(name)      { return fileExt(name) === PDF_EXT; }
function isMd(name)       { return fileExt(name) === 'md'; }
function isHtml(name)     { return ['html','htm'].includes(fileExt(name)); }
function isWopi(name)     { return WOPI_EXTS.has(fileExt(name)); }

function aceMode(name) {
   return { css:'css', js:'javascript', json:'json', xml:'xml', svg:'xml',
            md:'markdown', html:'html', htm:'html', sh:'sh', yaml:'yaml', yml:'yaml',
            tcl:'tcl', py:'python', c:'c_cpp', h:'c_cpp' }[fileExt(name)] ?? 'text';
}

// Hidden files count too: they would make rmdir fail
async function hasEntries(dir) {
   try { return (await readdir(dir)).length > 0; } catch { return false; }
}

function encPath(p) {
   return p.split('/').map(encodeURIComponent).join('/');
}

// Posts the container's common fields plus extra fields as a hidden form
// (state-changing actions must not be GET links, see wiki_helpers.js postAction)
const SCRIPT = `<script>
function cdtPost(el, action, extra){
   var box = el.closest('.clouddoctree'), li = el.closest('li'), f = document.createElement('form');
   f.method = 'post'; f.action = '/node/files/' + action; f.style.display = 'none';
   var subdir = (li && li.dataset.subdir) ? li.dataset.subdir : box.dataset.subdir;
   var fields = { lang: box.dataset.lang, docdir: box.dataset.docdir, subdir: subdir, back: box.dataset.back };
   for (var k in extra) fields[k] = extra[k];
   for (var k in fields) { var i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = fields[k]; f.appendChild(i); }
   document.body.appendChild(f); f.submit();
}
function cdtRename(el){
   cdtMenuClose();
   var name = el.closest('li').dataset.name, n = prompt(el.dataset.prompt, name);
   if (n && n !== name) cdtPost(el, 'rename', { file: name, newname: n });
}
function cdtDelete(el){
   cdtMenuClose();
   var li = el.closest('li'), name = li.dataset.name;
   if (li.dataset.nonempty) {
      if (confirm('"' + name + '": ' + el.dataset.promptFull)) cdtPost(el, 'delete', { file: name, recursive: '1' });
   } else if (confirm('"' + name + '" ' + el.dataset.prompt)) cdtPost(el, 'delete', { file: name });
}

// ── Dropdown-Menü ─────────────────────────────────────────────────────────────
var _cdtMenu = null;
function cdtMenuClose(){ if (_cdtMenu) { _cdtMenu.remove(); _cdtMenu = null; } }
function cdtMenuOpen(btn){
   cdtMenuClose();
   var li = btn.closest('li');
   var items = JSON.parse(btn.dataset.items);
   var menu = document.createElement('div');
   menu.className = 'cdt_menu';
   items.forEach(function(item){
      var a = document.createElement('a');
      a.href = '#';
      a.textContent = item.label;
      if (item.dl) {
         a.href = item.dl; a.download = ''; a.onclick = function(){ cdtMenuClose(); };
      } else {
         a.onclick = function(e){ e.preventDefault(); cdtMenuClose(); item.fn && window[item.fn](li, item.arg); };
      }
      menu.appendChild(a);
   });
   document.body.appendChild(menu);
   _cdtMenu = menu;
   var r = btn.getBoundingClientRect();
   var left = r.left + window.scrollX;
   var top  = r.bottom + window.scrollY + 2;
   if (left + 160 > window.innerWidth) left = r.right + window.scrollX - 160;
   menu.style.left = left + 'px';
   menu.style.top  = top  + 'px';
   menu.style.display = 'block';
}
function cdtMenuRename(li, arg){ cdtPost(li.querySelector('.cdt_menubtn'), 'rename', { file: li.dataset.name, newname: prompt(arg, li.dataset.name) || li.dataset.name }); }
function cdtMenuCopyAs(li, arg){ var n = prompt(arg, li.dataset.name); if (n && n.trim() && n.trim() !== li.dataset.name) cdtPost(li.querySelector('.cdt_menubtn'), 'copy', { file: li.dataset.name, newname: n.trim() }); }
function cdtMenuDelete(li, arg){
   var args = JSON.parse(arg);
   if (li.dataset.nonempty) {
      if (confirm('"' + li.dataset.name + '": ' + args.full)) cdtPost(li.querySelector('.cdt_menubtn'), 'delete', { file: li.dataset.name, recursive: '1' });
   } else if (confirm('"' + li.dataset.name + '" ' + args.msg)) {
      cdtPost(li.querySelector('.cdt_menubtn'), 'delete', { file: li.dataset.name });
   }
}
// ── Ordner teilen ────────────────────────────────────────────────────────────
// Folder share links (/node/ajax/page-share with subpath): list, show link and
// password again, rename, revoke, create.
function cdtMenuShare(li, arg){
   var a = JSON.parse(arg), box = li.closest('.clouddoctree');
   var subpath = box.dataset.subdir + '/' + li.dataset.name;
   var old = document.getElementById('cdt_share'); if (old) old.remove();
   var dlg = document.createElement('dialog');
   dlg.id = 'cdt_share';
   dlg.style.cssText = 'max-width:38em;width:92vw';
   dlg.innerHTML = '<h3 style="margin-top:0"></h3><p class="cdt_sh_path" style="color:#666;margin:0 0 .5em"></p>'
      + '<div class="cdt_sh_list" style="min-height:1.5em"></div><hr>'
      + '<p><label class="cdt_sh_l_label"></label><br><input class="cdt_sh_label" type="text" maxlength="200" style="width:100%;box-sizing:border-box"></p>'
      + '<p><label class="cdt_sh_l_days"></label> <input class="cdt_sh_days" type="number" min="1" placeholder="∞" style="width:5em"></p>'
      + '<p><label><input type="checkbox" class="cdt_sh_rw"> <span class="cdt_sh_l_rw"></span></label></p>'
      + '<p><label class="cdt_sh_l_pw"></label><br><input class="cdt_sh_pw" type="text" autocomplete="off" style="width:100%;box-sizing:border-box"></p>'
      + '<p><button type="button" class="btn btn-primary cdt_sh_create"></button></p>'
      + '<div class="cdt_sh_result" style="display:none"></div>'
      + '<p class="cdt_sh_err" style="display:none;color:red"></p>'
      + '<p style="text-align:right"><button type="button" class="btn cdt_sh_close"></button></p>';
   var q = function(c){ return dlg.querySelector('.' + c); };
   q('cdt_sh_path').innerHTML = FOLDER + ' '; q('cdt_sh_path').appendChild(document.createTextNode(subpath));
   dlg.querySelector('h3').textContent = a.title;
   q('cdt_sh_l_label').textContent = a.label; q('cdt_sh_l_days').textContent = a.days;
   q('cdt_sh_l_rw').textContent = a.writable; q('cdt_sh_l_pw').textContent = a.password;
   q('cdt_sh_create').textContent = a.create; q('cdt_sh_close').textContent = a.close;
   var fmt = function(d){ return d ? new Date(d).toLocaleDateString('de-DE') : '∞'; };
   var PENCIL = '${ICON_PENCIL}', FOLDER = '${icon('folder')}', LOCK = '${icon('lock')}';
   // text: plain label, or markup (an icon such as PENCIL) when it starts with '<'
   function btn(text, fn){
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'btn'; b.style.cssText = 'font-size:.85em;padding:.1em .5em';
      b[text.charAt(0) === '<' ? 'innerHTML' : 'textContent'] = text; b.onclick = fn;
      return b;
   }
   // Read-only field plus copy button
   function copyField(label, value){
      var p = document.createElement('div');
      p.style.cssText = 'display:flex;gap:.4em;align-items:center;margin:.2em 0';
      var l = document.createElement('span'); l.textContent = label; l.style.minWidth = '5.5em';
      var i = document.createElement('input'); i.type = 'text'; i.readOnly = true; i.value = value; i.style.cssText = 'flex:1;font-size:.85em';
      var c = btn(a.copy, function(){
         i.select();
         if (navigator.clipboard) navigator.clipboard.writeText(i.value).catch(function(){ document.execCommand('copy'); });
         else document.execCommand('copy');
         c.textContent = '✓'; setTimeout(function(){ c.textContent = a.copy; }, 1500);
      });
      p.appendChild(l); p.appendChild(i); p.appendChild(c);
      return p;
   }
   function showSecret(el, url, pw){
      el.innerHTML = '';
      if (url) el.appendChild(copyField(a.link, url)); else { el.textContent = a.nourl; return; }
      if (pw) el.appendChild(copyField(a.pwlabel, pw));
   }
   function load(){
      fetch('/node/ajax/page-share?docPath=' + encodeURIComponent(a.docPath) + '&subpath=' + encodeURIComponent(subpath))
         .then(function(r){ return r.json(); })
         .then(function(d){
            var el = q('cdt_sh_list');
            if (d.Result !== 'OK') { el.textContent = d.Message || 'Fehler'; return; }
            if (!d.Records.length) { el.textContent = a.empty; return; }
            el.innerHTML = '';
            d.Records.forEach(function(r){
               var item = document.createElement('div');
               item.style.cssText = 'padding:.3em 0;border-bottom:1px solid #eee';
               var row = document.createElement('div');
               row.style.cssText = 'display:flex;gap:.5em;align-items:center;flex-wrap:wrap;font-size:.9em';
               var name = document.createElement('strong'); name.textContent = r.label || a.nolabel;
               if (!r.label) name.style.cssText = 'font-weight:normal;font-style:italic;color:#888';
               var meta = document.createElement('span'); meta.style.cssText = 'color:#666;flex:1';
               meta.textContent = fmt(r.created_at) + ' – ' + fmt(r.expires_at) + ' · ' + (r.writable ? a.rw : a.ro);
               if (r.has_password) {
                  var lk = document.createElement('span'); lk.title = a.password; lk.innerHTML = ' · ' + LOCK;
                  meta.appendChild(lk);
               }
               meta.appendChild(document.createTextNode(' · ' + (r.access_count || 0) + '×'));
               var sec = document.createElement('div'); sec.style.display = 'none';
               row.appendChild(name); row.appendChild(meta);
               row.appendChild(btn(a.show, function(){
                  if (sec.style.display !== 'none') { sec.style.display = 'none'; return; }
                  fetch('/node/ajax/page-share/' + r.id + '/secret').then(function(x){ return x.json(); })
                     .then(function(x){
                        if (x.Result !== 'OK') { alert(x.Message || 'Fehler'); return; }
                        showSecret(sec, x.Records.url, x.Records.password); sec.style.display = 'block';
                     });
               }));
               row.appendChild(btn(PENCIL, function(){
                  var n = prompt(a.label, r.label || '');
                  if (n === null) return;
                  fetch('/node/ajax/page-share/' + r.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                     body: JSON.stringify({ label: n }) }).then(function(x){ return x.json(); })
                     .then(function(x){ if (x.Result === 'OK') load(); else alert(x.Message || 'Fehler'); });
               }));
               var rv = btn(a.revoke, function(){
                  if (!confirm(a.confirm)) return;
                  fetch('/node/ajax/page-share/' + r.id, { method: 'DELETE' }).then(function(x){ return x.json(); })
                     .then(function(x){ if (x.Result === 'OK') load(); else alert(x.Message || 'Fehler'); });
               });
               rv.style.color = '#c33'; row.appendChild(rv);
               item.appendChild(row); item.appendChild(sec); el.appendChild(item);
            });
         });
   }
   q('cdt_sh_create').onclick = function(){
      var days = q('cdt_sh_days').value.trim(), pw = q('cdt_sh_pw').value, err = q('cdt_sh_err');
      err.style.display = 'none';
      fetch('/node/ajax/page-share', { method: 'POST', headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ docPath: a.docPath, subpath: subpath, label: q('cdt_sh_label').value,
                                expiresInDays: days ? parseInt(days, 10) : null,
                                writable: q('cdt_sh_rw').checked, password: pw || null }) })
         .then(function(r){ return r.json(); })
         .then(function(d){
            if (d.Result !== 'OK') { err.textContent = d.Message || 'Fehler'; err.style.display = 'block'; return; }
            showSecret(q('cdt_sh_result'), d.Records.shareUrl, pw); q('cdt_sh_result').style.display = 'block';
            q('cdt_sh_label').value = ''; q('cdt_sh_days').value = ''; q('cdt_sh_rw').checked = false; q('cdt_sh_pw').value = '';
            load();
         })
         .catch(function(e){ err.textContent = String(e); err.style.display = 'block'; });
   };
   q('cdt_sh_close').onclick = function(){ dlg.close(); dlg.remove(); };
   document.body.appendChild(dlg);
   load();
   dlg.showModal();
}
// ── Verschieben ──────────────────────────────────────────────────────────────
function cdtMenuMove(li, arg){
   var box = li.closest('.clouddoctree'), a = JSON.parse(arg);
   var root = box.dataset.root, cur = box.dataset.subdir;               // cur: relative to the doc folder
   var curRel = cur === root ? '' : cur.slice(root.length + 1);
   var name = li.dataset.name, isDir = li.classList.contains('folder');
   var self = curRel ? curRel + '/' + name : name;
   fetch('/node/files/folders?lang=' + encodeURIComponent(box.dataset.lang) + '&docdir=' + encodeURIComponent(box.dataset.docdir) + '&root=' + encodeURIComponent(root))
      .then(function(r){ return r.ok ? r.json() : Promise.reject(); })
      .then(function(d){
         var opts = d.folders.filter(function(f){
            return f !== curRel && !(isDir && (f === self || f.indexOf(self + '/') === 0));
         });
         if (!opts.length) { alert(a.none); return; }
         var ov = document.createElement('div');
         ov.id = 'cdt_move';
         ov.innerHTML = '<div class="cdt_move_box"><p></p><select class="chosen-select" style="width:100%"></select>' +
            '<div style="margin-top:1em;text-align:right"><button type="button" class="cdt_move_ok"></button> <button type="button" class="cdt_move_cancel"></button></div></div>';
         ov.querySelector('p').textContent = '"' + name + '" ' + a.title;
         var sel = ov.querySelector('select');
         opts.forEach(function(f){ var o = document.createElement('option'); o.value = f; o.textContent = f ? '/ ' + f : '/ (' + a.root + ')'; sel.appendChild(o); });
         ov.querySelector('.cdt_move_ok').textContent = a.ok;
         ov.querySelector('.cdt_move_cancel').textContent = a.cancel;
         document.body.appendChild(ov);
         if (window.jQuery && jQuery.fn.chosen) jQuery(sel).chosen({ width: '100%', search_contains: true });
         ov.querySelector('.cdt_move_cancel').onclick = function(){ ov.remove(); };
         ov.querySelector('.cdt_move_ok').onclick = function(){
            var dest = sel.value; ov.remove();
            cdtPost(li.querySelector('.cdt_menubtn'), 'move', { root: root, file: name, dest: dest });
         };
      })
      .catch(function(){ alert(a.error); });
}
document.addEventListener('click', function(e){ if (_cdtMenu && !_cdtMenu.contains(e.target) && !e.target.classList.contains('cdt_menubtn')) cdtMenuClose(); });
function cdtUpload(input){
   var box = input.closest('.clouddoctree'), files = input.files, fd = new FormData();
   if (!files.length) return;
   ['lang', 'docdir', 'subdir', 'back'].forEach(function(k){ fd.append(k, box.dataset[k]); });
   for (var i = 0; i < files.length; i++) {
      fd.append('relpath', files[i].webkitRelativePath || files[i].name);
      fd.append('the_file', files[i], files[i].name);
   }
   isUpload('/node/files/upload', fd, box.querySelector('.upload_progress'), box.dataset.back, null);
}

// ── Inline viewer / editor modal ─────────────────────────────────────────────
var _cdtModal = null, _cdtEditor = null, _cdtEditorFile = null, _cdtEditorBox = null;

function cdtModalClose(){
   if (_cdtModal) { _cdtModal.style.display = 'none'; }
   if (_cdtEditor) { _cdtEditor.destroy(); _cdtEditor = null; }
   _cdtEditorFile = null; _cdtEditorBox = null;
}

function cdtModalEnsure(){
   if (_cdtModal) return _cdtModal;
   var m = document.createElement('div');
   m.id = 'cdt_modal';
   m.innerHTML =
      '<div id="cdt_modal_backdrop" onclick="cdtModalClose()"></div>' +
      '<div id="cdt_modal_box">' +
        '<div id="cdt_modal_toolbar">' +
          '<button id="cdt_modal_prev" style="display:none" onclick="cdtImageNav(-1)">&#x25C4;</button>' +
          '<button id="cdt_modal_next" style="display:none" onclick="cdtImageNav(1)">&#x25BA;</button>' +
          '<span id="cdt_modal_title" style="margin-left:.4em"></span>' +
          '<span style="flex:1"></span>' +
          '<button id="cdt_modal_save" style="display:none" onclick="cdtEditorSave()">Speichern</button>' +
          '<span id="cdt_modal_saved" style="display:none;color:green;margin:0 .5em">&#10003; Gespeichert</span>' +
          '<button onclick="cdtModalClose()">&#x2715;</button>' +
        '</div>' +
        '<div id="cdt_modal_body"></div>' +
      '</div>';
   document.body.appendChild(m);
   _cdtModal = m;
   return m;
}

var _cdtImages = [], _cdtImageIdx = 0;

function cdtViewImage(el){
   var li  = el.closest('li');
   var ul  = li.parentElement;
   _cdtImages = Array.from(ul.querySelectorAll('li[data-imgsrc]')).map(function(l){
      return { src: l.dataset.imgsrc, name: l.dataset.name };
   });
   _cdtImageIdx = _cdtImages.findIndex(function(img){ return img.src === li.dataset.imgsrc; });
   cdtShowImage();
}

function cdtShowImage(){
   var img = _cdtImages[_cdtImageIdx];
   if (!img) return;
   cdtModalEnsure();
   document.getElementById('cdt_modal_title').textContent = img.name + (_cdtImages.length > 1 ? '  (' + (_cdtImageIdx + 1) + '/' + _cdtImages.length + ')' : '');
   document.getElementById('cdt_modal_save').style.display = 'none';
   document.getElementById('cdt_modal_saved').style.display = 'none';
   var body = document.getElementById('cdt_modal_body');
   body.innerHTML = '<img src="' + img.src + '" style="max-width:100%;max-height:75vh;display:block;margin:auto">';
   _cdtModal.className = 'cdt_modal_image';
   _cdtModal.style.display = 'flex';
   var multi = _cdtImages.length > 1;
   var prev = document.getElementById('cdt_modal_prev');
   var next = document.getElementById('cdt_modal_next');
   prev.style.display = multi ? '' : 'none';
   next.style.display = multi ? '' : 'none';
   prev.disabled = _cdtImageIdx === 0;
   next.disabled = _cdtImageIdx === _cdtImages.length - 1;
}

function cdtImageNav(dir){
   var idx = _cdtImageIdx + dir;
   if (idx >= 0 && idx < _cdtImages.length) { _cdtImageIdx = idx; cdtShowImage(); }
}

function cdtViewPdf(src){
   window.open(src, '_blank');
}

function cdtOpenText(el, canWrite){
   var li = el.closest('li');
   var box = li.closest('.clouddoctree');
   var file = li.dataset.name;
   var subdir = li.dataset.subdir;
   var params = '?lang=' + encodeURIComponent(box.dataset.lang) +
                '&docdir=' + encodeURIComponent(box.dataset.docdir) +
                '&subdir=' + encodeURIComponent(subdir) +
                '&file=' + encodeURIComponent(file);
   cdtModalEnsure();
   document.getElementById('cdt_modal_title').textContent = file;
   document.getElementById('cdt_modal_save').style.display = canWrite ? '' : 'none';
   document.getElementById('cdt_modal_saved').style.display = 'none';
   var body = document.getElementById('cdt_modal_body');
   body.innerHTML = '<div id="cdt_ace_editor" style="width:100%;height:70vh"></div>';
   _cdtModal.className = 'cdt_modal_text';
   _cdtModal.style.display = 'flex';
   _cdtEditorFile = { lang: box.dataset.lang, docdir: box.dataset.docdir, subdir: subdir, file: file };
   _cdtEditorBox = box;

   fetch('/node/files/read' + params)
      .then(function(r){ return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function(data){
         if (typeof ace === 'undefined') {
            body.innerHTML = '<pre style="padding:1em;overflow:auto;height:70vh">' +
               data.content.replace(/&/g,'&amp;').replace(/</g,'&lt;') + '</pre>';
            return;
         }
         var ed = ace.edit('cdt_ace_editor');
         ed.setTheme('ace/theme/eclipse');
         var acemode = li.dataset.acemode || el.dataset.acemode || 'text';
         ed.getSession().setMode('ace/mode/' + acemode);
         ed.setValue(data.content, -1);
         ed.setOptions({ fontFamily: 'monospace', fontSize: '12px' });
         ed.setReadOnly(!canWrite);
         ed.renderer.updateFontSize();
         ed.resize(true);
         _cdtEditor = ed;
      })
      .catch(function(){ body.innerHTML = '<p style="padding:1em;color:red">Datei konnte nicht geladen werden.</p>'; });
}

function cdtEditorSave(){
   if (!_cdtEditor || !_cdtEditorFile) return;
   var btn = document.getElementById('cdt_modal_save');
   var msg = document.getElementById('cdt_modal_saved');
   btn.disabled = true;
   fetch('/node/files/write', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ content: _cdtEditor.getSession().getValue() }, _cdtEditorFile))
   }).then(function(r){ return r.json(); })
     .then(function(d){
        btn.disabled = false;
        if (d.ok) { msg.style.display = ''; setTimeout(function(){ msg.style.display = 'none'; }, 2000); }
        else alert('Fehler: ' + (d.error || 'unbekannt'));
     })
     .catch(function(){ btn.disabled = false; alert('Netzwerkfehler'); });
}

function cdtViewMd(el){
   var li = el.closest('li');
   var box = li.closest('.clouddoctree');
   var file = li.dataset.name;
   var subdir = li.dataset.subdir;
   var params = '?lang=' + encodeURIComponent(box.dataset.lang) +
                '&docdir=' + encodeURIComponent(box.dataset.docdir) +
                '&subdir=' + encodeURIComponent(subdir) +
                '&file=' + encodeURIComponent(file);
   cdtModalEnsure();
   document.getElementById('cdt_modal_title').textContent = file;
   document.getElementById('cdt_modal_save').style.display = 'none';
   document.getElementById('cdt_modal_saved').style.display = 'none';
   var body = document.getElementById('cdt_modal_body');
   body.innerHTML = '<div style="padding:1em">Lade…</div>';
   _cdtModal.className = 'cdt_modal_md';
   _cdtModal.style.display = 'flex';

   fetch('/node/files/read' + params)
      .then(function(r){ return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function(data){
         var html = null;
         // a rendering error (e.g. an old browser) falls back to the plain text
         try { if (typeof marked !== 'undefined') html = marked.parse(data.content); }
         catch (e) { console.error('marked:', e); }
         body.innerHTML = html !== null
            ? '<div class="cdt_md_body" style="padding:1em;overflow:auto;height:70vh">' + html + '</div>'
            : '<pre style="padding:1em;overflow:auto;height:70vh;white-space:pre-wrap">' +
              data.content.replace(/&/g,'&amp;').replace(/</g,'&lt;') + '</pre>';
      }, function(){ body.innerHTML = '<p style="padding:1em;color:red">Datei konnte nicht geladen werden.</p>'; });
}

function cdtMenuViewMd(li){ cdtViewMd(li); }
function cdtMenuEdit(li){ cdtOpenText(li.querySelector('a'), 1); }
function cdtOpenWopi(li, arg){
   var box = li.closest('.clouddoctree'), a = JSON.parse(arg);
   fetch('/node/wopi/open?lang=' + encodeURIComponent(box.dataset.lang)
      + '&docdir=' + encodeURIComponent(box.dataset.docdir)
      + '&subdir=' + encodeURIComponent(a.subdir)
      + '&file='   + encodeURIComponent(a.file))
   .then(function(r){ return r.json(); })
   .then(function(d){ if (d.Result === 'OK') window.open(d.Records.url, '_blank'); else alert(d.Message || 'Fehler'); })
   .catch(function(e){ alert('Netzwerkfehler: ' + e); });
}

document.addEventListener('keydown', function(e){
   if (e.key === 'Escape')      { cdtModalClose(); }
   if (e.key === 'ArrowLeft')   { cdtImageNav(-1); }
   if (e.key === 'ArrowRight')  { cdtImageNav(1); }
});
</script>
<style>
#cdt_modal { display:none; position:fixed; inset:0; z-index:9000; align-items:center; justify-content:center; }
#cdt_modal_backdrop { position:absolute; inset:0; background:rgba(0,0,0,.5); }
#cdt_modal_box { position:relative; background:#fff; border-radius:4px; box-shadow:0 4px 24px rgba(0,0,0,.35); display:flex; flex-direction:column; width:90vw; max-width:1100px; max-height:90vh; overflow:hidden; }
#cdt_modal_toolbar { display:flex; align-items:center; gap:.5em; padding:.5em .75em; background:#f5f5f5; border-bottom:1px solid #ddd; font-weight:bold; flex-shrink:0; }
#cdt_modal_toolbar button { padding:.25em .6em; cursor:pointer; }
#cdt_modal_body { flex:1; overflow:auto; min-height:0; }
/* same font settings as the page editor (editor.css #editor): ace measures character size from them */
#cdt_ace_editor { font-family:monospace; font-size:12px; margin:0; padding:0; position:relative; }
#cdt_ace_editor div { margin-top:0; margin-bottom:0; }
.cdt_menubtn { background:none; border:none; cursor:pointer; padding:0 .3em; font-size:1.1em; color:#666; line-height:1; }
.cdt_menubtn:hover { color:#000; }
.cdt_menu { position:absolute; z-index:9100; background:#fff; border:1px solid #ccc; border-radius:4px; box-shadow:0 2px 8px rgba(0,0,0,.18); min-width:140px; display:none; }
.cdt_menu a { display:block; padding:.4em .85em; color:#222; text-decoration:none; white-space:nowrap; }
.cdt_menu a:hover { background:#f0f0f0; }
#cdt_move { position:fixed; inset:0; z-index:9200; background:rgba(0,0,0,.5); display:flex; align-items:center; justify-content:center; }
.cdt_move_box { background:#fff; border-radius:4px; padding:1em 1.25em; width:min(480px,90vw); box-shadow:0 4px 24px rgba(0,0,0,.35); }
.cdt_md_body h1,.cdt_md_body h2,.cdt_md_body h3 { margin-top:.75em; }
.cdt_md_body pre { background:#f4f4f4; padding:.5em; border-radius:3px; overflow-x:auto; }
.cdt_md_body code { background:#f4f4f4; padding:.1em .3em; border-radius:2px; font-size:.9em; }
</style>\n`;

export default async function CloudDocTree(ctx, argsStr) {
   if ((ctx.docfile ?? '').replace(/\.[^.]*$/, '') === '_book') return '';

   const opts     = parseArgs(argsStr, ctx.params);
   // ctx.cloudView: folder view of a folder share (/node/share/folder) or of the
   // MultiShow image folder — that folder as root, own navigation URL (may carry a
   // query) and root label, no sharing, no Collabora
   const shareView = ctx.cloudView ?? null;
   const subdir   = shareView?.subdir || opts.subdir  || 'cloud';
   const { lang, docdir } = ctx;
   // A -viewer page that does not exist (e.g. page renamed to _wiki.html) would 404 after every navigation/upload
   let viewer = opts.viewer || ctx.docfile;
   if (viewer !== ctx.docfile) {
      try { await stat(path.join(config.workbase, lang, docdir, viewer)); } catch { viewer = ctx.docfile; }
   }
   const guipage  = opts.guipage || 'wikipage';
   const readonly = (opts.readonly ?? '0') !== '0';
   const canWrite = !readonly && ((ctx.permissions ?? 0) & WRITE_BIT) !== 0;

   // URL parameters override caller options (as in the Tcl version)
   const subPath = String(ctx.params?.path ?? opts.path ?? '')
      .split('/').filter(s => s && s !== '.');
   if (subPath.includes('..')) return '';

   const dir = path.join(config.workbase, lang, docdir, subdir, ...subPath);

   const folders = [], files = [];
   try {
      for (const name of await readdir(dir)) {
         if (name.startsWith('.')) continue;
         try {
            const s = await stat(path.join(dir, name));   // follows symlinks
            if (s.isDirectory())  folders.push({ name, nonempty: await hasEntries(path.join(dir, name)) });
            else if (s.isFile())  files.push(name);
         } catch { /* broken link */ }
      }
   } catch { /* directory missing or unreadable */ }
   folders.sort((a, b) => collator.compare(a.name, b.name));
   files.sort(collator.compare);

   const baseurl = `/coop/works/${lang}/${guipage}/${docdir}`;
   const viewurl = shareView ? shareView.url : `${baseurl}/${encodeURIComponent(viewer)}`;
   const canShare = !shareView && ((ctx.permissions ?? 0) & SHARE_BIT) !== 0;
   const pathurl = p => `${viewurl}${viewurl.includes('?') ? '&' : '?'}path=${encodeURIComponent(p)}`;
   const hereurl = subPath.length ? pathurl(subPath.join('/')) : viewurl;

   // Texte für Menüeinträge
   const txtDl     = t('clouddoctree_download',       lang, 'Herunterladen');
   const txtRename = t('clouddoctree_rename',          lang, 'Umbenennen');
   const txtDel    = t('clouddoctree_delete',          lang, 'Löschen');
   const txtMove   = t('clouddoctree_move',            lang, 'Verschieben …');
   const moveArg   = JSON.stringify({
      title:  t('clouddoctree_move_title',  lang, 'verschieben nach:'),
      ok:     t('clouddoctree_move_ok',     lang, 'Verschieben'),
      cancel: t('clouddoctree_move_cancel', lang, 'Abbrechen'),
      root:   t('clouddoctree_root',        lang, 'Cloud'),
      none:   t('clouddoctree_move_none',   lang, 'Es gibt keinen anderen Zielordner.'),
      error:  t('clouddoctree_move_error',  lang, 'Ordnerliste konnte nicht geladen werden.'),
   });
   const txtCopyAs       = t('clouddoctree_copyAs',             lang, 'Speichern als …');
   const txtCopyAsPrompt = t('clouddoctree_copyAs_prompt',      lang, 'Kopie speichern als:');
   const txtRenamePrompt = t('clouddoctree_rename_prompt',      lang, 'Neuer Name:');
   const txtDelMsg       = t('clouddoctree_delete_confirm',     lang, 'wirklich löschen?');
   const txtDelFull      = t('clouddoctree_delete_confirm_full',lang, 'Der Ordner ist nicht leer. Ordner mit gesamtem Inhalt endgültig löschen?');

   // Menü-Button für ein Element erzeugen
   function menuBtn(items) {
      return ` <button class="cdt_menubtn" onclick="cdtMenuOpen(this);return false;" data-items="${esc(JSON.stringify(items))}">&#x22EE;</button>`;
   }
   const shareArg = JSON.stringify({
      docPath: `works/${lang}/${docdir}`,
      title:    t('clouddoctree_share_title',    lang, 'Ordner teilen'),
      days:     t('pf_sh_days',                  lang, 'Gültig (Tage, leer = unbegrenzt):'),
      writable: t('clouddoctree_share_writable', lang, 'Darf ändern (hochladen, umbenennen, löschen)'),
      password: t('pf_sh_password',              lang, 'Passwort (optional):'),
      create:   t('pf_sh_create',                lang, 'Link erzeugen'),
      copy:     t('pf_sh_copy',                  lang, 'Kopieren'),
      close:    t('pf_dlg_but_cancel',           lang, 'Schließen'),
      empty:    t('clouddoctree_share_empty',    lang, 'Keine aktiven Freigabelinks für diesen Ordner.'),
      revoke:   t('pf_sh_revoke',                lang, 'Widerrufen'),
      confirm:  t('pf_sh_confirm_revoke',        lang, 'Freigabelink widerrufen?'),
      ro:       t('pf_sh_access_ro',             lang, 'Nur lesen'),
      rw:       t('pf_sh_access_rw',             lang, 'Lesen+Schreiben'),
      label:    t('pf_sh_label',                 lang, 'Bezeichnung (Zweck / Empfänger):'),
      nolabel:  t('pf_sh_nolabel',               lang, 'ohne Bezeichnung'),
      show:     t('pf_sh_show',                  lang, 'Link'),
      link:     t('pf_sh_link',                  lang, 'Link:'),
      pwlabel:  t('pf_sh_pwlabel',               lang, 'Passwort:'),
      nourl:    t('pf_sh_nourl',                 lang, 'Der Link wurde vor dem Speichern der Links erzeugt und kann nicht mehr angezeigt werden.'),
   });
   // ZIP download of a folder (relative to the doc), see /node/files/zip
   const txtZip = t('clouddoctree_download_zip', lang, 'Als ZIP herunterladen');
   const zipUrl = sub => `/node/files/zip?lang=${encodeURIComponent(lang)}&docdir=${encodeURIComponent(docdir)}&subdir=${encodeURIComponent(sub)}`;
   function folderMenuItems(name, nonempty) {
      const items = [{ label: txtZip, dl: zipUrl([subdir, ...subPath, name].join('/')) }];
      if (canShare) items.push({ label: t('clouddoctree_share', lang, 'Teilen …'), fn: 'cdtMenuShare', arg: shareArg });
      if (canWrite) {
         items.push({ label: txtRename, fn: 'cdtMenuRename', arg: txtRenamePrompt });
         items.push({ label: txtMove,   fn: 'cdtMenuMove',   arg: moveArg });
         if (!nonempty) items.push({ label: txtDel, fn: 'cdtMenuDelete', arg: JSON.stringify({ msg: txtDelMsg, full: txtDelFull }) });
      }
      return items;
   }
   const txtPreview  = t('clouddoctree_preview',    lang, 'Vorschau');
   const txtEdit     = t('clouddoctree_edit',        lang, 'Bearbeiten');
   const txtWopi     = t('clouddoctree_open_wopi',   lang, 'In Collabora öffnen');
   function fileMenuItems(fileUrl, name, md, html) {
      const wopi = isWopi(name);
      const items = [];
      items.push({ label: txtDl, dl: fileUrl });
      if (wopi && !shareView) items.push({ label: txtWopi, fn: 'cdtOpenWopi', arg: JSON.stringify({ subdir: currentSubdir, file: name }) });
      if (md) items.push({ label: txtPreview, fn: 'cdtMenuViewMd' });
      if (canWrite) {
         if (html) items.push({ label: txtEdit,    fn: 'cdtMenuEdit' });
         items.push({ label: txtCopyAs,  fn: 'cdtMenuCopyAs',  arg: txtCopyAsPrompt });
         items.push({ label: txtRename,  fn: 'cdtMenuRename',  arg: txtRenamePrompt });
         items.push({ label: txtMove,    fn: 'cdtMenuMove',    arg: moveArg });
         items.push({ label: txtDel,     fn: 'cdtMenuDelete',  arg: JSON.stringify({ msg: txtDelMsg, full: txtDelFull }) });
      }
      return items;
   }

   let out = (canWrite ? uploadProgressScript(lang) : '') + SCRIPT;
   out += `<script src="/public/js/ace-editor/ace.js" charset="utf-8"></script>\n`;
   // marked v15.0.12, local copy; the polyfill adds .at() for Chrome < 92 (e.g. Falkon)
   out += `<script src="/public/js/marked/at-polyfill.js"></script>\n`;
   out += `<script src="/public/js/marked/marked.min.js"></script>\n`;
   out += `<div class="clouddoctree" data-lang="${esc(lang)}" data-docdir="${esc(docdir)}"`
        + ` data-root="${esc(subdir)}" data-subdir="${esc([subdir, ...subPath].join('/'))}" data-back="${esc(hereurl)}">\n`;

   out += `<ul><li class="folder"><a href="${esc(viewurl)}">${esc(shareView?.rootLabel ?? t('clouddoctree_root', lang, 'Cloud'))}</a>\n`;
   const crumbs = [];
   for (const seg of subPath) {
      crumbs.push(seg);
      out += `<ul><li class="folder"><a href="${esc(pathurl(crumbs.join('/')))}">${esc(seg)}</a>\n`;
   }

   out += '<ul>\n';
   for (const { name, nonempty } of folders) {
      const btn = menuBtn(folderMenuItems(name, nonempty));
      out += `<li class="folder" data-name="${esc(name)}"${nonempty ? ' data-nonempty="1"' : ''}>`
           + `<a href="${esc(pathurl([...subPath, name].join('/')))}">${esc(name)}</a>${btn}</li>\n`;
   }

   const currentSubdir = [subdir, ...subPath].join('/');
   for (const name of files) {
      const p       = [subdir, ...subPath, name].join('/');
      const fileUrl = `${baseurl}/${encPath(p)}`;
      const md      = isMd(name);
      let   link, liExtra = '';
      if (isImage(name)) {
         liExtra = ` data-imgsrc="${esc(fileUrl)}"`;
         link = `<a href="#" onclick="cdtViewImage(this);return false;">${esc(name)}</a>`;
      } else if (isPdf(name)) {
         link = `<a href="${esc(fileUrl)}" target="_blank">${esc(name)}</a>`;
      } else if (isHtml(name)) {
         // HTML documents open as documents in the browser; editing only via the context menu
         liExtra = ` data-acemode="${esc(aceMode(name))}"`;
         link = `<a href="${esc(fileUrl)}" target="_blank">${esc(name)}</a>`;
      } else if (md || isEditable(name)) {
         const mode = aceMode(name);
         liExtra = ` data-acemode="${esc(mode)}"`;
         link = `<a href="#" onclick="cdtOpenText(this,${canWrite ? 1 : 0});return false;">${esc(name)}</a>`;
      } else {
         link = `<a href="${esc(fileUrl)}">${esc(name)}</a>`;
      }
      const btn = menuBtn(fileMenuItems(fileUrl, name, md, isHtml(name)));
      out += `<li class="file" data-name="${esc(name)}" data-subdir="${esc(currentSubdir)}"${liExtra}>${link}${btn}</li>\n`;
   }
   if (canWrite) {
      const hiddenFields = `<input type="hidden" name="lang" value="${esc(lang)}">`
           + `<input type="hidden" name="docdir" value="${esc(docdir)}">`
           + `<input type="hidden" name="subdir" value="${esc([subdir, ...subPath].join('/'))}">`
           + `<input type="hidden" name="back" value="${esc(hereurl)}">`;
      out += `<li class="clouddoctree_newfolder"><form method="post" action="/node/files/mkdir">`
           + hiddenFields
           + `<input type="text" name="name" required placeholder="${esc(t('clouddoctree_newfolder', lang, 'Neuer Ordner'))}"> `
           + `<button type="submit">${esc(t('clouddoctree_create', lang, 'Anlegen'))}</button>`
           + `</form></li>\n`;
      out += `<li class="clouddoctree_newfile"><form method="post" action="/node/files/touch">`
           + hiddenFields
           + `<input type="text" name="name" required placeholder="${esc(t('clouddoctree_newfile', lang, 'Neue Datei'))}"> `
           + `<button type="submit">${esc(t('clouddoctree_create', lang, 'Anlegen'))}</button>`
           + `</form></li>\n`;
      out += `<li class="clouddoctree_upload">`
           + `<label><button type="button" onclick="this.nextElementSibling.click()">${esc(t('clouddoctree_upload_files', lang, 'Dateien hochladen'))}</button>`
           + `<input type="file" multiple style="display:none" onchange="cdtUpload(this)"></label> `
           + `<label><button type="button" onclick="this.nextElementSibling.click()">${esc(t('clouddoctree_upload_folder', lang, 'Ordner hochladen'))}</button>`
           + `<input type="file" webkitdirectory style="display:none" onchange="cdtUpload(this)"></label> `
           + uploadProgressHtml()
           + `</li>\n`;
   }
   out += '</ul>\n';

   out += '</li></ul>\n'.repeat(subPath.length);
   out += '</li></ul>\n</div>\n';
   return out;
}
