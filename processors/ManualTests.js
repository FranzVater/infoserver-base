/**
 * @desc  Renders an admin interface for recording and tracking manual test cases with pass/fail/pending results.
 * @args  –
 * @example  #[ManualTests]#
 */
import { query }    from '../lib/db.js';
import { parseArgs } from '../lib/parseArgs.js';
import { ICON_PENCIL } from '../lib/formHelper.js';
import { t, tf }               from '../lib/texts.js';

const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const nl2br = s => esc(s).replace(/\n/g, '<br>');

const STYLES = `<style>
.mt-toolbar { margin-bottom: 1em; }
.mt-summary { display:inline-flex; gap:1em; margin-bottom:1em; font-size:0.9em; }
.mt-badge { padding:2px 10px; border-radius:10px; font-weight:bold; }
.mt-badge-ok      { background:#d4edda; color:#2a7a2a; }
.mt-badge-fail    { background:#f8d7da; color:#c00; }
.mt-badge-pending { background:#fff3cd; color:#856404; }
.mt-badge-total   { background:#e2e3e5; color:#383d41; }
.mt-test { border:1px solid #ccc; border-left:4px solid #aaa; border-radius:3px; margin:0.8em 0; background:#fafafa; overflow:hidden; }
.mt-test.result-ok      { border-left-color:#2a7a2a; }
.mt-test.result-fail    { border-left-color:#c00; }
.mt-test.result-pending { border-left-color:#e0a000; }
.mt-header { display:flex; justify-content:space-between; align-items:center; padding:5px 10px; background:#eee; border-bottom:1px solid #ccc; }
.mt-header-name  { font-weight:bold; font-size:1.02em; }
.mt-header-group { font-size:0.82em; color:#666; margin-left:0.5em; }
.mt-header-actions { font-size:0.85em; }
.mt-header-actions a { margin-left:0.5em; text-decoration:none; color:#337; }
.mt-header-actions a:hover { text-decoration:underline; }
.mt-body { padding:6px 10px; display:grid; grid-template-columns:9em 1fr; gap:3px 8px; align-items:baseline; font-size:0.93em; }
.mt-label { font-size:0.78em; font-weight:bold; text-transform:uppercase; color:#666; padding-top:3px; }
.mt-result-text { font-weight:bold; }
.result-ok      .mt-result-text { color:#2a7a2a; }
.result-fail    .mt-result-text { color:#c00; }
.result-pending .mt-result-text { color:#856404; }
.mt-meta { font-size:0.8em; color:#888; }
.mt-form { border:1px solid #ccc; border-radius:3px; padding:1em 1.2em; background:#f9f9f9; max-width:700px; }
.mt-form h3 { margin-top:0; }
.mt-form table { width:100%; border-collapse:collapse; }
.mt-form td { padding:4px 6px; vertical-align:top; }
.mt-form td:first-child { width:9em; font-size:0.85em; font-weight:bold; color:#555; padding-top:8px; white-space:nowrap; }
.mt-form input[type=text], .mt-form select, .mt-form textarea { width:100%; box-sizing:border-box; border:1px solid #bbb; border-radius:2px; padding:4px 6px; font-size:0.93em; font-family:inherit; }
.mt-form textarea { height:5em; resize:vertical; }
.mt-form .mt-btns { margin-top:0.8em; display:flex; gap:0.5em; }
.mt-del-box { border:1px solid #f5c6cb; border-radius:3px; padding:1em; background:#fff8f8; max-width:500px; }
</style>
`;

function resultLabel(r, lang) {
   return r === 'ok' ? 'ok' : r === 'fail' ? 'fail' : t('mt_pending', lang);
}

function resultSelect(current, lang) {
   const opts = [['pending', t('mt_pending', lang)], ['ok','ok'], ['fail','fail']];
   let h = `<select name="result">`;
   for (const [val, label] of opts)
      h += `<option value="${val}"${val === current ? ' selected' : ''}>${label}</option>`;
   return h + `</select>`;
}

function formRow(label, widget) {
   return `<tr><td>${label}</td><td>${widget}</td></tr>\n`;
}

function renderCard(pageurl, row, lang) {
   const { id, name, grp, steps, expected, result, notes, performed_by, performed_at } = row;
   const res = ['ok','fail','pending'].includes(result) ? result : 'pending';
   let h = `<div class="mt-test result-${res}">\n`;
   h += `  <div class="mt-header">\n`;
   h += `    <span><span class="mt-header-name">${esc(name)}</span>`;
   if (grp) h += `<span class="mt-header-group">${esc(grp)}</span>`;
   h += `</span>\n`;
   h += `    <span class="mt-header-actions">`;
   h += `<a href="${esc(pageurl)}?action=edit&amp;id=${id}">${ICON_PENCIL} ${t('table_edit', lang)}</a>`;
   h += `<a href="${esc(pageurl)}?action=delete&amp;id=${id}">&#10006; ${t('ui_delete', lang)}</a>`;
   h += `</span>\n  </div>\n`;
   h += `  <div class="mt-body">\n`;
   if (steps)    h += `    <span class="mt-label">${t('mt_steps', lang)}</span><span>${nl2br(steps)}</span>\n`;
   if (expected) h += `    <span class="mt-label">${t('mt_expected', lang)}</span><span>${nl2br(expected)}</span>\n`;
   h += `    <span class="mt-label">${t('mt_result', lang)}</span><span class="mt-result-text">${resultLabel(res, lang)}</span>\n`;
   if (notes) h += `    <span class="mt-label">${t('mt_notes', lang)}</span><span>${nl2br(notes)}</span>\n`;
   const metaParts = [];
   if (performed_by) metaParts.push(esc(performed_by));
   if (performed_at) metaParts.push(String(performed_at).slice(0, 10));
   if (metaParts.length)
      h += `    <span class="mt-label">${t('mt_performed', lang)}</span><span class="mt-meta">${metaParts.join(', ')}</span>\n`;
   h += `  </div>\n</div>\n`;
   return h;
}

function renderForm(pageurl, row = {}, lang = 'de') {
   const isNew  = !row.id;
   const action = isNew ? 'create' : 'update';
   const title  = isNew ? t('mt_new', lang) : t('mt_edit', lang);
   const r      = { id:'', name:'', grp:'', steps:'', expected:'', result:'pending', notes:'', performed_by:'', ...row };

   let h = STYLES;
   h += `<div class="mt-form">\n<h3>${title}</h3>\n`;
   h += `<form method="post" action="${esc(pageurl)}">\n`;
   if (!isNew) h += `<input type="hidden" name="id" value="${esc(r.id)}">\n`;
   h += `<input type="hidden" name="action" value="${action}">\n`;
   h += `<table>\n`;
   h += formRow(`${t('ui_col_name', lang)} *`,           `<input type="text" name="name" value="${esc(r.name)}" required>`);
   h += formRow(t('ui_col_group', lang),           `<input type="text" name="grp"  value="${esc(r.grp)}">`);
   h += formRow(t('mt_steps', lang),`<textarea name="steps">${esc(r.steps)}</textarea>`);
   h += formRow(t('mt_expected', lang),         `<textarea name="expected">${esc(r.expected)}</textarea>`);
   h += formRow(t('mt_result', lang), resultSelect(r.result, lang));
   h += formRow(t('mt_notes', lang),      `<textarea name="notes">${esc(r.notes)}</textarea>`);
   h += formRow(t('mt_performed_by', lang), `<input type="text" name="performed_by" value="${esc(r.performed_by)}">`);
   h += `</table>\n`;
   h += `<div class="mt-btns">`;
   h += `<button type="submit" class="btn btn-primary">${t('ui_save', lang)}</button>`;
   h += `<a href="${esc(pageurl)}"><button type="button" class="btn">${t('ui_cancel', lang)}</button></a>`;
   h += `</div>\n</form>\n</div>\n`;
   return h;
}

export default async function ManualTests(ctx, argsStr) {
   const p      = ctx.params ?? {};
   const lang   = ctx.lang ?? 'de';
   const opts   = parseArgs(argsStr ?? '', p);
   const action = p.action ?? 'list';
   const id     = p.id     ?? '';
   const grp    = opts.group ?? p.grp ?? '';
   const pageurl = (ctx.url ?? '').split('?')[0];

   // ── Mutations ────────────────────────────────────────────────────────────

   if (action === 'create') {
      const { name, grp: g, steps, expected, result, notes, performed_by } = p;
      if (name) {
         const performed_at = (result && result !== 'pending') ? 'NOW()' : null;
         try {
            await query(
               `INSERT INTO is_manual_tests (name,grp,steps,expected,result,notes,performed_by,performed_at)
                VALUES ($1,$2,$3,$4,$5,$6,$7,${performed_at ? 'NOW()' : 'NULL'})`,
               [name ?? '', g ?? '', steps ?? '', expected ?? '', result ?? 'pending', notes ?? '', performed_by ?? '']
            );
         } catch (e) {
            return `<div class="error">${t('configadm_saved_failed', lang)}: ${esc(String(e.message))}</div>`;
         }
      }
      return `<script>location.href=${JSON.stringify(pageurl)};</script>`;
   }

   if (action === 'update' && id) {
      const { name, grp: g, steps, expected, result, notes, performed_by } = p;
      const performed_at = (result && result !== 'pending') ? 'NOW()' : null;
      try {
         await query(
            `UPDATE is_manual_tests
             SET name=$1,grp=$2,steps=$3,expected=$4,result=$5,notes=$6,performed_by=$7,
                 performed_at=${performed_at ? 'NOW()' : 'NULL'}
             WHERE id=$8`,
            [name ?? '', g ?? '', steps ?? '', expected ?? '', result ?? 'pending', notes ?? '', performed_by ?? '', id]
         );
      } catch (e) {
         return `<div class="error">${t('configadm_update_failed', lang)}: ${esc(String(e.message))}</div>`;
      }
      return `<script>location.href=${JSON.stringify(pageurl)};</script>`;
   }

   if (action === 'deleteConfirmed' && id) {
      try {
         await query(`DELETE FROM is_manual_tests WHERE id=$1`, [id]);
      } catch (e) {
         return `<div class="error">${t('configadm_delete_failed', lang)}: ${esc(String(e.message))}</div>`;
      }
      return `<script>location.href=${JSON.stringify(pageurl)};</script>`;
   }

   // ── Read-only views ──────────────────────────────────────────────────────

   if (action === 'new') {
      return renderForm(pageurl, {}, lang);
   }

   if (action === 'edit' && id) {
      let rows;
      try {
         rows = await query(
            `SELECT id,name,grp,steps,expected,result,notes,performed_by,performed_at
             FROM is_manual_tests WHERE id=$1`, [id]);
      } catch (e) {
         return `<div class="error">${t('msg_db_error', lang)}: ${esc(String(e.message))}</div>`;
      }
      if (!rows?.length) return `<div class="warning">${t('mt_not_found', lang)}</div>`;
      return renderForm(pageurl, rows[0], lang);
   }

   if (action === 'delete' && id) {
      let rows;
      try { rows = await query(`SELECT name FROM is_manual_tests WHERE id=$1`, [id]); } catch {}
      const name = rows?.[0]?.name ?? '';
      let h = STYLES;
      h += `<div class="mt-del-box">\n`;
      h += `<p>${tf('mt_confirm_delete', lang, { name: `<strong>${esc(name)}</strong>` })}</p>\n`;
      h += `<form method="post" action="${esc(pageurl)}">\n`;
      h += `<input type="hidden" name="action" value="deleteConfirmed">\n`;
      h += `<input type="hidden" name="id" value="${esc(String(id))}">\n`;
      h += `<div class="mt-btns">`;
      h += `<button type="submit" class="btn btn-danger">${t('ui_delete', lang)}</button>`;
      h += `<a href="${esc(pageurl)}"><button type="button" class="btn" style="background:#eee;border:1px solid #bbb;border-radius:2px;padding:4px 16px;cursor:pointer;">${t('ui_cancel', lang)}</button></a>`;
      h += `</div>\n</form>\n</div>\n`;
      return h;
   }

   // ── List (default) ───────────────────────────────────────────────────────

   let rows;
   try {
      rows = await query(
         `SELECT id,name,grp,steps,expected,result,notes,performed_by,performed_at
          FROM is_manual_tests ORDER BY grp,name`);
   } catch (e) {
      return `<div class="error">${t('msg_db_error', lang)}: ${esc(String(e.message))}</div>`;
   }
   rows = rows ?? [];

   const filtered = grp ? rows.filter(r => r.grp === grp) : rows;
   const cntOk   = rows.filter(r => r.result === 'ok').length;
   const cntFail = rows.filter(r => r.result === 'fail').length;
   const cntPend = rows.length - cntOk - cntFail;

   let h = STYLES;
   h += `<div class="mt-toolbar"><a href="${esc(pageurl)}?action=new"><button class="btn btn-primary">&#43; ${t('mt_new', lang)}</button></a></div>\n`;
   h += `<div class="mt-summary">`;
   h += `<span class="mt-badge mt-badge-total">${t('mt_total', lang)}: ${rows.length}</span>`;
   h += `<span class="mt-badge mt-badge-ok">&#10003; ${cntOk}</span>`;
   h += `<span class="mt-badge mt-badge-fail">&#10007; ${cntFail}</span>`;
   h += `<span class="mt-badge mt-badge-pending">&#9711; ${cntPend} ${t('mt_pending', lang)}</span>`;
   h += `</div>\n`;

   if (!filtered.length) {
      h += `<p>${t('mt_none', lang)}</p>`;
      return h;
   }
   for (const row of filtered) h += renderCard(pageurl, row, lang);
   return h;
}
