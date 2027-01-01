/**
 * @desc  Create/edit form for a single configuration entry (symbol, kind, value, comment).
 * @args  –
 * @example  #[ConfigForm]#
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

export default async function ConfigForm(ctx, argsStr) {
   const urlP    = ctx.params ?? {};
   const action  = urlP.action ?? 'newConfig';
   const symParam= urlP.symbol ?? '';
   const backto  = urlP.backto ?? './_wiki.html';
   const lang    = ctx.lang   ?? 'de';

   let out = '';

   // ── deleteConfig ──────────────────────────────────────────────────────────
   if (action === 'deleteConfig' && symParam) {
      out += `<form id="delForm" action="./edit.html" method="post">
<input type="hidden" name="symbol" value="${escA(symParam)}">
<input type="hidden" name="backto" value="${escA(backto)}">
<input type="hidden" name="action" value="deleteConfirmedConfig">
</form>
<script>if(confirm('${t('ui_confirm_delete', lang)}'))document.getElementById('delForm').submit();
else history.back();</script>`;
      return out;
   }

   // ── deleteConfirmedConfig ─────────────────────────────────────────────────
   if (action === 'deleteConfirmedConfig' && symParam) {
      await query(`DELETE FROM is_config WHERE symbol = $1`, [symParam]).catch(() => {});
      ctx.redirect = backto;
      return '';
   }

   // ── Load or init ──────────────────────────────────────────────────────────
   let rec    = { symbol: '', kind: '', value: '', comment: '' };
   let isEdit = false;
   let origSym= '';

   if ((action === 'editConfig' || action === 'saveConfig') && symParam) {
      const row = await queryOne(`SELECT symbol, kind, value, comment FROM is_config WHERE symbol = $1`, [symParam]);
      if (row) { rec = row; isEdit = true; origSym = row.symbol; }
   }

   // ── saveConfig ────────────────────────────────────────────────────────────
   if (action === 'saveConfig') {
      const f      = urlP;
      const newSym = (f.symbol || '').trim();
      const db     = {
         kind:    f.kind    || '',
         value:   f.value   || '',
         comment: f.comment || '',
      };

      if (!newSym || !db.kind || !db.value) {
         out += `<div class="error">${t('config_required', lang)}</div>`;
      } else {
         try {
            if (isEdit) {
               if (origSym !== newSym) {
                  await query(`DELETE FROM is_config WHERE symbol = $1`, [origSym]);
                  await query(
                     `INSERT INTO is_config (symbol, kind, value, comment) VALUES ($1,$2,$3,$4)`,
                     [newSym, db.kind, db.value, db.comment]
                  );
               } else {
                  await query(
                     `UPDATE is_config SET kind=$2, value=$3, comment=$4 WHERE symbol=$1`,
                     [newSym, db.kind, db.value, db.comment]
                  );
               }
               out += `<div class="success">${t('ui_saved', lang)}</div>`;
            } else {
               await query(
                  `INSERT INTO is_config (symbol, kind, value, comment) VALUES ($1,$2,$3,$4)`,
                  [newSym, db.kind, db.value, db.comment]
               );
               out += `<div class="success">${t('ui_created', lang)}</div>`;
            }
            const row = await queryOne(`SELECT symbol, kind, value, comment FROM is_config WHERE symbol = $1`, [newSym]);
            if (row) { rec = row; isEdit = true; origSym = row.symbol; }
         } catch (e) {
            out += `<div class="error">${t('ui_db_error', lang)} ${esc(e.message)}</div>`;
         }
      }
   }

   // ── Render form ───────────────────────────────────────────────────────────
   out += `<form action="./edit.html" method="post">\n`;
   out += `<input type="hidden" name="orig_symbol" value="${escA(origSym)}">\n`;
   out += `<input type="hidden" name="backto"      value="${escA(backto)}">\n`;
   out += `<input type="hidden" name="action"      value="saveConfig">\n`;

   out += `<table border="0" cellspacing="0" cellpadding="0" style="width:100%;">\n`;
   out += frow('Symbol', inp('symbol', rec.symbol), true);
   out += frow('Kind',   inp('kind',   rec.kind),   true);
   out += frow(t('ui_col_value', lang), inp('value', rec.value), true);
   out += frow(t('ui_col_comment', lang), inp('comment', rec.comment));

   out += `<tr><td colspan="2" style="padding:0.75em 0.5em;">
  <button type="submit" class="action_button">${t('ui_save', lang)}</button>
  &nbsp;
  <a href="${escA(backto)}"><button type="button" class="btn">${t('ui_cancel', lang)}</button></a>`;
   if (isEdit)
      out += ` &nbsp; <a href="./edit.html?action=deleteConfig&symbol=${encodeURIComponent(origSym)}&backto=${escA(backto)}" style="color:#c33;margin-left:2em;">${t('ui_delete', lang)}</a>`;
   out += `\n</td></tr>\n</table>\n</form>\n`;

   return out;
}
