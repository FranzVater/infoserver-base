/**
 * @desc  Create/edit form for a localised text string entry (symbol, language, value).
 * @args  –
 * @example  #[TextsForm]#
 */
import { query, queryOne } from '../lib/db.js';
import { parseArgs }       from '../lib/parseArgs.js';
import { esc }             from '../lib/formHelper.js';
import { t, loadTexts }    from '../lib/texts.js';

function escA(s) {
   return String(s ?? '').replace(/&/g,'&amp;').replace(/"/g,'&quot;');
}
function inp(name, val, extra = '') {
   return `<input type="text" name="${name}" value="${escA(val ?? '')}" ${extra} style="width:100%;">`;
}
function textarea(name, val, rows = 4) {
   return `<textarea name="${name}" rows="${rows}" style="width:100%;">${esc(val ?? '')}</textarea>`;
}
function frow(label, input, required = false) {
   const star = required ? ' <span style="color:#c33;">*</span>' : '';
   return `<tr><td style="width:8em;padding:0.25em 0.5em;vertical-align:top;">${esc(label)}${star}</td>`
        + `<td style="padding:0.25em 0.5em;">${input}</td></tr>\n`;
}

export default async function TextsForm(ctx, argsStr) {
   const urlP     = ctx.params ?? {};
   const action   = urlP.action   ?? 'newText';
   const symParam = urlP.symbol   ?? '';
   const langParam= urlP.language ?? '';
   const backto   = urlP.backto   ?? './_wiki.html';
   const lang     = ctx.lang     ?? 'de';

   let out = '';

   // ── deleteText ────────────────────────────────────────────────────────────
   if (action === 'deleteText' && symParam && langParam) {
      out += `<form id="delForm" action="./edit.html" method="post">
<input type="hidden" name="symbol"   value="${escA(symParam)}">
<input type="hidden" name="language" value="${escA(langParam)}">
<input type="hidden" name="backto"   value="${escA(backto)}">
<input type="hidden" name="action"   value="deleteConfirmedText">
</form>
<script>if(confirm('${t('ui_confirm_delete', lang)}'))document.getElementById('delForm').submit();
else history.back();</script>`;
      return out;
   }

   // ── deleteConfirmedText ───────────────────────────────────────────────────
   if (action === 'deleteConfirmedText' && symParam && langParam) {
      await query(`DELETE FROM is_texts WHERE symbol = $1 AND language = $2`, [symParam, langParam]).catch(() => {});
      await loadTexts();
      ctx.redirect = backto;
      return '';
   }

   // ── Load or init ──────────────────────────────────────────────────────────
   let rec    = { symbol: urlP.filter_symbol ?? '', language: urlP.filter_lang ?? '', text: '' };
   let isEdit = false;
   let origSymbol = '';
   let origLang   = '';

   if ((action === 'editText' || action === 'saveText') && symParam && langParam) {
      const row = await queryOne(`SELECT symbol, language, text FROM is_texts WHERE symbol = $1 AND language = $2`, [symParam, langParam]);
      if (row) {
         rec = row;
         isEdit = true;
         origSymbol = row.symbol;
         origLang   = row.language;
      }
   }

   // ── saveText ──────────────────────────────────────────────────────────────
   if (action === 'saveText') {
      const f = urlP;
      const newSymbol = f.symbol   || '';
      const newLang   = f.language || '';
      const newText   = f.text     ?? '';

      if (!newSymbol || !newLang) {
         out += `<div class="error">${t('texts_required', lang)}</div>`;
      } else {
         try {
            if (isEdit) {
               // Key may have changed — delete old, upsert new
               if (origSymbol !== newSymbol || origLang !== newLang) {
                  await query(`DELETE FROM is_texts WHERE symbol = $1 AND language = $2`, [origSymbol, origLang]);
               }
               await query(
                  `INSERT INTO is_texts (symbol, language, text) VALUES ($1,$2,$3)
                   ON CONFLICT (symbol, language) DO UPDATE SET text = EXCLUDED.text`,
                  [newSymbol, newLang, newText || null]
               );
               out += `<div class="success">${t('ui_saved', lang)}</div>`;
            } else {
               await query(
                  `INSERT INTO is_texts (symbol, language, text) VALUES ($1,$2,$3)`,
                  [newSymbol, newLang, newText || null]
               );
               out += `<div class="success">${t('ui_created', lang)}</div>`;
            }
            await loadTexts();
            const row = await queryOne(`SELECT symbol, language, text FROM is_texts WHERE symbol = $1 AND language = $2`, [newSymbol, newLang]);
            if (row) { rec = row; isEdit = true; origSymbol = row.symbol; origLang = row.language; }
         } catch (e) {
            out += `<div class="error">${t('ui_db_error', lang)} ${esc(e.message)}</div>`;
         }
      }
   }

   // ── Render form ───────────────────────────────────────────────────────────
   out += `<form action="./edit.html" method="post">\n`;
   if (isEdit) {
      out += `<input type="hidden" name="symbol"   value="${escA(origSymbol)}">\n`;
      out += `<input type="hidden" name="language" value="${escA(origLang)}">\n`;
   }
   out += `<input type="hidden" name="backto"   value="${escA(backto)}">\n`;
   out += `<input type="hidden" name="action"   value="saveText">\n`;

   out += `<table border="0" cellspacing="0" cellpadding="0" style="width:100%;">\n`;
   out += frow('Symbol',  isEdit ? `<span style="color:#666;">${esc(rec.symbol)}</span>`   : inp('symbol',   rec.symbol),   true);
   out += frow(t('ui_col_language', lang), isEdit ? `<span style="color:#666;">${esc(rec.language)}</span>` : inp('language', rec.language), true);
   out += frow(t('grpblock_todo_col_text', lang), textarea('text', rec.text, 5));

   out += `<tr><td colspan="2" style="padding:0.75em 0.5em;">
  <button type="submit" class="action_button">${t('ui_save', lang)}</button>
  &nbsp;
  <a href="${escA(backto)}"><button type="button" class="btn">${t('ui_cancel', lang)}</button></a>`;
   if (isEdit)
      out += ` &nbsp; <a href="./edit.html?action=deleteText&symbol=${encodeURIComponent(origSymbol)}&language=${encodeURIComponent(origLang)}&backto=${escA(backto)}" style="color:#c33;margin-left:2em;">${t('ui_delete', lang)}</a>`;
   out += `\n</td></tr>\n</table>\n</form>\n`;

   return out;
}
