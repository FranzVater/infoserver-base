/**
 * @desc  Create/edit form for a teaser block (headings, text, image, publisher, viewer, position, selector).
 * @args  –
 * @example  #[TeasersForm]#
 */
import { readdir }                        from 'node:fs/promises';
import path                               from 'node:path';
import { query, queryOne }               from '../lib/db.js';
import { config }                        from '../lib/config.js';
import { esc, makeRow, makeHelpGetter, groupOptionsPrefix }  from '../lib/formHelper.js';
import { t }                             from '../lib/texts.js';

function escA(s) {
   return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}

const IMG_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg']);

async function loadGroupOptions() {
   const rows = await query(`
      SELECT ugid::text AS id, nickname FROM is_usergroups
      UNION ALL
      SELECT pgid::text AS id, nickname FROM is_peergroups
      ORDER BY nickname`);
   return rows.map(r => [String(r.id), r.nickname]);
}

async function loadTeaserImages(lang) {
   const cfg = await queryOne(`SELECT value FROM is_config WHERE symbol = 'teaser_images'`);
   if (!cfg) return { docdir: '', files: [] };
   const docdir = cfg.value;
   const dir    = path.join(config.workbase, lang, docdir, 'files');
   try {
      const all = await readdir(dir);
      return { docdir, files: all.filter(f => IMG_EXTS.has(path.extname(f).toLowerCase())) };
   } catch {
      return { docdir, files: [] };
   }
}

function renderImagePickerRow(label, datasym, value, docdir, lang, files, uploadBack) {
   const pickerId  = `picker_${datasym}`;
   const inputId   = `inp_${datasym}`;
   const baseUrl   = `/coop/works/${lang}/wikipage/${docdir}/files/`;
   const uploadUrl = `/node/files/upload`;
   const current   = String(value ?? '');

   let thumbs = '';
   for (const f of files) {
      const url = baseUrl + encodeURIComponent(f);
      thumbs += `<span style="display:inline-block;margin:3px;cursor:pointer;border:2px solid transparent;"
  title="${escA(f)}"
  onclick="document.getElementById('${escA(inputId)}').value='${escA(url)}';updatePreview('${escA(datasym)}');this.parentNode.querySelectorAll('span').forEach(s=>s.style.borderColor='transparent');this.style.borderColor='#0078d7';">
  <img src="${escA(url)}" style="height:60px;width:80px;object-fit:cover;display:block;">
  <span style="font-size:0.7em;display:block;max-width:80px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;">${esc(f)}</span>
</span>`;
   }

   const noImgs = files.length === 0 ? `<em style="color:#666;">${t('teaser_no_images', lang)}</em>` : '';

   return `<tr>
  <td class="form_label" style="width:12em;vertical-align:top;"><label>${esc(label)}</label></td>
  <td class="form_in">
    <div style="display:flex;align-items:center;gap:8px;">
      <input type="text" id="${escA(inputId)}" name="${escA(datasym)}" value="${escA(current)}"
             style="flex:1;" oninput="updatePreview('${escA(datasym)}')">
      <img id="prev_${escA(datasym)}" src="${escA(current)}"
           style="height:40px;max-width:60px;object-fit:cover;${current ? '' : 'display:none;'}"
           onerror="this.style.display='none'">
      <button type="button" class="btn btn-sm"
              onclick="document.getElementById('${escA(pickerId)}').style.display=document.getElementById('${escA(pickerId)}').style.display==='none'?'block':'none';">
        &#128247; ${t('teaser_pick', lang)}
      </button>
    </div>
    <div id="${escA(pickerId)}" style="display:none;border:1px solid #ccc;padding:8px;margin-top:4px;background:#f9f9f9;">
      <div style="margin-bottom:6px;">${thumbs}${noImgs}</div>
      <hr style="margin:6px 0;">
      <form method="post" action="${escA(uploadUrl)}" enctype="multipart/form-data"
            style="display:flex;align-items:center;gap:6px;">
        <input type="hidden" name="lang"   value="${escA(lang)}">
        <input type="hidden" name="docdir" value="${escA(docdir)}">
        <input type="hidden" name="subdir" value="files">
        <input type="hidden" name="back"   value="${escA(uploadBack)}">
        <input type="file" name="the_file" accept="image/*" style="flex:1;">
        <button type="submit" class="btn btn-sm">&#8593; ${t('but_upload', lang)}</button>
      </form>
    </div>
  </td>
</tr>
<script>
function updatePreview(sym) {
  var v = document.getElementById('inp_' + sym).value;
  var p = document.getElementById('prev_' + sym);
  if (v) { p.src = v; p.style.display = ''; } else { p.style.display = 'none'; }
}
</script>\n`;
}

export default async function TeasersForm(ctx, argsStr) {
   const urlP   = ctx.params ?? {};
   const action = urlP.action ?? 'new';
   const id     = urlP.id     ?? '';
   const backto = urlP.backto ?? './_wiki.html';
   const lang   = ctx.lang   ?? 'de';
   const help   = makeHelpGetter('teasers', lang);

   // ── delete confirmation ────────────────────────────────────────────────────
   if (action === 'delete' && id) {
      return `<form id="delForm" action="./edit.html" method="post">
<input type="hidden" name="id"     value="${escA(id)}">
<input type="hidden" name="backto" value="${escA(backto)}">
<input type="hidden" name="action" value="deleteConfirmed">
</form>
<script>if(confirm('Teaser ID ${escA(id)} ${t('ui_confirm_delete', lang)}'))document.getElementById('delForm').submit();
else history.back();</script>`;
   }

   // ── delete confirmed ───────────────────────────────────────────────────────
   if (action === 'deleteConfirmed' && id) {
      await query(`DELETE FROM is_teasers WHERE id = $1`, [id]).catch(() => {});
      ctx.redirect = backto;
      return '';
   }

   // ── load existing record ───────────────────────────────────────────────────
   let row    = { id: '', uuid: '', h1: '', h2: '', text: '', picturefile: '',
                  bgpicturefile: '', class: '', language: 'de', active: true,
                  position: '', publisher: '', viewer: '', selector: '' };
   let isEdit = false;

   if ((action === 'edit' || action === 'save') && id) {
      const dbRow = await queryOne(`SELECT * FROM is_teasers WHERE id = $1`, [id]);
      if (dbRow) { row = dbRow; isEdit = true; }
   }

   // ── save ───────────────────────────────────────────────────────────────────
   if (action === 'save') {
      const newLang = String(urlP.language ?? '').trim();
      if (!newLang) {
         return `<div class="error">${t('sidekick_lang_empty', lang)}</div>`;
      }

      const db = {
         h1:            urlP.h1            || null,
         h2:            urlP.h2            || null,
         text:          urlP.text          || null,
         picturefile:   urlP.picturefile   || null,
         bgpicturefile: urlP.bgpicturefile || null,
         class:         urlP.class         || null,
         language:      newLang,
         active:        urlP.active        === 'true',
         position:      urlP.position      ? parseInt(urlP.position)  : null,
         publisher:     urlP.publisher     ? parseInt(urlP.publisher) : null,
         viewer:        urlP.viewer        ? parseInt(urlP.viewer)    : null,
         selector:      urlP.selector      || null,
      };

      try {
         if (isEdit) {
            const cols  = Object.keys(db);
            const exprs = cols.map((k, i) => `${k} = $${i + 2}`).join(', ');
            await query(
               `UPDATE is_teasers SET ${exprs} WHERE id = $1`,
               [id, ...cols.map(k => db[k])]);
         } else {
            const cols = Object.keys(db);
            const nums = cols.map((_, i) => `$${i + 1}`);
            await query(
               `INSERT INTO is_teasers (uuid,${cols.join(',')}) VALUES (gen_random_uuid()::text,${nums.join(',')})`,
               [...cols.map(k => db[k])]);
         }
      } catch (e) {
         return `<div class="error">${t('ui_db_error', lang)} ${esc(e.message)}</div>`;
      }
      ctx.redirect = backto;
      return '';
   }

   // ── render form ────────────────────────────────────────────────────────────
   const [groupOptions, { docdir, files }] = await Promise.all([
      loadGroupOptions(),
      loadTeaserImages(lang),
   ]);

   // URL to return to after image upload (current edit page)
   const uploadBack = isEdit
      ? `./edit.html?action=edit&id=${encodeURIComponent(String(row.id))}`
      : `./edit.html?action=new`;

   const title = isEdit ? `${t('teaser_edit', lang)} (ID: ${esc(String(row.id))})` : t('teaser_new', lang);
   let out = `<h3>${title}</h3>\n`;

   out += `<form action="./edit.html" method="post">\n`;
   out += `<input type="hidden" name="action" value="save">\n`;
   out += `<input type="hidden" name="backto" value="${escA(backto)}">\n`;
   if (isEdit)
      out += `<input type="hidden" name="id" value="${escA(String(row.id))}">\n`;

   out += `<table border="0" cellspacing="0" cellpadding="0" style="width:100%;">\n`;
   if (isEdit)
      out += `<tr><td class="form_label" style="width:12em;vertical-align:top;"><label>ID</label></td>`
           + `<td class="form_in"><span style="color:#666;">${esc(String(row.id))}</span></td></tr>\n`;
   out += makeRow({ datasym: 'language',     label: t('ui_col_language', lang),         type: 'text',         value: row.language ?? 'de',  mandatory: true, helptext: help('language') });
   out += makeRow({ datasym: 'active',       label: t('ui_col_active', lang),           type: 'checkbox',     value: row.active !== false,                   helptext: help('active') });
   out += makeRow({ datasym: 'h1',           label: 'h1',              type: 'text',         value: row.h1 ?? '',                           helptext: help('h1') });
   out += makeRow({ datasym: 'h2',           label: 'h2',              type: 'text',         value: row.h2 ?? '',                           helptext: help('h2') });
   out += makeRow({ datasym: 'text',         label: t('grpblock_todo_col_text', lang),            type: 'textarea',     value: row.text ?? '',                         helptext: help('text') });
   out += renderImagePickerRow(t('sidekick_picturefile', lang),     'picturefile',   row.picturefile   ?? '', docdir, lang, files, uploadBack);
   out += renderImagePickerRow(t('sidekick_bgpicturefile', lang),'bgpicturefile', row.bgpicturefile ?? '', docdir, lang, files, uploadBack);
   out += makeRow({ datasym: 'class',        label: t('sidekick_cssclass', lang),      type: 'text',         value: row.class ?? '',                        helptext: help('class') });
   out += makeRow({ datasym: 'selector',     label: 'Selector',        type: 'text',         value: row.selector ?? '',                     helptext: help('selector') });
   out += makeRow({ datasym: 'position',     label: 'Position',        type: 'number',       value: row.position ?? '',                     helptext: help('position') });
   out += makeRow({ datasym: 'publisher',    label: 'Publisher',       type: 'select_single',value: String(row.publisher ?? ''), options: [...groupOptionsPrefix(lang), ...groupOptions], helptext: help('publisher'), lang });
   out += makeRow({ datasym: 'viewer',       label: 'Viewer',          type: 'select_single',value: String(row.viewer ?? ''),    options: [...groupOptionsPrefix(lang), ...groupOptions], helptext: help('viewer'), lang });

   out += `<tr><td colspan="2" style="padding:0.75em 0.5em;">
  <button type="submit" class="action_button">${t('ui_save', lang)}</button>
  &nbsp;
  <a href="${escA(backto)}"><button type="button" class="btn">${t('ui_cancel', lang)}</button></a>`;
   if (isEdit)
      out += ` &nbsp; <a href="./edit.html?action=delete&id=${escA(String(row.id))}&backto=${escA(backto)}" style="color:#c33;margin-left:2em;">${t('ui_delete', lang)}</a>`;
   out += `\n</td></tr>\n</table>\n</form>\n`;

   return out;
}
