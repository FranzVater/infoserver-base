/**
 * @desc  Admin table for managing is_config entries (create, edit, delete configuration key-value pairs).
 * @args  –
 * @example  #[ConfigAdmin]#
 */
import { query, queryOne } from '../lib/db.js';
import { parseArgs }       from '../lib/parseArgs.js';
import { ICON_PENCIL }     from '../lib/formHelper.js';

const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

const STYLES = `<style>
.ca-toolbar { margin-bottom:1em; }
.ca-table { width:100%; border-collapse:collapse; font-size:0.93em; }
.ca-table th { text-align:left; padding:5px 8px; background:#eee; border-bottom:2px solid #ccc;
               font-size:0.8em; text-transform:uppercase; letter-spacing:.05em; color:#555; }
.ca-table td { padding:5px 8px; border-bottom:1px solid #e4e1db; vertical-align:top; }
.ca-table tr:hover td { background:#fafaf8; }
.ca-symbol { font-family:monospace; font-weight:bold; }
.ca-kind   { font-family:monospace; font-size:0.85em; color:#666; }
.ca-value  { word-break:break-all; }
.ca-comment{ font-size:0.85em; color:#888; font-style:italic; }
.ca-actions { white-space:nowrap; }
.ca-actions a { margin-left:0.4em; text-decoration:none; color:#337; font-size:0.85em; }
.ca-actions a:hover { text-decoration:underline; }
.ca-form { border:1px solid #ccc; border-radius:3px; padding:1em 1.2em;
           background:#f9f9f9; max-width:700px; margin-bottom:1em; }
.ca-form h3 { margin-top:0; }
.ca-form table { width:100%; border-collapse:collapse; }
.ca-form td { padding:4px 6px; vertical-align:top; }
.ca-form td:first-child { width:8em; font-size:0.85em; font-weight:bold; color:#555;
                           padding-top:8px; white-space:nowrap; }
.ca-form input[type=text], .ca-form textarea { width:100%; box-sizing:border-box;
   border:1px solid #bbb; border-radius:2px; padding:4px 6px; font-size:0.93em;
   font-family:inherit; }
.ca-form .ca-btns { margin-top:0.8em; display:flex; gap:0.5em; }
.ca-del-box { border:1px solid #f5c6cb; border-radius:3px; padding:1em;
              background:#fff8f8; max-width:500px; }
</style>
`;

function formRow(label, widget) {
   return `<tr><td>${label}</td><td>${widget}</td></tr>\n`;
}

function renderForm(pageurl, row = {}) {
   const isNew  = !row.symbol;
   const title  = isNew ? 'Neuer Eintrag' : 'Eintrag bearbeiten';
   const action = isNew ? 'create' : 'update';
   const r = { symbol: '', kind: '', value: '', comment: '', ...row };

   let h = STYLES;
   h += `<div class="ca-form">\n<h3>${title}</h3>\n`;
   h += `<form method="post" action="${esc(pageurl)}">\n`;
   h += `<input type="hidden" name="action" value="${action}">\n`;
   if (!isNew) h += `<input type="hidden" name="symbol" value="${esc(r.symbol)}">\n`;
   h += `<table>\n`;
   h += formRow('Symbol *',   `<input type="text" name="symbol" value="${esc(r.symbol)}"${!isNew ? ' readonly style="background:#f0f0f0"' : ''} required>`);
   h += formRow('Kind *',     `<input type="text" name="kind"    value="${esc(r.kind)}"   required>`);
   h += formRow('Wert *',     `<input type="text" name="value"   value="${esc(r.value)}"  required>`);
   h += formRow('Kommentar',  `<input type="text" name="comment" value="${esc(r.comment)}">`);
   h += `</table>\n`;
   h += `<div class="ca-btns">`;
   h += `<button type="submit" class="btn btn-primary">Speichern</button>`;
   h += `<a href="${esc(pageurl)}"><button type="button" class="btn">Abbrechen</button></a>`;
   h += `</div>\n</form>\n</div>\n`;
   return h;
}

export default async function ConfigAdmin(ctx, argsStr) {
   const p       = ctx.params ?? {};
   const action  = p.action ?? 'list';
   const symbol  = p.symbol ?? '';
   const pageurl = (ctx.url ?? '').split('?')[0];

   // ── Mutations ─────────────────────────────────────────────────────────────

   if (action === 'create') {
      const { symbol: sym, kind, value, comment } = p;
      if (!sym || !kind || !value)
         return `<div class="error">Symbol, Kind und Wert sind Pflichtfelder.</div>` + renderForm(pageurl, p);
      try {
         await query(
            `INSERT INTO is_config (symbol, kind, value, comment) VALUES ($1,$2,$3,$4)`,
            [sym, kind, value, comment ?? '']
         );
      } catch (e) {
         return `<div class="error">Speichern fehlgeschlagen: ${esc(e.message)}</div>` + renderForm(pageurl, p);
      }
      return `<script>location.href=${JSON.stringify(pageurl)};</script>`;
   }

   if (action === 'update' && symbol) {
      const { kind, value, comment } = p;
      try {
         await query(
            `UPDATE is_config SET kind=$1, value=$2, comment=$3 WHERE symbol=$4`,
            [kind ?? '', value ?? '', comment ?? '', symbol]
         );
      } catch (e) {
         return `<div class="error">Aktualisieren fehlgeschlagen: ${esc(e.message)}</div>`;
      }
      return `<script>location.href=${JSON.stringify(pageurl)};</script>`;
   }

   if (action === 'deleteConfirmed' && symbol) {
      try {
         await query(`DELETE FROM is_config WHERE symbol=$1`, [symbol]);
      } catch (e) {
         return `<div class="error">Löschen fehlgeschlagen: ${esc(e.message)}</div>`;
      }
      return `<script>location.href=${JSON.stringify(pageurl)};</script>`;
   }

   // ── Read-only views ───────────────────────────────────────────────────────

   if (action === 'new') {
      return renderForm(pageurl);
   }

   if (action === 'edit' && symbol) {
      const row = await queryOne(`SELECT symbol,kind,value,comment FROM is_config WHERE symbol=$1`, [symbol]);
      if (!row) return `<div class="warning">Eintrag nicht gefunden.</div>`;
      return renderForm(pageurl, row);
   }

   if (action === 'delete' && symbol) {
      let h = STYLES;
      h += `<div class="ca-del-box">\n`;
      h += `<p>Eintrag <strong>${esc(symbol)}</strong> wirklich löschen?</p>\n`;
      h += `<form method="post" action="${esc(pageurl)}">\n`;
      h += `<input type="hidden" name="action" value="deleteConfirmed">\n`;
      h += `<input type="hidden" name="symbol" value="${esc(symbol)}">\n`;
      h += `<div class="ca-btns">`;
      h += `<button type="submit" class="btn btn-danger">Löschen</button>`;
      h += `<a href="${esc(pageurl)}"><button type="button" class="btn">Abbrechen</button></a>`;
      h += `</div>\n</form>\n</div>\n`;
      return h;
   }

   // ── List ──────────────────────────────────────────────────────────────────

   const rows = await query(`SELECT symbol,kind,value,comment FROM is_config ORDER BY kind, symbol`).catch(() => []);

   let h = STYLES;
   h += `<div class="ca-toolbar"><a href="${esc(pageurl)}?action=new"><button class="btn btn-primary">&#43; Neuer Eintrag</button></a></div>\n`;

   if (!rows.length) {
      h += `<p>Keine Einträge vorhanden.</p>`;
      return h;
   }

   h += `<table class="ca-table">\n<thead><tr>`;
   h += `<th>Symbol</th><th>Kind</th><th>Wert</th><th>Kommentar</th><th></th>`;
   h += `</tr></thead>\n<tbody>\n`;

   for (const r of rows) {
      h += `<tr>`;
      h += `<td class="ca-symbol">${esc(r.symbol)}</td>`;
      h += `<td class="ca-kind">${esc(r.kind)}</td>`;
      h += `<td class="ca-value">${esc(r.value)}</td>`;
      h += `<td class="ca-comment">${esc(r.comment ?? '')}</td>`;
      h += `<td class="ca-actions">`;
      h += `<a href="${esc(pageurl)}?action=edit&amp;symbol=${encodeURIComponent(r.symbol)}">${ICON_PENCIL} Bearbeiten</a>`;
      h += `<a href="${esc(pageurl)}?action=delete&amp;symbol=${encodeURIComponent(r.symbol)}">&#10006; L&ouml;schen</a>`;
      h += `</td></tr>\n`;
   }

   h += `</tbody>\n</table>\n`;
   return h;
}
