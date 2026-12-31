/**
 * @desc  Renders a table of issues accessible to the session user with optional group and kind filtering.
 * @args  [-group <int>  Filter by audience group.]  [-kind <string>  Filter by issue kind.]
 * @example  #[IssuesList -group $(groups) -kind issue]#
 */
import { query }      from '../lib/db.js';
import { parseArgs } from '../lib/parseArgs.js';

const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

export default async function IssuesList(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const group   = opts.group ?? ctx.params?.group ?? '';
   const kind    = opts.kind  ?? ctx.params?.kind  ?? '';
   const session = ctx.session;
   const groups  = session?.groups ?? [];
   const glist   = groups.filter(g => /^\d+$/.test(g) && BigInt(g) > 0n).join(',') || '0';

   const where = [];
   const vals  = [];
   if (kind && kind !== '*') { where.push(`i.kind = $${vals.length+1}`); vals.push(kind); }
   if (group && /^\d+$/.test(group)) { where.push(`d.audience = $${vals.length+1}`); vals.push(group); }

   const rows = await query(`
      SELECT i.id, i.title, i.status,
             COUNT(t.id) FILTER (WHERE t.state = 0)::int AS open_todo_count
      FROM   is_issues i
      JOIN   is_docs d ON d.path = 'issues/' || i.id
      LEFT   JOIN is_chunk_refs r ON r.container_type = 'issues' AND r.container_id = i.id
      LEFT   JOIN is_todo t ON t.chunk_id = r.chunk_id
      WHERE  (d.audience IN (${glist}) OR d.contribute IN (${glist})
           OR d.owner IN (${glist}) OR d.publisher IN (${glist}) OR d.observer IN (${glist}))
      ${where.length ? `AND ${where.join(' AND ')}` : ''}
      GROUP  BY i.id, i.title, i.status, i.updated_at
      ORDER  BY i.updated_at DESC NULLS LAST
      LIMIT  200`, vals);

   return rows.map(r => {
      const status   = esc(r.status ?? '');
      const openCnt  = Number(r.open_todo_count ?? 0);
      const todoBadge = openCnt > 0
         ? `<span style="background:#d9534f;color:#fff;border-radius:3px;padding:0 4px;font-size:.8em;margin-left:4px">${openCnt}</span>`
         : '';
      return `<div class="mnav" data-id="${esc(String(r.id))}">` +
         `<span class="ntitle">${esc(r.title)}</span>` +
         `<span class="nmeta"><span class="status-badge status-${status}">${status}</span>${todoBadge}</span>` +
         `</div>`;
   }).join('\n');
}
