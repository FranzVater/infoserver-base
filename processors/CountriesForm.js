/**
 * @desc  Create/edit form for a country entry (id, nickname, area code).
 * @args  –
 * @example  #[CountriesForm]#
 */
import { query, queryOne } from '../lib/db.js';
import { parseArgs }       from '../lib/parseArgs.js';
import { esc }             from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

function escA(s) {
   return String(s ?? '').replace(/&/g,'&amp;').replace(/"/g,'&quot;');
}
function inp(name, val, extra = '') {
   return `<input type="text" name="${name}" value="${escA(val ?? '')}" ${extra} style="width:100%;">`;
}
function frow(label, input, required = false) {
   const star = required ? ' <span style="color:#c33;">*</span>' : '';
   return `<tr><td style="width:8em;padding:0.25em 0.5em;vertical-align:top;">${esc(label)}${star}</td>`
        + `<td style="padding:0.25em 0.5em;">${input}</td></tr>\n`;
}

export default async function CountriesForm(ctx, argsStr) {
   const urlP   = ctx.params ?? {};
   const lang   = ctx.lang ?? 'de';
   const action = urlP.action ?? 'newCountry';
   const idParam= urlP.id     ?? '';
   const backto = urlP.backto ?? './_wiki.html';

   let out = '';

   // ── deleteCountry ─────────────────────────────────────────────────────────
   if (action === 'deleteCountry' && idParam) {
      out += `<form id="delForm" action="./edit.html" method="post">
<input type="hidden" name="id"     value="${escA(idParam)}">
<input type="hidden" name="backto" value="${escA(backto)}">
<input type="hidden" name="action" value="deleteConfirmedCountry">
</form>
<script>if(confirm('${t('country_confirm_delete', lang)}'))document.getElementById('delForm').submit();
else history.back();</script>`;
      return out;
   }

   // ── deleteConfirmedCountry ────────────────────────────────────────────────
   if (action === 'deleteConfirmedCountry' && idParam) {
      await query(`DELETE FROM is_countries WHERE id = $1`, [idParam]).catch(() => {});
      ctx.redirect = backto;
      return '';
   }

   // ── Load or init ──────────────────────────────────────────────────────────
   let rec    = { id: '', nickname: '', areacode: '' };
   let isEdit = false;
   let origId = '';

   if ((action === 'editCountry' || action === 'saveCountry') && idParam) {
      const row = await queryOne(`SELECT id, nickname, areacode FROM is_countries WHERE id = $1`, [idParam]);
      if (row) { rec = row; isEdit = true; origId = row.id; }
   }

   // ── saveCountry ───────────────────────────────────────────────────────────
   if (action === 'saveCountry') {
      const f     = urlP;
      const newId = (f.id || '').trim();
      const db    = {
         nickname: f.nickname || null,
         areacode: f.areacode || null,
      };

      if (!newId || !db.nickname || !db.areacode) {
         out += `<div class="error">${t('country_required', lang)}</div>`;
      } else {
         try {
            if (isEdit) {
               if (origId !== newId) {
                  // Rename: insert new, delete old
                  await query(
                     `INSERT INTO is_countries (id, nickname, areacode) VALUES ($1,$2,$3)`,
                     [newId, db.nickname, db.areacode]
                  );
                  await query(`DELETE FROM is_countries WHERE id = $1`, [origId]);
               } else {
                  await query(
                     `UPDATE is_countries SET nickname=$2, areacode=$3 WHERE id=$1`,
                     [newId, db.nickname, db.areacode]
                  );
               }
               out += `<div class="success">${t('ui_saved', lang)}</div>`;
            } else {
               await query(
                  `INSERT INTO is_countries (id, nickname, areacode) VALUES ($1,$2,$3)`,
                  [newId, db.nickname, db.areacode]
               );
               out += `<div class="success">${t('ui_created', lang)}</div>`;
            }
            const row = await queryOne(`SELECT id, nickname, areacode FROM is_countries WHERE id = $1`, [newId]);
            if (row) { rec = row; isEdit = true; origId = row.id; }
         } catch (e) {
            out += `<div class="error">Datenbankfehler: ${esc(e.message)}</div>`;
         }
      }
   }

   // ── Render form ───────────────────────────────────────────────────────────
   out += `<form action="./edit.html" method="post">\n`;
   out += `<input type="hidden" name="orig_id" value="${escA(origId)}">\n`;
   out += `<input type="hidden" name="backto"  value="${escA(backto)}">\n`;
   out += `<input type="hidden" name="action"  value="saveCountry">\n`;

   out += `<table border="0" cellspacing="0" cellpadding="0" style="width:100%;">\n`;
   out += frow('ID',       inp('id',       rec.id,       isEdit ? '' : ''), true);
   out += frow(t('ui_col_name', lang), inp('nickname', rec.nickname), true);
   out += frow(t('country_col_areacode', lang), inp('areacode', rec.areacode), true);

   out += `<tr><td colspan="2" style="padding:0.75em 0.5em;">
  <button type="submit" class="action_button">${t('ui_save', lang)}</button>
  &nbsp;
  <a href="${escA(backto)}"><button type="button" class="btn">${t('ui_cancel', lang)}</button></a>`;
   if (isEdit)
      out += ` &nbsp; <a href="./edit.html?action=deleteCountry&id=${encodeURIComponent(origId)}&backto=${escA(backto)}" style="color:#c33;margin-left:2em;">${t('ui_delete', lang)}</a>`;
   out += `\n</td></tr>\n</table>\n</form>\n`;

   return out;
}
