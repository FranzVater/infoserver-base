/**
 * @desc  Renders a table of minutes accessible to the session user with optional group and kind filtering.
 * @args  [-group <int>  Filter by audience group.]  [-kind <string>  Filter by minutes kind.]
 * @example  #[MinutesList -group $(groups) -kind sitzung]#
 */
import { query }       from '../lib/db.js';
import { parseArgs }  from '../lib/parseArgs.js';

const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

export default async function MinutesList(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const group   = opts.group ?? ctx.params?.group ?? '';
   const kind    = opts.kind  ?? ctx.params?.kind  ?? '';
   const session = ctx.session;
   const groups  = session?.groups ?? [];
   const glist   = groups.filter(g => /^\d+$/.test(g) && BigInt(g) > 0n).join(',') || '0';

   const where = [];
   const vals  = [];
   if (kind && kind !== '*') { where.push(`m.kind = $${vals.length+1}`); vals.push(kind); }
   if (group && /^\d+$/.test(group)) { where.push(`d.audience = $${vals.length+1}`); vals.push(group); }

   const rows = await query(`
      SELECT m.id, m.title, COALESCE(m.meeting_date::text,'') AS meeting_date,
             COUNT(r.chunk_id)::int AS chunk_count
      FROM   is_minutes m
      JOIN   is_docs d ON d.path = 'minutes/' || m.id
      LEFT   JOIN is_chunk_refs r ON r.container_type = 'minutes' AND r.container_id = m.id
      WHERE  (d.audience IN (${glist}) OR d.contribute IN (${glist})
           OR d.owner IN (${glist}) OR d.publisher IN (${glist}) OR d.observer IN (${glist}))
      ${where.length ? `AND ${where.join(' AND ')}` : ''}
      GROUP  BY m.id, m.title, m.meeting_date, m.updated_at
      ORDER  BY m.meeting_date DESC NULLS LAST, m.updated_at DESC NULLS LAST
      LIMIT  200`, vals);

   return rows.map(r => {
      const cnt = Number(r.chunk_count ?? 0);
      return `<div class="mnav" data-id="${esc(String(r.id))}">` +
         `<span class="ntitle">${esc(r.title)}</span>` +
         `<span class="nmeta">${esc(r.meeting_date)} &middot; ${cnt} Punkte</span>` +
         `</div>`;
   }).join('\n');
}
