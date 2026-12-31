/**
 * @desc  Renders the photostock directory tree with album/board management (create, rename, move, delete).
 * @args  [-layout tree|levels  Display mode (URL param layout overrides).]  [-album <string>  Start folder for levels.]  [-readonly 1  Suppress write actions.]
 * @example  #[PhotostockDirtree -layout levels]#
 */
import { readdir, mkdir, writeFile }  from 'fs/promises';
import { existsSync }                 from 'fs';
import path                           from 'path';
import { parseArgs }                  from '../lib/parseArgs.js';
import { config }                     from '../lib/config.js';
import { t }                          from '../lib/texts.js';
import { sessionMemorySet }           from '../lib/session.js';
import { sanitizeName, safeRel, parentRel, folderStats, moveTargets,
         moveFolder, deleteFolder, MOVE_ERRORS } from '../lib/photostock.js';
import { ensureLocalDoc } from '../lib/localDoc.js';

const esc    = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const urlEnc = s => String(s ?? '').replace(/ /g,'%20').replace(/\+/g,'%2B').replace(/&/g,'%26').replace(/\//g,'%2F');
const urlEncPath = s => String(s ?? '').replace(/ /g,'%20').replace(/\+/g,'%2B').replace(/&/g,'%26');

// A board is a folder with subfolders, or one created as board (marker file
// BOARD_MARKER) that is still empty; everything else is an album.
const BOARD_MARKER = '.board';

// Recursively scan photo folder; returns [{level, isalbum, folder}]
async function scanPhotoFolder(base, cur, level) {
   const src = cur ? path.join(base, cur) : base;
   let entries;
   try {
      entries = await readdir(src, { withFileTypes: true });
   } catch {
      throw new Error(src + ' does not exist');
   }
   const dirs = entries.filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name).sort();
   const result = [];
   for (const d of dirs) {
      const offs = cur ? `${cur}/${d}` : d;
      let subDirs = [];
      try {
         const sub = await readdir(path.join(base, offs), { withFileTypes: true });
         subDirs = sub.filter(e => e.isDirectory());
      } catch {}
      const isalbum = subDirs.length === 0 && !existsSync(path.join(base, offs, BOARD_MARKER));
      result.push({ level, isalbum, folder: offs });
      if (!isalbum) {
         const sub = await scanPhotoFolder(base, offs, level + 1);
         result.push(...sub);
      }
   }
   return result;
}

export default async function PhotostockDirtree(ctx, argsStr) {
   const p    = ctx.params ?? {};
   const post = ctx.body ?? {};          // state-changing actions only via POST
   const opts = parseArgs(argsStr ?? '', p);

   // Options (args first, then URL params override)
   const layout = p.layout    ?? opts.layout  ?? 'tree';
   const album  = p.album     ?? opts.album   ?? '';
   const readonly = (opts.readonly ?? '0') !== '0';

   const usePT   = p.pagetemplate ?? 'pt_photostock';

   const { lang, docdir } = ctx;
   const T = (s, f) => t(s, lang, f);

   // Permission: upload=4, publisher=8, owner=16
   const mayCreate = !readonly && ((ctx.permissions ?? 0) & 28) !== 0;

   // Paths
   const photofilebase   = path.join(config.workbase, lang, docdir, 'photos', 'images');
   const previewfilebase = path.join(config.workbase, lang, docdir, 'photos', 'previews');

   const pageUrl   = ctx.url?.split('?')[0] ?? '';
   const dirUrl    = pageUrl.replace(/\/[^/]+$/, '');   // dirname of page URL
   const photobase = `${dirUrl}/photos/images`;
   const showbase  = `${dirUrl}/photoalbum.html`;
   const selfUrl   = ctx.url ?? pageUrl;                 // GET URL of this view; target of all POST forms

   // Current filesystem path
   const cleanalbum  = album.replace(/^\.\//, '');
   if (cleanalbum.split(/[\\/]/).includes('..')) return '';
   const currentpath = cleanalbum ? path.join(photofilebase, cleanalbum) : photofilebase;
   const albumParam  = urlEnc(album);

   // ── Mutations (POST) ─────────────────────────────────────────────────────────
   let confirmHtml = '';
   const action = mayCreate ? String(post.pstAction ?? '') : '';
   if (action) {
      await ensureLocalDoc(lang, docdir);
      const say    = async msg => { if (ctx.session?.sid) await sessionMemorySet(ctx.session.sid, 'Message', msg); };
      const errMsg = key => T(`photostock_err_${key}`, MOVE_ERRORS[key] ?? MOVE_ERRORS.failed);
      const target = safeRel(post.target);
      const tname  = target ? path.basename(target) : '';

      if (action === 'createAlbum' || action === 'createBoard') {
         const name = sanitizeName(post.albumname);
         if (name) {
            try {
               const dir = path.join(currentpath, name);
               await mkdir(dir, { recursive: true });
               if (action === 'createBoard') await writeFile(path.join(dir, BOARD_MARKER), '');
            } catch {}
         }
         ctx.redirect = selfUrl;

      } else if (action === 'rename' && target) {
         const name = sanitizeName(post.newname);
         const to   = name ? [parentRel(target), name].filter(Boolean).join('/') : '';
         const err  = await moveFolder(photofilebase, previewfilebase, target, to);
         await say(err ? errMsg(err)
                       : `„${esc(tname)}“ ${T('photostock_msg_renamed_to', 'umbenannt in')} „${esc(name)}“.`);
         ctx.redirect = selfUrl;

      } else if (action === 'move' && target) {
         const dest = safeRel(post.dest);
         const err  = dest === null ? 'no_target'
                    : await moveFolder(photofilebase, previewfilebase, target, [dest, tname].filter(Boolean).join('/'));
         await say(err ? errMsg(err)
                       : `„${esc(tname)}“ ${T('photostock_msg_moved_to', 'verschoben nach')} „${esc(dest || T('photostock_label_top', 'Start'))}“.`);
         ctx.redirect = selfUrl;

      } else if (action === 'deleteAsk' && target && existsSync(path.join(photofilebase, target))) {
         const { photos, folders } = await folderStats(path.join(photofilebase, target));
         let what = `„<strong>${esc(tname)}</strong>“ ${T('photostock_msg_del_with', 'mit')} ${photos} ${photos === 1 ? T('photostock_label_photo', 'Foto') : T('photostock_label_photos', 'Fotos')}`;
         if (folders) what += ` ${T('photostock_msg_del_in', 'in')} ${folders} ${folders === 1 ? T('photostock_label_subfolder', 'Unterordner') : T('photostock_label_subfolders', 'Unterordnern')}`;
         confirmHtml = `<div class="pst-confirm" style="border:2px solid #c00;border-radius:6px;padding:.8em 1em;margin:.5em 0 1em 6em;max-width:40em;background:#fff5f5;">\n`
            + `  <p style="margin:0 0 .4em;">${what} ${T('photostock_msg_del_question', 'endgültig löschen?')}</p>\n`
            + `  <p style="margin:0 0 .8em;font-size:.9em;color:#555;">${T('photostock_msg_del_hint', 'Die Vorschaubilder werden mit gelöscht. Das lässt sich nicht rückgängig machen.')}</p>\n`
            + `  <form method="post" action="${esc(selfUrl)}" style="display:inline;">`
            + `<input type="hidden" name="pstAction" value="delete"><input type="hidden" name="target" value="${esc(target)}"><input type="hidden" name="confirm" value="1">`
            + `<button type="submit" style="background:#c00;color:#fff;border:0;border-radius:4px;padding:.4em .9em;cursor:pointer;">${T('photostock_but_delete_final', 'Endgültig löschen')}</button></form>\n`
            + `  <a href="${esc(selfUrl)}" style="margin-left:1em;">${T('but_cancel', 'Abbrechen')}</a>\n`
            + `</div>\n`;

      } else if (action === 'delete' && target && post.confirm === '1') {
         const err = await deleteFolder(photofilebase, previewfilebase, target);
         await say(err ? errMsg(err) : `„${esc(tname)}“ ${T('photostock_msg_deleted', 'gelöscht.')}`);
         ctx.redirect = selfUrl;
      }
   }
   if (ctx.redirect) return '';

   // Ensure base folder exists for mayCreate users
   if (mayCreate && !existsSync(photofilebase)) {
      try { await mkdir(photofilebase, { recursive: true }); } catch {}
   }

   // ── Scan ─────────────────────────────────────────────────────────────────────
   const scanPath = (layout === 'levels' && album) ? album : '';
   let tree = [];
   try {
      tree = await scanPhotoFolder(photofilebase, scanPath, 1);
   } catch (e) {
      return `<div class="warn">Der Ordner "${esc(photofilebase + (scanPath ? '/' + scanPath : ''))}" existiert nicht</div>`;
   }

   // Menu button next to an album/board name (touch-friendly, no right-click), like CloudDocTree
   const actions = rel => !mayCreate ? '' :
        `<span class="pst-actions" data-rel="${esc(rel)}">`
      + `<button type="button" class="pst-menubtn" title="${esc(T('photostock_but_actions', 'Aktionen'))}" onclick="pstMenuOpen(this);return false;">&#x22EE;</button>`
      + `</span>`;

   // ── Render ───────────────────────────────────────────────────────────────────
   let ret = confirmHtml;

   if (layout === 'tree') {
      for (const { level, isalbum, folder } of tree) {
         const indent    = level * 4;
         const storageurl = urlEncPath(`${photobase}/${folder}`);
         const showurl   = `${showbase}?layout=${layout}&pagetemplate=pt_photostock_index&album=${urlEnc(folder)}`;
         if (isalbum) {
            const iconSrc = existsSync(path.join(photofilebase, folder, 'album_icon.png'))
               ? `${storageurl}/album_icon.png`
               : './files/album_icon.png';
            ret += `<div style="display:flex;align-items:center;gap:0.5em;padding-left:${indent}em;"><a href="${showurl}"><img alt="album_icon" src="${iconSrc}" style="border-radius:8px;padding:5px;display:block;"></a><span>${esc(path.basename(folder))}</span>${actions(folder)}</div>\n`;
         } else {
            ret += `<div style="display:flex;align-items:center;gap:0.5em;padding-left:${indent}em;"><img alt="board_icon" src="./files/board_icon.jpg" style="border-radius:8px;padding:5px;display:block;"><span>${esc(path.basename(folder))}</span>${actions(folder)}</div>\n`;
         }
      }

   } else if (layout === 'levels') {
      // Breadcrumb navigation
      const plStyle = 'border:1px solid green;border-radius:4px;padding:3px 8px;margin-right:8px;white-space:nowrap;';
      if (cleanalbum && cleanalbum !== '.') {
         ret += `<div style="display:flex;align-items:center;flex-wrap:wrap;gap:0;padding-left:0;">`;
         ret += `<a href="./photos.html?layout=levels&album=${albumParam}&pagetemplate=${usePT}">`;
         ret += `<img alt="board_icon" src="./files/board_icon.jpg" style="border-radius:8px;padding:5px;display:block;"></a>`;
         ret += `<a class="pathlink" style="${plStyle}" href="${pageUrl}?pagetemplate=${usePT}&layout=${layout}&album=">Start</a>`;
         const parts = [];
         for (const part of cleanalbum.split('/')) {
            parts.push(part);
            ret += `<a class="pathlink" style="${plStyle}" href="${pageUrl}?layout=${layout}&pagetemplate=${usePT}&album=${urlEnc(parts.join('/'))}">${esc(part)}</a>`;
         }
         ret += `</div>\n`;
      } else {
         ret += `<div style="display:flex;align-items:center;padding-left:0;"><a href="./photos.html?layout=${layout}&album=&pagetemplate=${usePT}"><img alt="board_icon" src="./files/board_icon.jpg" style="border-radius:8px;padding:5px;"></a></div>\n`;
      }

      // Boards first (level 1, isalbum=false), then albums; both sorted
      for (const boards of [true, false]) {
         for (const { level, isalbum, folder } of [...tree].sort((a, b) => a.folder.localeCompare(b.folder))) {
            if (level !== 1 || isalbum === boards) continue;
            const fn_esc = esc(path.basename(folder));
            if (boards) {
               ret += `<div class="levels_board" style="display:flex;align-items:center;gap:0.5em;padding-left:6em;">`;
               ret += `<a href="./photos.html?layout=${layout}&album=${urlEncPath(folder)}&pagetemplate=${usePT}">`;
               ret += `<img alt="board_icon" src="./files/board_icon.jpg" style="border-radius:8px;padding:5px;display:block;"></a>`;
            } else {
               const storageurl = urlEncPath(`${photobase}/${folder}`);
               const showurl    = `${showbase}?layout=${layout}&pagetemplate=pt_photostock_index&album=${urlEnc(folder)}`;
               const iconimg    = existsSync(path.join(photofilebase, folder, 'album_icon.png'))
                  ? `${storageurl}/album_icon.png`
                  : './files/album_icon.png';
               ret += `<div class="levels_album" style="display:flex;align-items:center;gap:0.5em;padding-left:6em;">`;
               ret += `<a href="${showurl}"><img alt="album_icon" src="${iconimg}" style="border-radius:8px;padding:5px;display:block;"></a>`;
            }
            ret += `<div class="levels_name" style="margin-top:0;">${fn_esc}</div>${actions(folder)}</div>\n`;
         }
      }

      // "Create album/board" form — only when folder has no direct photos
      if (mayCreate) {
         let dirPhotos = [];
         if (existsSync(currentpath)) {
            try {
               const entries = await readdir(currentpath, { withFileTypes: true });
               const photoExts = new Set(['.jpg','.jpeg','.png','.gif','.tiff','.bmp','.mp4','.mov','.webm']);
               dirPhotos = entries.filter(e => e.isFile() && photoExts.has(path.extname(e.name).toLowerCase()));
            } catch {}
         }
         if (dirPhotos.length === 0) {
            ret += `<details style="padding-left:6em;margin-top:0.5em;">\n`;
            ret += `  <summary style="cursor:pointer;color:#555;font-size:0.9em;">Album / Board anlegen …</summary>\n`;
            for (const [act, icon, placeholder] of [
               ['createAlbum', 'album_icon.png', 'Neues Album …'],
               ['createBoard', 'board_icon.jpg', 'Neues Board …'],
            ]) {
               ret += `<div class="levels_album photo-create-album">\n`;
               ret += `  <div class="levels_icon"><img alt="${act}" src="./files/${icon}" style="border-radius:8px;padding:5px;opacity:0.45;"></div>\n`;
               ret += `  <div class="levels_text">\n`;
               ret += `    <form method="post" action="${esc(selfUrl)}" style="display:flex;align-items:center;gap:0.5em;">\n`;
               ret += `      <input type="hidden" name="pstAction" value="${act}">\n`;
               ret += `      <input type="text" name="albumname" placeholder="${esc(placeholder)}" required style="flex:1;">\n`;
               ret += `      <button type="submit" class="btn btn-primary">Anlegen</button>\n`;
               ret += `    </form>\n  </div>\n</div>\n`;
            }
            ret += `</details>\n`;
         }
      }

   } else {
      return `<div class="error">Unbekanntes Layout: ${esc(layout)}</div>`;
   }

   if (mayCreate) ret += await managementDialog(photofilebase, selfUrl, T);
   return ret;
}

// Dialog for rename/move plus the hidden delete-request form (once per page)
async function managementDialog(photofilebase, selfUrl, T) {
   const targets = await moveTargets(photofilebase);
   const options = targets.map(r =>
      `<option value="${esc(r)}">${r ? esc(r.split('/').join(' / ')) : esc(T('photostock_label_top_level', 'Start (oberste Ebene)'))}</option>`).join('');
   const js = JSON.stringify({ rename: T('photostock_but_rename', 'Umbenennen'), move: T('photostock_but_move', 'Verschieben'),
                               del: T('photostock_but_delete', 'Löschen') });

   return `<style>
.pst-actions { margin-left:1em; white-space:nowrap; }
.pst-menubtn { background:none; border:none; cursor:pointer; padding:0 .3em; font-size:1.1em; color:#666; line-height:1; }
.pst-menubtn:hover { color:#000; }
.pst-menu { position:absolute; z-index:9100; background:#fff; border:1px solid #ccc; border-radius:4px; box-shadow:0 2px 8px rgba(0,0,0,.18); min-width:140px; }
.pst-menu a { display:block; padding:.4em .85em; color:#222; text-decoration:none; white-space:nowrap; }
.pst-menu a:hover { background:#f0f0f0; }
</style>
<dialog id="pst-dlg" style="border:1px solid #bbb;border-radius:6px;padding:1em;min-width:22em;max-width:90vw;">
  <form method="post" action="${esc(selfUrl)}">
    <input type="hidden" name="pstAction" id="pst-dlg-action">
    <input type="hidden" name="target" id="pst-dlg-target">
    <div id="pst-dlg-title" style="font-weight:bold;margin-bottom:.6em;"></div>
    <div data-mode="rename"><label>${esc(T('photostock_label_new_name', 'Neuer Name:'))}<br><input type="text" name="newname" id="pst-dlg-name" style="width:100%;box-sizing:border-box;"></label></div>
    <div data-mode="move"><label>${esc(T('photostock_label_move_to', 'Verschieben nach:'))}<br><select name="dest" id="pst-dlg-dest" style="width:100%;">${options}</select></label></div>
    <p style="margin:.8em 0 0;"><button type="submit">OK</button> <button type="button" onclick="this.closest('dialog').close()">${esc(T('but_cancel', 'Abbrechen'))}</button></p>
  </form>
</dialog>
<form id="pst-ask" method="post" action="${esc(selfUrl)}" style="display:none;"><input type="hidden" name="pstAction" value="deleteAsk"><input type="hidden" name="target" id="pst-ask-target"></form>
<script>
var pstT=${js.replace(/</g, '\\u003c')};
var _pstMenu=null;
function pstMenuClose(){ if(_pstMenu){ _pstMenu.remove(); _pstMenu=null; } }
function pstMenuOpen(btn){
   pstMenuClose();
   var rel=btn.parentNode.dataset.rel, menu=document.createElement('div');
   menu.className='pst-menu';
   [['rename',function(){pstDlg(rel,'rename');}],['move',function(){pstDlg(rel,'move');}],['del',function(){pstAsk(rel);}]]
   .forEach(function(it){
      var a=document.createElement('a'); a.href='#'; a.textContent=pstT[it[0]];
      a.onclick=function(e){ e.preventDefault(); pstMenuClose(); it[1](); };
      menu.appendChild(a);
   });
   document.body.appendChild(menu); _pstMenu=menu;
   var r=btn.getBoundingClientRect(), left=r.left+window.scrollX;
   if(left+160>window.innerWidth) left=r.right+window.scrollX-160;
   menu.style.left=left+'px'; menu.style.top=(r.bottom+window.scrollY+2)+'px';
}
document.addEventListener('click',function(e){ if(_pstMenu&&!_pstMenu.contains(e.target)&&!e.target.classList.contains('pst-menubtn')) pstMenuClose(); });
function pstDlg(rel,mode){
   var name=rel.split('/').pop(), d=document.getElementById('pst-dlg');
   var parent=rel.indexOf('/')<0?'':rel.slice(0,rel.lastIndexOf('/'));
   document.getElementById('pst-dlg-action').value=mode;
   document.getElementById('pst-dlg-target').value=rel;
   document.getElementById('pst-dlg-title').textContent=pstT[mode]+': '+name;
   d.querySelectorAll('[data-mode]').forEach(function(x){
      var on=x.dataset.mode===mode; x.hidden=!on;
      x.querySelectorAll('input,select').forEach(function(i){i.disabled=!on;});
   });
   if(mode==='rename'){var n=document.getElementById('pst-dlg-name');n.value=name;n.required=true;}
   if(mode==='move'){
      var s=document.getElementById('pst-dlg-dest'), first=null;
      Array.prototype.forEach.call(s.options,function(o){
         var v=o.value, bad=(v===parent)||(v===rel)||(v.indexOf(rel+'/')===0);
         o.disabled=bad; if(!bad&&first===null)first=o;
      });
      if(first)s.value=first.value;
   }
   d.showModal();
}
function pstAsk(rel){
   document.getElementById('pst-ask-target').value=rel;
   document.getElementById('pst-ask').submit();
}
</script>
`;
}
