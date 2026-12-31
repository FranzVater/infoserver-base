/**
 * @desc  Renders a filterable, sortable ToDo list for a group with inline status-toggle and edit/delete actions.
 * @args  [-group <int>  Group ID to show todos for.]  [-col1..col5 <string>  Column field names.]
 * @example  #[TodoList -group $(groups)]#
 */
import { query, queryOne } from '../lib/db.js';
import { parseArgs }       from '../lib/parseArgs.js';
import { t }               from '../lib/texts.js';

const esc    = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const urlEnc = s => encodeURIComponent(String(s ?? ''));

const FLAT_CSS = `<style>
.todo-list-flat-wrap { overflow-x: auto; }
aside.side, .column.right { display: none !important; }
.todo-list-table {
  width: 100%; border-collapse: collapse; min-width: 800px; }
.todo-list-table th {
  text-align: left; padding: 6px 10px; border-bottom: 2px solid var(--border, #ddd);
  font-size: 0.8em; text-transform: uppercase; letter-spacing: .06em;
  color: var(--text-3, #888); font-family: var(--code-font-family, monospace);
  white-space: nowrap; }
.todo-list-table td {
  padding: 7px 10px; border-bottom: 1px solid var(--border, #eee); vertical-align: top; }
.todo-list-table tr:hover td { background: var(--bg, #f8f8f8); }
.todo-list-table .text-mono  { font-family: var(--code-font-family, monospace); }
.todo-list-table .text-muted { color: var(--text-3, #888); }
.todo-list-table a           { color: var(--accent-l, #2e7d56); text-decoration: none; }
.todo-list-table a:hover     { text-decoration: underline; }
.todo-list-empty             { padding: 24px; color: var(--text-3, #888); }
.tl-tags { font-size: 0.85em; color: var(--text-3, #888); }
.tl-tag  { display: inline-block; background: var(--accent-xl, #eef2ee);
            border-radius: 3px; padding: 1px 5px; margin: 1px 2px; white-space: nowrap; }
</style>\n`;

// Parse col1=field&colname1=Label&col2=... from URL params
function colsFromParams(params) {
   const spec = [];
   for (let i = 1; i <= 10; i++) {
      const field = params?.[`col${i}`];
      if (!field) break;
      spec.push({ field, label: params?.[`colname${i}`] ?? field });
   }
   return spec;
}

// Render one cell given a field name; stateSyms/prioSyms may be null (named query resolves them in SQL)
function cellOf(field, r, today, stateSyms, prioSyms) {
   switch (field.toLowerCase()) {
      case 'text':
         return `<td>${esc(r.text ?? '')}</td>`;
      case 'responsible':
         return `<td>${esc(r.person ?? r.responsible ?? '')}</td>`;
      case 'responsible2':
         return `<td>${esc(r.responsible2 ?? '')}</td>`;
      case 'duedate': {
         const v   = String(r.duedate ?? '').slice(0, 10);
         const css = v && v < today ? ' style="color:var(--danger)"' : '';
         return `<td class="text-mono"${css}>${esc(v || '—')}</td>`;
      }
      case 'status':
      case 'state': {
         const v = stateSyms
            ? (stateSyms[String(r.state ?? '')] ?? String(r.state ?? ''))
            : String(r.state ?? '');
         return `<td>${esc(v)}</td>`;
      }
      case 'priority': {
         const v = prioSyms
            ? (prioSyms[String(r.priority ?? '')] ?? String(r.priority ?? ''))
            : String(r.priority ?? '');
         return `<td>${esc(v)}</td>`;
      }
      default:
         return `<td>${esc(String(r[field.toLowerCase()] ?? ''))}</td>`;
   }
}

export default async function TodoList(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const session = ctx.session;

   if (!session?.userid) return `<div class="info">${t('msg_please_login', ctx.lang, 'Bitte anmelden.')}</div>`;

   const groups  = session.groups ?? [];
   const gids    = groups.filter(g => /^\d+$/.test(g) && BigInt(g) > 0n);
   const mygroups = gids.length ? `(${gids.join(',')})` : '(0)';

   const qname    = opts.query  ?? ctx.params?.query  ?? '';
   const stateP   = opts.state  ?? ctx.params?.state  ?? opts.status ?? ctx.params?.status ?? '';
   const userP    = opts.user   ?? ctx.params?.user   ?? '';
   const flatMode = (opts.flat  ?? ctx.params?.flat   ?? '') === '1';
   let   limit    = parseInt(opts.limit ?? ctx.params?.limit ?? '200', 10);
   if (isNaN(limit) || limit < 1) limit = 200;
   if (limit > 1000) limit = 1000;

   const stateNums = stateP.split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s));
   const statusStr = stateNums.length ? `(${stateNums.join(',')})` : '(0,1,2,3,4,5,6,7,8)';

   const today   = new Date().toISOString().slice(0, 10);
   const colSpec = colsFromParams(ctx.params);

   const BACK_URL = ctx.url ?? '/coop/works/de/wikipage/portal.todos/_wiki.html';

   // ── Named query from is_queries ───────────────────────────────────────────
   if (qname) {
      const qrow = await queryOne('SELECT query FROM is_queries WHERE name = $1', [qname]).catch(() => null);
      if (!qrow) return `<div class="error">${t('error_unknown_query', ctx.lang, 'Unbekannte Abfrage')}: ${esc(qname)}</div>`;

      // If ?groups=... is given, restrict to those groups (intersect with user's own groups)
      const groupsParam = (opts.groups ?? ctx.params?.groups ?? '')
         .split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s));
      const effectiveGids = groupsParam.length
         ? groupsParam.filter(g => gids.map(String).includes(String(g)))
         : gids;
      const effectiveGroups = effectiveGids.length ? `(${effectiveGids.join(',')})` : '(0)';

      let sql = qrow.query
         .replace(/\$option\(mygroups\)/g, effectiveGroups)
         .replace(/\$option\(groups\)/g,   effectiveGroups)
         .replace(/\$option\(status\)/g,   statusStr)
         .replace(/\$option\(userid\)/g,   String(session.userid));

      if (userP && /^\d+$/.test(userP))
         sql = sql.replace(/\bORDER\s+BY\b/i,
            `AND (is_todo.responsible = ${userP} OR is_todo.responsible2 = ${userP} OR (is_todo.responsible IS NULL AND is_todo.responsible2 IS NULL)) ORDER BY`);

      if (flatMode)
         sql = sql.replace(/\s+ORDER\s+BY\s+[\s\S]+$/i,
            ' ORDER BY is_todo.priority ASC NULLS LAST, duedate ASC NULLS LAST');

      const rows = await query(sql + ` LIMIT ${limit}`).catch(e => ({ error: e.message }));
      if (rows.error) return `<div class="error">${t('error_db_query', ctx.lang, 'Datenbankfehler')}: ${esc(rows.error)}</div>`;
      if (!rows.length) return `<div class="todo-list-empty">${t('todo_no_items', ctx.lang, 'Keine Aufgaben gefunden.')}</div>`;

      const cols = ['uuid','ownerid','owner','responsible','responsible2','text','date',
                    'duedate','donedate','result','state','observer','issue',
                    'priority','relorder','customer','project','milestone','donetext','editable'];

      // ── Flat mode: single table, sorted by priority + duedate ────────────────
      if (flatMode) {
         // Fetch tags for all rows via secondary query
         const uuids = rows.map(row => {
            const r = typeof row === 'object' && !Array.isArray(row)
               ? row : Object.fromEntries(cols.map((c, i) => [c, row[i]]));
            return r.uuid;
         }).filter(Boolean);
         const tagMap = {};
         if (uuids.length) {
            const tagRows = await query(
               `SELECT t.uuid,
                       array_agg(tg.label ORDER BY tg.sortkey, tg.label)
                          FILTER (WHERE tg.label IS NOT NULL) AS tag_arr
                FROM is_todo t
                LEFT JOIN is_tags tg ON tg.tag_id = ANY(t.tags)
                WHERE t.uuid = ANY($1)
                GROUP BY t.uuid`,
               [uuids]
            ).catch(() => []);
            for (const tr of tagRows) tagMap[tr.uuid] = tr.tag_arr ?? [];
         }

         const hasOwner = colSpec.some(c => c.field.toLowerCase() === 'owner');
         let theadCols;
         if (colSpec.length) {
            theadCols  = (hasOwner ? '' : `<th>${t('todo_col_group', ctx.lang, 'Gruppe')}</th>`)
                       + colSpec.map(c => `<th>${esc(c.label)}</th>`).join('')
                       + `<th>Tags</th><th></th>`;
         } else {
            theadCols = `<th>${t('todo_col_group', ctx.lang, 'Gruppe')}</th>`
                      + `<th>${t('todo_col_task', ctx.lang, 'Aufgabe')}</th>`
                      + `<th>${t('todo_col_responsible', ctx.lang, 'Zuständig')}</th>`
                      + `<th>${t('todo_col_duedate', ctx.lang, 'Fällig')}</th>`
                      + `<th>${t('todo_col_priority', ctx.lang, 'Priorität')}</th>`
                      + `<th>${t('todo_col_status', ctx.lang, 'Status')}</th>`
                      + `<th>Tags</th><th></th>`;
         }
         let out = FLAT_CSS;
         out += `<div class="todo-list-flat-wrap">\n`;
         out += `<table class="todo-list-table"><thead><tr>${theadCols}</tr></thead><tbody>\n`;
         for (const row of rows) {
            const r = typeof row === 'object' && !Array.isArray(row)
               ? row
               : Object.fromEntries(cols.map((c, i) => [c, row[i]]));
            const uuid     = r.uuid ?? '';
            const editCell = uuid
               ? `<a href="/coop/works/de/wikipage/portal.todos.edit/_wiki.html?uuid=${urlEnc(uuid)}&amp;backto=${urlEnc(BACK_URL)}" title="Vollansicht">&#x229E;</a>`
               : '';
            const tagLabels = (tagMap[uuid] ?? []).map(l => `<span class="tl-tag">${esc(l)}</span>`).join(' ');
            out += '<tr>';
            if (colSpec.length) {
               if (!hasOwner) out += `<td class="text-muted">${esc(r.publisher ?? r.owner ?? '')}</td>`;
               out += colSpec.map(c => cellOf(c.field, r, today, null, null)).join('');
            } else {
               const duedate = String(r.duedate ?? '').slice(0, 10);
               const dueCss  = duedate && duedate < today ? ' style="color:var(--danger)"' : '';
               out += `<td class="text-muted">${esc(r.publisher ?? r.owner ?? '')}</td>`;
               out += `<td>${esc(r.text ?? '')}</td>`;
               out += `<td>${esc(r.responsible ?? '')}</td>`;
               out += `<td class="text-mono"${dueCss}>${esc(duedate || '—')}</td>`;
               out += `<td>${esc(r.priority ?? '')}</td>`;
               out += `<td>${esc(r.state ?? '')}</td>`;
            }
            out += `<td class="tl-tags">${tagLabels}</td>`;
            out += `<td>${editCell}</td></tr>\n`;
         }
         out += `</tbody></table>\n</div>\n`;
         return out;
      }

      // ── Grouped mode (default): one table per owner group ────────────────────
      const theadCols = colSpec.length
         ? colSpec.map(c => `<th>${esc(c.label)}</th>`).join('') + '<th></th>'
         : `<th>${t('todo_col_task', ctx.lang, 'Aufgabe')}</th><th>${t('todo_col_responsible', ctx.lang, 'Zuständig')}</th><th>${t('todo_col_duedate', ctx.lang, 'Fällig')}</th><th>${t('todo_col_status', ctx.lang, 'Status')}</th><th>${t('todo_col_priority', ctx.lang, 'Priorität')}</th><th>${t('todo_col_source', ctx.lang, 'Quelle')}</th><th></th>`;

      let out = '';
      let curOwner = null;
      let tableOpen = false;

      for (const row of rows) {
         const r = typeof row === 'object' && !Array.isArray(row)
            ? row
            : Object.fromEntries(cols.map((c, i) => [c, row[i]]));

         const ownerid = String(r.ownerid ?? '');
         if (ownerid !== curOwner) {
            if (tableOpen) out += '</tbody></table>\n';
            curOwner  = ownerid;
            tableOpen = true;
            out += `<h4>${esc(r.publisher ?? r.owner ?? ownerid)}</h4>\n`;
            out += `<table class="todo-list-table"><thead><tr>${theadCols}</tr></thead><tbody>\n`;
         }

         const uuid     = r.uuid ?? '';
         const editCell = uuid
            ? `<a href="/coop/works/de/wikipage/portal.todos.edit/_wiki.html?uuid=${urlEnc(uuid)}&amp;backto=${urlEnc(BACK_URL)}" title="Vollansicht">&#x229E;</a>`
            : '';

         out += '<tr>';
         if (colSpec.length) {
            out += colSpec.map(c => cellOf(c.field, r, today, null, null)).join('');
         } else {
            const duedate = String(r.duedate ?? '').slice(0, 10);
            const overdue = duedate && duedate < today;
            const dueCss  = overdue ? ' style="color:var(--danger)"' : '';
            const issueId = r.issue ?? '';
            const ctxCell = issueId && issueId !== '0'
               ? `<a href="/coop/works/de/wikipage/portal.issues/view.html?id=${urlEnc(String(issueId))}">Issue #${esc(String(issueId).slice(0, 8))}</a>`
               : '<span class="text-muted">—</span>';
            out += `<td>${esc(r.text ?? '')}</td>`;
            out += `<td>${esc(r.responsible ?? '')}</td>`;
            out += `<td class="text-mono"${dueCss}>${esc(duedate || '—')}</td>`;
            out += `<td>${esc(r.state ?? '')}</td>`;
            out += `<td>${esc(r.priority ?? '')}</td>`;
            out += `<td>${ctxCell}</td>`;
         }
         out += `<td>${editCell}</td></tr>\n`;
      }
      if (tableOpen) out += '</tbody></table>\n';
      return out;
   }

   // ── Direktquery ───────────────────────────────────────────────────────────
   const groupP = opts.group ?? ctx.params?.group ?? '';
   const ownerP = opts.owner ?? ctx.params?.owner ?? '';

   let stateClause = 't.state != 9';
   if (stateNums.length === 1) stateClause = `t.state = ${stateNums[0]}`;
   else if (stateNums.length > 1) stateClause = `t.state IN (${stateNums.join(',')})`;

   const extraWhere = [];
   if (groupP && /^\d+$/.test(groupP)) extraWhere.push(`d.owner = ${groupP}`);
   if (ownerP && /^\d+$/.test(ownerP)) extraWhere.push(`t.owner = ${ownerP}`);
   if (userP  && /^\d+$/.test(userP))  extraWhere.push(`(t.responsible = ${userP} OR t.responsible2 = ${userP} OR (t.responsible IS NULL AND t.responsible2 IS NULL))`);
   if (gids.length) extraWhere.push(`(d.audience IN (${gids.join(',')}) OR d.contribute IN (${gids.join(',')}) OR d.owner IN (${gids.join(',')}) OR d.publisher IN (${gids.join(',')}) OR d.observer IN (${gids.join(',')}))`);

   const extraSQL = extraWhere.length ? 'AND ' + extraWhere.join(' AND ') : '';

   const directOrder = flatMode
      ? `t.priority ASC NULLS LAST, t.duedate ASC NULLS LAST`
      : `cr.container_type NULLS LAST, cr.container_id NULLS LAST, t.duedate NULLS LAST, t.state, t.text`;

   const rows = await query(`
      SELECT t.uuid, t.text,
             COALESCE(t.duedate::text, '')  AS duedate,
             t.state, t.priority,
             COALESCE(p.displayname, t.responsible::text, '') AS person,
             cr.container_type, cr.container_id,
             COALESCE(i.title, m.title,
                CASE cl.subject_type
                   WHEN 'person'    THEN (SELECT displayname FROM is_persons    WHERE pid  = cl.subject_id)
                   WHEN 'ou'        THEN (SELECT name        FROM is_ou         WHERE ouid = cl.subject_id)
                   WHEN 'usergroup' THEN (SELECT nickname    FROM is_usergroups WHERE ugid = cl.subject_id)
                   WHEN 'peergroup' THEN (SELECT nickname    FROM is_peergroups WHERE pgid = cl.subject_id)
                   ELSE NULL
                END, '') AS container_title,
             (SELECT array_agg(tg.label ORDER BY tg.sortkey, tg.label)
                     FILTER (WHERE tg.label IS NOT NULL)
              FROM is_tags tg WHERE tg.tag_id = ANY(t.tags)) AS tag_arr
      FROM   is_todo t
      LEFT JOIN is_chunk_refs cr ON cr.chunk_id = t.chunk_id
      LEFT JOIN is_docs d        ON d.path = cr.container_type || '/' || cr.container_id
      LEFT JOIN is_issues  i     ON cr.container_type = 'issues'  AND i.id = cr.container_id
      LEFT JOIN is_minutes m     ON cr.container_type = 'minutes' AND m.id = cr.container_id
      LEFT JOIN is_comlogs cl    ON cr.container_type = 'comlogs' AND cl.id = cr.container_id
      LEFT JOIN is_persons p     ON p.pid = t.responsible
      WHERE  ${stateClause} ${extraSQL}
      ORDER  BY ${directOrder}
      LIMIT  ${limit}`).catch(e => ({ error: e.message }));

   if (rows.error) return `<div class="error">${t('error_db_query', ctx.lang, 'Datenbankfehler')}: ${esc(rows.error)}</div>`;
   if (!rows.length) return `<div class="todo-list-empty">${t('todo_no_items', ctx.lang, 'Keine Aufgaben gefunden.')}</div>`;

   const stateSyms = Object.fromEntries(
      (await query(`SELECT numvalue, text FROM is_symbols WHERE realm='todo' AND symbol='state'`).catch(() => []))
      .map(r => [String(r.numvalue), r.text]));
   const prioSyms = Object.fromEntries(
      (await query(`SELECT numvalue, text FROM is_symbols WHERE realm='todo' AND symbol='priority'`).catch(() => []))
      .map(r => [String(r.numvalue), r.text]));

   // ── Flat mode: single ungrouped table ─────────────────────────────────────
   if (flatMode) {
      const theadCols = colSpec.length
         ? colSpec.map(c => `<th>${esc(c.label)}</th>`).join('') + `<th>Tags</th><th></th>`
         : `<th>${t('todo_col_task', ctx.lang, 'Aufgabe')}</th>`
           + `<th>${t('todo_col_responsible', ctx.lang, 'Zuständig')}</th>`
           + `<th>${t('todo_col_duedate', ctx.lang, 'Fällig')}</th>`
           + `<th>${t('todo_col_priority', ctx.lang, 'Priorität')}</th>`
           + `<th>${t('todo_col_status', ctx.lang, 'Status')}</th>`
           + `<th>Tags</th><th></th>`;
      let out = FLAT_CSS;
      out += `<div class="todo-list-flat-wrap">\n`;
      out += `<table class="todo-list-table"><thead><tr>${theadCols}</tr></thead><tbody>\n`;
      for (const r of rows) {
         const uuid      = r.uuid ?? '';
         const viewCell  = uuid
            ? `<a href="/coop/works/de/wikipage/portal.todos.edit/_wiki.html?uuid=${urlEnc(uuid)}&amp;backto=${urlEnc(BACK_URL)}" title="Vollansicht">&#x229E;</a>`
            : '';
         const tagLabels = (r.tag_arr ?? []).map(l => `<span class="tl-tag">${esc(l)}</span>`).join(' ');
         out += '<tr>';
         if (colSpec.length) {
            out += colSpec.map(c => cellOf(c.field, r, today, stateSyms, prioSyms)).join('');
         } else {
            const duedate = String(r.duedate ?? '').slice(0, 10);
            const dueCss  = duedate && duedate < today ? ' style="color:var(--danger)"' : '';
            out += `<td>${esc(r.text ?? '')}</td>`;
            out += `<td>${esc(r.person ?? '')}</td>`;
            out += `<td class="text-mono"${dueCss}>${esc(duedate || '—')}</td>`;
            out += `<td>${esc(prioSyms[String(r.priority ?? '')] ?? '')}</td>`;
            out += `<td>${esc(stateSyms[String(r.state ?? '')] ?? '')}</td>`;
         }
         out += `<td class="tl-tags">${tagLabels}</td>`;
         out += `<td>${viewCell}</td></tr>\n`;
      }
      out += `</tbody></table>\n</div>\n`;
      return out;
   }

   // ── Grouped mode (default): one table per container ───────────────────────
   const theadCols = colSpec.length
      ? colSpec.map(c => `<th>${esc(c.label)}</th>`).join('') + '<th></th>'
      : `<th>${t('todo_col_task', ctx.lang, 'Aufgabe')}</th><th>${t('todo_col_responsible', ctx.lang, 'Zuständig')}</th><th>${t('todo_col_duedate', ctx.lang, 'Fällig')}</th><th>${t('todo_col_status', ctx.lang, 'Status')}</th><th>${t('todo_col_priority', ctx.lang, 'Priorität')}</th><th></th>`;

   let out = '';
   let curKey = null;
   let tableOpen = false;

   for (const r of rows) {
      const key = r.container_type ? `${r.container_type}/${r.container_id}` : '';
      if (key !== curKey) {
         if (tableOpen) out += '</tbody></table>\n';
         curKey    = key;
         tableOpen = true;

         let header = t('todo_group_standalone2', ctx.lang, 'Eigenständige Aufgaben');
         if (r.container_type === 'issues') {
            const url = `/coop/works/de/wikipage/portal.issues/view.html?id=${urlEnc(r.container_id)}`;
            header = `${t('todo_ctx_issue', ctx.lang, 'Issue')}: <a href="${url}">${esc(r.container_title || r.container_id)}</a>`;
         } else if (r.container_type === 'minutes') {
            const url = `/coop/works/de/wikipage/portal.minutes/view.html?id=${urlEnc(r.container_id)}`;
            header = `${t('todo_ctx_minutes', ctx.lang, 'Protokoll')}: <a href="${url}">${esc(r.container_title || r.container_id)}</a>`;
         } else if (r.container_type === 'comlogs') {
            const url = `/coop/works/de/wikipage/portal.admin.comlogs/_wiki.html?id=${urlEnc(r.container_id)}`;
            header = `${t('todo_ctx_comlog', ctx.lang, 'Comlog')}: <a href="${url}">${esc(r.container_title || r.container_id)}</a>`;
         }
         out += `<h4 class="todo-group-header">${header}</h4>\n`;
         out += `<table class="todo-list-table"><thead><tr>${theadCols}</tr></thead><tbody>\n`;
      }

      const uuid     = r.uuid ?? '';
      const viewCell = uuid
         ? `<a href="/coop/works/de/wikipage/portal.todos.edit/_wiki.html?uuid=${urlEnc(uuid)}&amp;backto=${urlEnc(BACK_URL)}" title="Vollansicht">&#x229E;</a>`
         : '';

      out += '<tr>';
      if (colSpec.length) {
         out += colSpec.map(c => cellOf(c.field, r, today, stateSyms, prioSyms)).join('');
      } else {
         const duedate   = String(r.duedate ?? '').slice(0, 10);
         const overdue   = duedate && duedate < today;
         const dueCss    = overdue ? ' style="color:var(--danger)"' : '';
         const stateName = stateSyms[String(r.state ?? '')] ?? String(r.state ?? '');
         const prioName  = prioSyms[String(r.priority ?? '')] ?? '';
         out += `<td>${esc(r.text ?? '')}</td>`;
         out += `<td>${esc(r.person ?? '')}</td>`;
         out += `<td class="text-mono"${dueCss}>${esc(duedate || '—')}</td>`;
         out += `<td>${esc(stateName)}</td>`;
         out += `<td>${esc(prioName)}</td>`;
      }
      out += `<td>${viewCell}</td></tr>\n`;
   }
   if (tableOpen) out += '</tbody></table>\n';
   return out;
}
