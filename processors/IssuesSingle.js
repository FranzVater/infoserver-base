/**
 * @desc  Renders the full detail view of a single issue with comments and edit actions.
 * @args  [-id <int>  Issue ID to display.]
 * @example  #[IssuesSingle -id $(id)]#
 */
import { readdir }         from 'node:fs/promises';
import path                from 'node:path';
import { query, queryOne } from '../lib/db.js';
import { checkAccess }     from '../lib/session.js';
import { parseArgs }       from '../lib/parseArgs.js';
import { config }          from '../lib/config.js';
import { ICON_PENCIL }     from '../lib/formHelper.js';
import { t, tf }               from '../lib/texts.js';

const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

function renderText(text) {
   const t = String(text ?? '').trim();
   if (!t) return '';
   if (t.startsWith('<')) return t;
   return '<p>' + t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>\n') + '</p>';
}

function fmtDt(dt) {
   const s = String(dt ?? '').slice(0, 16).replace('T', ' ').trimEnd();
   return s;
}

// Anhänge liegen als Dateien unter workbase/de/issue_chunk.<chunkId>/ ab
// (kein eigenes DB-Schema, siehe lib/ajax/issues.js). Verzeichnis fehlt
// einfach, wenn noch nichts hochgeladen wurde.
async function listChunkFiles(chunkId) {
   const dir = path.join(config.workbase, 'de', `issue_chunk.${chunkId}`);
   try {
      const entries = await readdir(dir, { withFileTypes: true });
      return entries.filter(e => e.isFile() && !e.name.startsWith('.')).map(e => e.name).sort();
   } catch {
      return [];
   }
}

export default async function IssuesSingle(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const session = ctx.session;
   const lang    = ctx.lang ?? 'de';

   let iid = opts.id ?? ctx.params?.id ?? '';
   iid = String(iid).trim();
   if (!iid) return '';
   if (!/^[A-Za-z0-9_-]+$/.test(iid)) return `<div class="error">${t('issue_bad_id', lang)}</div>`;

   const perm     = await checkAccess(`issues/${iid}`, session);
   if (perm === 'nosession' || perm === 'nopermission' || (typeof perm === 'number' && perm === 0)) {
      return `<div class="error">${t('issue_no_access', lang)}</div>`;
   }
   const writable = typeof perm === 'number' && (perm & 6);

   const meta = await queryOne(`
      SELECT COALESCE(i.title,        '(Ohne Titel)') AS title,
             COALESCE(i.kind,         'issue')         AS kind,
             COALESCE(i.status,       'open')          AS status,
             i.locked,
             COALESCE(i.intro,        '')              AS intro,
             COALESCE(i.footer_title, '')              AS footer_title,
             COALESCE(i.footer_text,  '')              AS footer_text,
             COALESCE(i.created_at::text, '')          AS created_at
      FROM   is_issues i WHERE i.id = $1`, [iid]).catch(() => null);

   if (!meta) return `<div class="error">${t('issue_not_found', lang)}</div>`;

   const chunks = await query(`
      SELECT c.id, COALESCE(c.title,'') AS title,
             COALESCE(c.text,'')  AS text,
             COALESCE(c.created_at::text,'') AS created_at,
             r.sort_order
      FROM   is_chunk_refs r
      JOIN   is_chunks c ON c.id = r.chunk_id
      WHERE  r.container_type = 'issues' AND r.container_id = $1
      ORDER  BY r.sort_order`, [iid]).catch(() => []);

   const chunkIds = chunks.map(r => r.id).filter(id => /^[A-Za-z0-9_-]+$/.test(String(id)));

   const todosByChunk = {};
   const apptsByChunk = {};

   if (chunkIds.length) {
      const cidList = chunkIds.map(id => `'${String(id).replace(/'/g,"''")}'`).join(',');

      const todoRows = await query(`
         SELECT t.chunk_id,
                COALESCE(t.text, '')                                             AS task,
                COALESCE(tp.displayname, COALESCE(t.responsible::text, ''))      AS person,
                COALESCE(t.duedate::text, '')                                    AS due,
                t.state,
                COALESCE(t.donedate::text, '')                                   AS donedate
         FROM   is_todo t
         LEFT   JOIN is_persons tp ON tp.pid = t.responsible
         WHERE  t.chunk_id IN (${cidList})
         ORDER  BY t.relorder NULLS LAST, t.duedate NULLS LAST`).catch(() => []);

      for (const r of todoRows) {
         const cid = String(r.chunk_id);
         (todosByChunk[cid] ??= []).push(r);
      }

      const apptRows = await query(`
         SELECT a.chunk_id,
                COALESCE(a.title,'')           AS title,
                COALESCE(a.relation,'')        AS relation,
                COALESCE(a.appt_dt::text,'')   AS dt
         FROM   is_appointments a
         WHERE  a.chunk_id IN (${cidList})
         ORDER  BY a.appt_dt NULLS LAST`).catch(() => []);

      for (const r of apptRows) {
         const cid = String(r.chunk_id);
         (apptsByChunk[cid] ??= []).push(r);
      }
   }

   const filesByChunk = {};
   if (chunkIds.length) {
      const fileLists = await Promise.all(chunkIds.map(id => listChunkFiles(id)));
      chunkIds.forEach((id, i) => { filesByChunk[String(id)] = fileLists[i]; });
   }

   // Collect all open todos across all chunks
   const allOpenTodos = [];
   for (const chunk of chunks) {
      const cid  = String(chunk.id);
      const todos = todosByChunk[cid] ?? [];
      for (const t of todos) {
         if (Number(t.state ?? 0) < 8) {
            allOpenTodos.push({ task: t.task, person: t.person, due: t.due, chunkTitle: chunk.title });
         }
      }
   }

   // ── Build HTML ──────────────────────────────────────────────────
   const parts = [];

   const status  = esc(meta.status ?? '');
   const title   = esc(meta.title  ?? '');
   const kind    = esc(meta.kind   ?? '');
   const locked  = meta.locked === true || meta.locked === 't' || meta.locked === 1;
   const createdAt = String(meta.created_at ?? '').slice(0, 10);

   const editUrl = `_wiki.html?id=${encodeURIComponent(iid)}`;

   // Back URL: explicit ?backto= param (must be same-origin absolute path) > client-side referrer fallback
   const rawBack = String(ctx.params?.backto ?? '').trim();
   const backUrl = (rawBack && /^\//.test(rawBack)) ? rawBack : '_wiki.html';

   parts.push('<div class="iv-toolbar">');
   parts.push(`  <a href="${backUrl}" class="btn btn-sm" id="iv-back-link">&#8592; ${t('issue_back_to_list', lang)}</a>`);
   // If no explicit backto was given, try to update the link client-side from document.referrer
   if (backUrl === '_wiki.html') {
      parts.push(
         `  <script>(function(){` +
         `var a=document.getElementById('iv-back-link');if(!a)return;` +
         `var def=new URL('_wiki.html',location).href;if(a.href!==def)return;` +
         `var r=document.referrer;if(!r)return;` +
         `try{var u=new URL(r);if(u.origin===location.origin&&u.href!==location.href)a.href=r;}catch(e){}` +
         `})();<\/script>`
      );
   }
   if (writable && !locked) {
      parts.push(`  <a href="${editUrl}" class="btn btn-sm">${ICON_PENCIL} ${t('table_edit', lang)}</a>`);
   }
   parts.push('  <button onclick="window.print()" class="btn btn-sm">&#128424; Drucken</button>');
   parts.push('</div>');

   parts.push('<div class="is-view">');
   parts.push('<div class="is-header">');
   parts.push('  <div class="p-label">Issue</div>');
   parts.push(`  <div class="p-title">${title}</div>`);
   parts.push('  <div class="is-meta-row">');
   parts.push(`    <span class="status-badge status-${status}">${status}</span>`);
   if (locked) parts.push('    <span class="is-locked-badge">&#128274; gesperrt</span>');
   if (kind && kind !== 'issue') parts.push(`    <span class="is-kind">${kind}</span>`);
   if (createdAt) parts.push(`    <span class="is-created">${esc(tf('issue_created', lang, { date: createdAt }))}</span>`);
   parts.push('  </div>');
   parts.push('</div>');

   if (String(meta.intro ?? '').trim()) {
      parts.push('<div class="p-intro"><div class="md-out">' + renderText(meta.intro) + '</div></div>');
   }

   if (allOpenTodos.length) {
      parts.push(`<div class="is-open-todos">`);
      parts.push(`  <div class="is-open-todos-title">${tf('issue_open_todos', lang, { n: allOpenTodos.length })}</div>`);
      for (const td of allOpenTodos) {
         parts.push('  <div class="p-todo-row">' +
            '<div class="p-todo-box"></div>' +
            `<span class="p-todo-task">${esc(td.task)}</span>` +
            (td.person ? `<span class="p-todo-who">${esc(td.person)}</span>` : '') +
            (td.due    ? `<span class="p-todo-due">${esc(td.due)}</span>` : '') +
            (td.chunkTitle ? `<span class="p-todo-chunk">${esc(td.chunkTitle)}</span>` : '') +
            '</div>');
      }
      parts.push('</div>');
   }

   if (chunks.length) {
      const n = chunks.length;
      parts.push('<div class="is-timeline">');
      chunks.forEach((chunk, idx) => {
         const cid      = String(chunk.id);
         const isLatest = (idx === n - 1);
         const dotCls   = isLatest ? 'is-dot latest' : 'is-dot';
         const chTodos  = todosByChunk[cid] ?? [];
         const chAppts  = apptsByChunk[cid] ?? [];
         const chFiles  = filesByChunk[cid] ?? [];
         const cdt      = String(chunk.created_at ?? '').slice(0, 10);

         parts.push('<div class="is-entry">');
         parts.push(`  <div class="${dotCls}"></div>`);
         parts.push('  <div class="is-card">');
         parts.push('    <div class="is-card-head">');
         parts.push(`      <span class="is-num">${idx + 1}.</span>`);
         if (chunk.title) parts.push(`      <span class="is-card-title">${esc(chunk.title)}</span>`);
         if (cdt)         parts.push(`      <span class="is-card-date">${esc(cdt)}</span>`);
         parts.push('    </div>');

         if (String(chunk.text ?? '').trim()) {
            parts.push('    <div class="is-card-body"><div class="md-out">' + renderText(chunk.text) + '</div></div>');
         }

         if (chTodos.length) {
            parts.push('    <div class="p-todos">');
            parts.push('      <div class="p-todos-title">ToDos</div>');
            for (const t of chTodos) {
               const state   = Number(t.state ?? 0);
               const doneCls = state >= 8 ? ' done' : '';
               const check   = state >= 8 ? '<div class="p-todo-box checked">&#x2713;</div>' : '<div class="p-todo-box"></div>';
               parts.push(`      <div class="p-todo-row${doneCls}">` +
                  check +
                  `<span class="p-todo-task">${esc(t.task)}</span>` +
                  (t.person ? `<span class="p-todo-who">${esc(t.person)}</span>` : '') +
                  (t.due    ? `<span class="p-todo-due">${esc(t.due)}</span>` : '') +
                  '</div>');
            }
            parts.push('    </div>');
         }

         if (chAppts.length) {
            parts.push('    <div class="p-appts">');
            parts.push(`      <div class="p-appts-title">${t('issue_appointments', lang)}</div>`);
            for (const a of chAppts) {
               parts.push('      <div class="p-appt-row">' +
                  `<span class="p-appt-title">${esc(a.title)}</span>` +
                  (a.relation ? `<span class="p-appt-type pill pill-appt">${esc(a.relation)}</span>` : '') +
                  (a.dt       ? `<span class="p-appt-dt">${esc(fmtDt(a.dt))}</span>` : '') +
                  '</div>');
            }
            parts.push('    </div>');
         }

         if (chFiles.length) {
            parts.push('    <div class="p-files">');
            parts.push(`      <div class="p-files-title">${t('issue_files', lang)}</div>`);
            for (const name of chFiles) {
               const url = `/ajax/v1.0/issues/dl/${encodeURIComponent(iid)}/${encodeURIComponent(cid)}/${encodeURIComponent(name)}`;
               parts.push(`      <a class="p-file-row" href="${esc(url)}" target="_blank">${esc(name)}</a>`);
            }
            parts.push('    </div>');
         }

         parts.push('  </div>');
         parts.push('</div>');
      });
      parts.push('</div>');
   } else {
      parts.push('<div class="p-empty" style="padding:20px 0;color:var(--text-3);font-style:italic">' + t('issue_no_entries', lang) + '</div>');
   }

   if (String(meta.footer_title ?? '').trim() || String(meta.footer_text ?? '').trim()) {
      parts.push('<div class="p-footer">');
      if (meta.footer_title) parts.push(`  <div class="p-footer-title">${esc(meta.footer_title)}</div>`);
      if (String(meta.footer_text ?? '').trim()) {
         parts.push('  <div class="md-out">' + renderText(meta.footer_text) + '</div>');
      }
      parts.push('</div>');
   }

   parts.push('</div>');
   return parts.join('\n');
}
