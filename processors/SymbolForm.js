/**
 * @desc  Create/edit form for a symbol entry in is_symbols (realm, symbol, text, numvalue).
 * @args  –
 * @example  #[SymbolForm]#
 */
import { query, queryOne } from '../lib/db.js';
import { parseArgs }       from '../lib/parseArgs.js';
import { esc }             from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

function escA(s) {
   return String(s ?? '').replace(/&/g,'&amp;').replace(/"/g,'&quot;');
}
function inp(name, val, type = 'text', extra = '') {
   return `<input type="${type}" name="${name}" value="${escA(val ?? '')}" ${extra} style="width:100%;">`;
}
function textarea(name, val, rows = 3) {
   return `<textarea name="${name}" rows="${rows}" style="width:100%;">${esc(val ?? '')}</textarea>`;
}
// Realm-Auswahl aus den vorhandenen Realms; "neu…" blendet ein Textfeld für einen neuen ein
function realmSelect(val, realms, lang) {
   const list = realms.slice();
   if (val && !list.includes(val)) list.push(val);
   const opts = list.map(r => `<option value="${escA(r)}"${r === val ? ' selected' : ''}>${esc(r)}</option>`).join('');
   return `<select name="realm" id="sf_realm" style="width:100%;" onchange="var n=document.getElementById('sf_realm_new');n.style.display=this.value==='__new__'?'':'none';if(this.value==='__new__')n.focus();">`
        + `<option value=""${val ? '' : ' selected'}>${t('ui_select_empty', lang)}</option>${opts}<option value="__new__">${t('symbol_realm_new_opt', lang)}</option></select>`
        + `<input type="text" name="realm_new" id="sf_realm_new" placeholder="${escA(t('symbol_realm_new', lang))}" style="width:100%;display:none;margin-top:0.25em;">`;
}
function frow(label, input) {
   return `<tr><td style="width:10em;padding:0.25em 0.5em;vertical-align:top;">${esc(label)}</td>`
        + `<td style="padding:0.25em 0.5em;">${input}</td></tr>\n`;
}

export default async function SymbolForm(ctx, argsStr) {
   const urlP   = ctx.params ?? {};
   const action = urlP.action ?? 'newSymbol';
   const id     = urlP.id     ?? '';
   const backto = urlP.backto ?? './_wiki.html';
   const lang   = ctx.lang   ?? 'de';

   let out = '';

   // ── deleteSymbol ──────────────────────────────────────────────────────────
   if (action === 'deleteSymbol' && id) {
      out += `<form id="delForm" action="./edit.html" method="post">
<input type="hidden" name="id"     value="${escA(id)}">
<input type="hidden" name="backto" value="${escA(backto)}">
<input type="hidden" name="action" value="deleteConfirmedSymbol">
</form>
<script>if(confirm('${t('ui_confirm_delete', lang)}'))document.getElementById('delForm').submit();
else history.back();</script>`;
      return out;
   }

   // ── deleteConfirmedSymbol ─────────────────────────────────────────────────
   if (action === 'deleteConfirmedSymbol' && id) {
      await query(`DELETE FROM is_symbols WHERE id = $1`, [id]).catch(() => {});
      ctx.redirect = backto;
      return '';
   }

   // ── Load or init ──────────────────────────────────────────────────────────
   let sym    = {};
   let isEdit = false;

   if ((action === 'editSymbol' || action === 'saveSymbol') && id) {
      const row = await queryOne(`SELECT * FROM is_symbols WHERE id = $1`, [id]);
      if (row) { sym = row; isEdit = true; }
   }

   // Pre-fill realm/symbol from URL params for new entries
   if (!isEdit) {
      sym.realm  = sym.realm  ?? urlP.realm  ?? '';
      sym.symbol = sym.symbol ?? urlP.symbol ?? '';
   }

   // ── saveSymbol ────────────────────────────────────────────────────────────
   if (action === 'saveSymbol') {
      const f  = urlP;
      const db = {
         realm:     (f.realm === '__new__' ? String(f.realm_new ?? '').trim() : f.realm) || null,
         symbol:    f.symbol    || null,
         numvalue:  f.numvalue  ? parseInt(f.numvalue)   : null,
         textvalue: f.textvalue || null,
         text:      f.text      || null,
         position:  f.position  ? parseInt(f.position)  : 1,
         cmt:       f.cmt       || null,
         help:      f.help      || null,
      };

      try {
         if (isEdit) {
            const cols  = Object.keys(db);
            const exprs = cols.map((k, i) => `${k} = $${i + 2}`).join(', ');
            await query(
               `UPDATE is_symbols SET ${exprs} WHERE id = $1`,
               [id, ...cols.map(k => db[k])]
            );
            out += `<div class="success">${t('ui_saved', lang)}</div>`;
         } else {
            // id aus der Sequenz is_symbols_id_seq (Migration 0019)
            const cols   = Object.keys(db);
            const nums   = cols.map((_, i) => `$${i + 1}`);
            const ins    = await queryOne(
               `INSERT INTO is_symbols (${cols.join(',')}) VALUES (${nums.join(',')}) RETURNING id`,
               cols.map(k => db[k])
            );
            const newId  = ins.id;
            out += `<div class="success">${t('ui_created', lang)}</div>`;
            const row = await queryOne(`SELECT * FROM is_symbols WHERE id = $1`, [newId]);
            if (row) { sym = row; isEdit = true; }
         }
      } catch (e) {
         out += `<div class="error">${t('ui_db_error', lang)} ${esc(e.message)}</div>`;
      }
   }

   // ── Render form ───────────────────────────────────────────────────────────
   out += `<form action="./edit.html" method="post">\n`;
   out += `<input type="hidden" name="id"     value="${escA(String(sym.id ?? ''))}">\n`;
   out += `<input type="hidden" name="backto" value="${escA(backto)}">\n`;
   out += `<input type="hidden" name="action" value="saveSymbol">\n`;

   out += `<table border="0" cellspacing="0" cellpadding="0" style="width:100%;">\n`;
   const realms = (await query(`SELECT DISTINCT realm FROM is_symbols WHERE realm IS NOT NULL AND realm <> '' ORDER BY realm`))
      .map(r => r.realm);
   out += frow('Realm *',      realmSelect(sym.realm, realms, lang));
   out += frow('Symbol *',     inp('symbol',    sym.symbol));
   out += frow('numvalue',     inp('numvalue',  sym.numvalue,  'number'));
   out += frow('textvalue *',  inp('textvalue', sym.textvalue));
   out += frow(t('symbol_col_text', lang), inp('text',      sym.text));
   out += frow('Position',     inp('position',  sym.position ?? 1, 'number'));
   out += frow(t('ui_col_comment', lang), textarea('cmt',  sym.cmt, 2));
   out += frow(t('symbol_col_help', lang), textarea('help', sym.help, 2));

   out += `<tr><td colspan="2" style="padding:0.75em 0.5em;">
  <button type="submit" class="action_button">${t('ui_save', lang)}</button>
  &nbsp;
  <a href="${escA(backto)}"><button type="button" class="btn">${t('ui_cancel', lang)}</button></a>`;
   if (isEdit)
      out += ` &nbsp; <a href="./edit.html?action=deleteSymbol&id=${escA(String(sym.id))}&backto=${escA(backto)}" style="color:#c33;margin-left:2em;">${t('ui_delete', lang)}</a>`;
   out += `\n</td></tr>\n</table>\n</form>\n`;

   return out;
}
