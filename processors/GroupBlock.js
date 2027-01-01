/**
 * @desc  Renders a content block (minutes list, issues, todos, threads, or comlog) for one or more groups.
 * @args  -type <string>  Block type: minutes|issues|todo|threads|comlog.  -groups <int>  Group ID.  [-kind <string>  Sub-kind filter.]  [-status <string>  Status filter.]  [-h <1-6>  Headline level.]
 * @example  #[GroupBlock -type minutes -groups $(groups) -kind sitzung]#
 */
import { query, queryOne } from '../lib/db.js';
import { parseArgs }       from '../lib/parseArgs.js';
import ComlogLink          from './ComlogLink.js';
import { t }               from '../lib/texts.js';

const esc  = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const escA = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

const TODO_LIST_BASE = '../portal.todolist/_wiki.html';
const todoCols = lang => [['text', 'grpblock_todo_col_text'], ['responsible', 'todo_field_responsible'], ['duedate', 'todo_field_duedate'],
                          ['priority', 'todo_col_priority'], ['status', 'todo_col_status']]
   .map(([col, sym], i) => `col${i + 1}=${col}&colname${i + 1}=${encodeURIComponent(t(sym, lang))}`).join('&');

// Überschrift und Link-Text je Typ: is_texts grpblock_<typ>_headline / grpblock_<typ>_new
const TYPES = new Set(['minutes', 'issues', 'todo', 'threads', 'comlog']);

export default async function GroupBlock(ctx, argsStr) {
   const opts      = parseArgs(argsStr, ctx.params);
   const type      = (opts.type     ?? '').toLowerCase().trim();
   const groupsRaw = (opts.groups   ?? '').trim();
   const kind      = (opts.kind     ?? '').trim();
   const status    = (opts.status   ?? '').trim();
   const hl        = /^[1-6]$/.test(opts.h ?? '') ? opts.h : '4';
   let   limit     = parseInt(opts.limit ?? '50', 10);
   if (isNaN(limit) || limit < 1) limit = 50;
   if (limit > 500) limit = 500;

   if (!TYPES.has(type)) return '';
   const lang = ctx.lang ?? 'de';

   // Use the first (or only) group ID from the parameter
   const groupId = groupsRaw.split(',')[0].trim();
   if (!groupId || !/^\d+$/.test(groupId)) return '';

   const session = ctx.session;
   if (!session?.userid) return '';

   const headline = opts.headline ?? t(`grpblock_${type}_headline`, lang);
   const newLabel = opts.newlabel ?? (type === 'comlog' ? '' : t(`grpblock_${type}_new`, lang));

   const userGroups = session.groups ?? [];
   const isMember   = userGroups.includes(groupId) || userGroups.includes(Number(groupId));
   const glist      = userGroups.filter(g => /^\d+$/.test(String(g))).map(String).join(',') || '0';

   let listHtml    = '';
   let extraHtml   = '';
   let newLinkHtml = '';

   const backto    = encodeURIComponent(ctx.url ?? '');
   const kindParam = kind && kind !== '*' ? `&kind=${encodeURIComponent(kind)}` : '';

   // ── minutes ──────────────────────────────────────────────────────────────
   if (type === 'minutes') {
      const vals = [];
      let kindWhere = '';
      if (kind && kind !== '*') { kindWhere = `AND m.kind = $${vals.length + 1}`; vals.push(kind); }

      const rows = await query(`
         SELECT m.id, m.title, COALESCE(m.meeting_date::text,'') AS meeting_date
         FROM   is_minutes m
         JOIN   is_docs d ON d.path = 'minutes/' || m.id
         WHERE  d.audience = ${groupId}
            AND (d.audience IN (${glist}) OR d.contribute IN (${glist})
              OR d.owner IN (${glist}) OR d.publisher IN (${glist}) OR d.observer IN (${glist}))
         ${kindWhere}
         ORDER  BY m.meeting_date DESC NULLS LAST, m.updated_at DESC NULLS LAST
         LIMIT  ${limit}`, vals);

      if (rows.length) {
         const items = rows.map(r =>
            `<li><a class="doclink" href="${escA('../portal.minutes/view.html')}?id=${encodeURIComponent(String(r.id))}">${esc(r.title)} <span class="minutes-date">${esc(r.meeting_date)}</span></a></li>`
         ).join('\n');
         listHtml = `<ul class="downnavigation">\n${items}\n</ul>\n`;
      }

      if (isMember) {
         const href = `../portal.minutes/view.html?group=${groupId}${kindParam}`;
         newLinkHtml = `<div class="newnavigation"><a href="${escA(href)}">${esc(newLabel)}</a></div>\n`;
      }
   }

   // ── issues ────────────────────────────────────────────────────────────────
   else if (type === 'issues') {
      const vals = [];
      let kindWhere = '';
      if (kind && kind !== '*') { kindWhere = `AND i.kind = $${vals.length + 1}`; vals.push(kind); }

      const rows = await query(`
         SELECT i.id, i.title, i.status
         FROM   is_issues i
         JOIN   is_docs d ON d.path = 'issues/' || i.id
         WHERE  d.audience = ${groupId}
            AND (d.audience IN (${glist}) OR d.contribute IN (${glist})
              OR d.owner IN (${glist}) OR d.publisher IN (${glist}) OR d.observer IN (${glist}))
         ${kindWhere}
         ORDER  BY i.updated_at DESC NULLS LAST
         LIMIT  ${limit}`, vals);

      if (rows.length) {
         const items = rows.map(r => {
            const st = esc(r.status ?? '');
            return `<li><a class="doclink" href="${escA('../portal.issues/view.html')}?id=${encodeURIComponent(String(r.id))}">${esc(r.title)} <span class="status-badge status-${st}">${st}</span></a></li>`;
         }).join('\n');
         listHtml = `<ul class="downnavigation">\n${items}\n</ul>\n`;
      }

      if (isMember) {
         const href = `../portal.issues/_wiki.html?group=${groupId}${kindParam}`;
         newLinkHtml = `<div class="newnavigation"><a href="${escA(href)}">${esc(newLabel)}</a></div>\n`;
      }
   }

   // ── threads ───────────────────────────────────────────────────────────────
   else if (type === 'threads') {
      const vals = [lang];
      const whereParts = [];
      if (kind   && kind   !== '*') { whereParts.push(`t.kind   = $${vals.length + 1}`); vals.push(kind); }
      if (status && status !== '*') { whereParts.push(`t.status = $${vals.length + 1}`); vals.push(status); }

      const rows = await query(`
         SELECT t.threadid, d.title, t.status
         FROM   is_threads t
         JOIN   is_docs d ON d.path = 'works/' || $1 || '/thread.' || t.threadid
         WHERE  d.audience = ${groupId}
            AND (d.audience IN (${glist}) OR d.contribute IN (${glist})
              OR d.owner IN (${glist}) OR d.publisher IN (${glist}) OR d.observer IN (${glist}))
         ${whereParts.length ? `AND ${whereParts.join(' AND ')}` : ''}
         ORDER  BY t.created DESC NULLS LAST
         LIMIT  ${limit}`, vals);

      if (rows.length) {
         const items = rows.map(r => {
            const st = esc(r.status ?? '');
            return `<li><a class="doclink" href="${escA('../portal.threads/view.html')}?id=${encodeURIComponent(String(r.threadid))}">${esc(r.title)} <span class="status-badge status-${st}">${st}</span></a></li>`;
         }).join('\n');
         listHtml = `<ul class="downnavigation">\n${items}\n</ul>\n`;
      }

      if (isMember) {
         const href = `../portal.threads/view.html?group=${groupId}`;
         newLinkHtml = `<div class="newnavigation"><a href="${escA(href)}">${esc(newLabel)}</a></div>\n`;
      }
   }

   // ── todo ──────────────────────────────────────────────────────────────────
   else if (type === 'todo') {
      const qBase = `${TODO_LIST_BASE}?query=ToDo_NachGruppen&groups=${groupId}&${todoCols(lang)}`;
      extraHtml =
         `<div class="downnavigation"><a href="${escA(`${qBase}&status=1,2`)}">${t('grpblock_todo_open', lang)}</a></div>\n` +
         `<div class="downnavigation"><a href="${escA(`${qBase}&status=1,2,8`)}">${t('grpblock_todo_open_done', lang)}</a></div>\n` +
         `<div class="downnavigation"><a href="${escA(`${qBase}&status=9`)}">${t('grpblock_todo_closed', lang)}</a></div>\n`;

      if (isMember) {
         const href = `../portal.todos.edit/_wiki.html?groups=${groupId}&backto=${backto}`;
         newLinkHtml = `<div class="newnavigation"><a href="${escA(href)}">${esc(newLabel)}</a></div>\n`;
      }
   }

   // ── comlog ────────────────────────────────────────────────────────────────
   else if (type === 'comlog') {
      const rows = await query(`
         SELECT cl.id,
                (CASE cl.subject_type
                   WHEN 'person'    THEN (SELECT displayname FROM is_persons    WHERE pid   = cl.subject_id)
                   WHEN 'ou'        THEN (SELECT name        FROM is_ou         WHERE ouid  = cl.subject_id)
                   WHEN 'usergroup' THEN (SELECT nickname    FROM is_usergroups WHERE ugid  = cl.subject_id)
                   WHEN 'peergroup' THEN (SELECT nickname    FROM is_peergroups WHERE pgid  = cl.subject_id)
                   ELSE cl.subject_id::text
                END) AS subject_name,
                COUNT(DISTINCT r.chunk_id)::int AS chunk_count,
                cl.updated_at::text AS updated_at
         FROM   is_comlogs cl
         JOIN   is_docs d ON d.path = 'comlogs/' || cl.id
         LEFT   JOIN is_chunk_refs r ON r.container_type = 'comlogs' AND r.container_id = cl.id
         WHERE  d.publisher = ${groupId}
            AND (d.audience   IN (${glist})
              OR d.contribute IN (${glist})
              OR d.owner      IN (${glist})
              OR d.publisher  IN (${glist})
              OR d.observer   IN (${glist}))
         GROUP  BY cl.id, cl.subject_type, cl.subject_id, cl.updated_at
         ORDER  BY cl.updated_at DESC NULLS LAST
         LIMIT  ${limit}`, []).catch(() => []);

      const href = `../portal.admin.comlogs/_wiki.html?publisher=${groupId}`;
      if (rows.length) {
         const items = rows.map(r => {
            const sname = esc(r.subject_name ?? '?');
            const cc    = Number(r.chunk_count ?? 0);
            const dt    = esc((r.updated_at ?? '').slice(0, 10));
            const id    = encodeURIComponent(String(r.id));
            const ccBadge = cc ? ` <span class="cl-partner-count">${cc}</span>` : '';
            return `<li><a class="doclink" href="${escA('../portal.admin.comlogs/_wiki.html')}?id=${id}">${sname} <span class="minutes-date">${dt}</span>${ccBadge}</a></li>`;
         }).join('\n');
         listHtml = `<ul class="downnavigation">\n${items}\n</ul>\n`;
      }
      if (isMember) {
         newLinkHtml = `<div class="newnavigation"><a href="${escA(href)}">${t('grpblock_comlog_all_new', lang)}</a></div>\n`;
      }
   }

   return `<h${hl}>${esc(headline)}</h${hl}>\n${listHtml}${extraHtml}${newLinkHtml}`;
}
