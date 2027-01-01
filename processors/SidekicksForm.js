/**
 * @desc  Create/edit form for a sidekick (sidebar content block) including heading, text, publisher, and viewer settings.
 * @args  –
 * @example  #[SidekicksForm]#
 */
import { query, queryOne }        from '../lib/db.js';
import { esc, groupOptionsPrefix } from '../lib/formHelper.js';
import { t }                       from '../lib/texts.js';

function escA(s) {
   return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}
function inp(name, val, type = 'text', extra = '') {
   return `<input type="${type}" name="${name}" value="${escA(val ?? '')}" ${extra} style="width:100%;">`;
}
function textarea(name, val, rows = 4) {
   return `<textarea name="${name}" rows="${rows}" style="width:100%;">${esc(val ?? '')}</textarea>`;
}
function checkbox(name, checked) {
   return `<input type="checkbox" name="${name}"${checked ? ' checked' : ''}>`;
}
function frow(label, input) {
   return `<tr><td style="width:12em;padding:0.25em 0.5em;vertical-align:top;">${esc(label)}</td>`
        + `<td style="padding:0.25em 0.5em;">${input}</td></tr>\n`;
}

async function loadGroupOptions() {
   const rows = await query(`
      SELECT ugid::text AS id, nickname FROM is_usergroups
      UNION ALL
      SELECT pgid::text AS id, nickname FROM is_peergroups
      ORDER BY nickname`);
   return rows.map(r => [String(r.id), r.nickname]);
}

function select(name, val, options) {
   const cur = String(val ?? '');
   let s = `<select name="${name}" style="width:100%;">`;
   for (const [v, label] of options)
      s += `<option value="${escA(v)}"${cur === v ? ' selected' : ''}>${esc(label)}</option>`;
   return s + `</select>`;
}

export default async function SidekicksForm(ctx, argsStr) {
   const urlP   = ctx.params ?? {};
   const action = urlP.action ?? 'new';
   const id     = urlP.id     ?? '';
   const backto = urlP.backto ?? './_wiki.html';
   const lang   = ctx.lang   ?? 'de';

   // ── delete confirmation ────────────────────────────────────────────────────
   if (action === 'delete' && id) {
      return `<form id="delForm" action="./edit.html" method="post">
<input type="hidden" name="id"     value="${escA(id)}">
<input type="hidden" name="backto" value="${escA(backto)}">
<input type="hidden" name="action" value="deleteConfirmed">
</form>
<script>if(confirm('Sidekick ID ${escA(id)} ${t('ui_confirm_delete', lang)}'))document.getElementById('delForm').submit();
else history.back();</script>`;
   }

   // ── delete confirmed ───────────────────────────────────────────────────────
   if (action === 'deleteConfirmed' && id) {
      await query(`DELETE FROM is_sidekicks WHERE id = $1`, [id]).catch(() => {});
      ctx.redirect = backto;
      return '';
   }

   // ── load existing record ───────────────────────────────────────────────────
   let row    = { id: '', uuid: '', h1: '', h2: '', text: '', insertprocessor: '',
                  picturefile: '', bgpicturefile: '', class: '', language: 'de',
                  active: true, position: '', publisher: '', viewer: '', selector: '' };
   let isEdit = false;

   if ((action === 'edit' || action === 'save') && id) {
      const dbRow = await queryOne(`SELECT * FROM is_sidekicks WHERE id = $1`, [id]);
      if (dbRow) { row = dbRow; isEdit = true; }
   }

   // ── save ───────────────────────────────────────────────────────────────────
   if (action === 'save') {
      const newLang = String(urlP.language ?? '').trim();
      if (!newLang) {
         return `<div class="error">${t('sidekick_lang_empty', lang)}</div>`;
      }

      const db = {
         h1:              urlP.h1              || null,
         h2:              urlP.h2              || null,
         text:            urlP.text            || null,
         insertprocessor: urlP.insertprocessor || null,
         picturefile:     urlP.picturefile     || null,
         bgpicturefile:   urlP.bgpicturefile   || null,
         class:           urlP.class           || null,
         language:        newLang,
         active:          urlP.active          === 'on',
         position:        urlP.position        ? parseInt(urlP.position)  : null,
         publisher:       urlP.publisher       ? parseInt(urlP.publisher) : null,
         viewer:          urlP.viewer          ? parseInt(urlP.viewer)    : null,
         selector:        urlP.selector        || null,
      };

      try {
         if (isEdit) {
            const cols  = Object.keys(db);
            const exprs = cols.map((k, i) => `${k} = $${i + 2}`).join(', ');
            await query(
               `UPDATE is_sidekicks SET ${exprs} WHERE id = $1`,
               [id, ...cols.map(k => db[k])]);
         } else {
            const cols = Object.keys(db);
            const nums = cols.map((_, i) => `$${i + 1}`);
            await query(
               `INSERT INTO is_sidekicks (uuid,${cols.join(',')}) VALUES (gen_random_uuid()::text,${nums.join(',')})`,
               [...cols.map(k => db[k])]);
         }
      } catch (e) {
         return `<div class="error">${t('ui_db_error', lang)} ${esc(e.message)}</div>`;
      }
      ctx.redirect = backto;
      return '';
   }

   // ── render form ────────────────────────────────────────────────────────────
   const groupOptions = await loadGroupOptions();
   const title = isEdit ? `${t('sidekick_edit', lang)} (ID: ${esc(String(row.id))})` : t('sidekick_new', lang);
   let out = `<h3>${title}</h3>\n`;

   out += `<form action="./edit.html" method="post">\n`;
   out += `<input type="hidden" name="action" value="save">\n`;
   out += `<input type="hidden" name="backto" value="${escA(backto)}">\n`;
   if (isEdit)
      out += `<input type="hidden" name="id" value="${escA(String(row.id))}">\n`;

   out += `<table border="0" cellspacing="0" cellpadding="0" style="width:100%;">\n`;
   if (isEdit)
      out += frow('ID', `<span style="color:#666;">${esc(String(row.id))}</span>`);
   out += frow(`${t('ui_col_language', lang)} *`, inp('language',        row.language ?? 'de', 'text', 'required'));
   out += frow(`${t('ui_col_active', lang)} *`, checkbox('active',     row.active !== false));
   out += frow('h1',            inp('h1',              row.h1));
   out += frow('h2',            inp('h2',              row.h2));
   out += frow(t('grpblock_todo_col_text', lang), textarea('text',       row.text));
   out += frow(t('sidekick_insertprocessor', lang), inp('insertprocessor', row.insertprocessor));
   out += frow(t('sidekick_picturefile', lang), inp('picturefile',     row.picturefile));
   out += frow(t('sidekick_bgpicturefile', lang), inp('bgpicturefile', row.bgpicturefile));
   out += frow(t('sidekick_cssclass', lang), inp('class',           row.class));
   out += frow('Selector',      inp('selector',        row.selector));
   out += frow('Position',      inp('position',        row.position ?? '', 'number'));
   out += frow('Publisher',      select('publisher', row.publisher, [['', '---'], ...groupOptionsPrefix(lang), ...groupOptions]));
   out += frow('Viewer',        select('viewer',    row.viewer,    [['', '---'], ...groupOptionsPrefix(lang), ...groupOptions]));
   out += `<tr><td colspan="2" style="padding:0.75em 0.5em;">
  <button type="submit" class="action_button">${t('ui_save', lang)}</button>
  &nbsp;
  <a href="${escA(backto)}"><button type="button" class="btn">${t('ui_cancel', lang)}</button></a>`;
   if (isEdit)
      out += ` &nbsp; <a href="./edit.html?action=delete&id=${escA(String(row.id))}&backto=${escA(backto)}" style="color:#c33;margin-left:2em;">${t('ui_delete', lang)}</a>`;
   out += `\n</td></tr>\n</table>\n</form>\n`;

   return out;
}
