/**
 * @desc  Renders a compact list of the most recent minutes grouped by the session user's groups.
 * @args  [-groups <string>  Comma-separated group IDs.]  [-kind <string>  Minutes kind filter.]  [-limit <int>  Max rows per group.]  [-href <string>  Base href for item links.]
 * @example  #[MinutesGroupList -groups $(groups) -kind sitzung -limit 5]#
 */
import { query }       from '../lib/db.js';
import { parseArgs }  from '../lib/parseArgs.js';

const esc  = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const escA = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

export default async function MinutesGroupList(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const groupsArg = opts.groups ?? '';
   const cls     = opts.class ?? 'minutes-group-list';
   const kind    = opts.kind  ?? '';
   const href    = opts.href  ?? '?id=';
   let   limit   = parseInt(opts.limit ?? '50', 10);
   if (isNaN(limit) || limit < 1) limit = 50;
   if (limit > 500) limit = 500;

   const session = ctx.session;
   const groups  = session?.groups ?? [];
   const glist   = groups.filter(g => /^\d+$/.test(g) && BigInt(g) > 0n).join(',') || '0';

   // Parse -groups: comma-separated IDs (or "mine" → session groups)
   let groupIds = [];
   if (groupsArg === 'mine') {
      groupIds = groups.filter(g => /^\d+$/.test(g));
   } else {
      groupIds = groupsArg.split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s));
   }
   if (!groupIds.length) return '';

   const inList = groupIds.join(',');

   const where = [];
   const vals  = [];
   if (kind && kind !== '*') { where.push(`m.kind = $${vals.length+1}`); vals.push(kind); }

   const rows = await query(`
      SELECT m.id, m.title, COALESCE(m.meeting_date::text,'') AS meeting_date
      FROM   is_minutes m
      JOIN   is_docs d ON d.path = 'minutes/' || m.id
      WHERE  d.audience IN (${inList})
         AND (d.audience IN (${glist}) OR d.contribute IN (${glist})
           OR d.owner IN (${glist}) OR d.publisher IN (${glist}) OR d.observer IN (${glist}))
      ${where.length ? `AND ${where.join(' AND ')}` : ''}
      ORDER  BY m.meeting_date DESC NULLS LAST, m.updated_at DESC NULLS LAST
      LIMIT  ${limit}`, vals);

   if (!rows.length) return '';
   const sep    = href.includes('?') ? '&' : '?';
   const backto = ctx.url ? `&backto=${encodeURIComponent(ctx.url)}` : '';
   const items  = rows.map(r =>
      `<li><a class="doclink" href="${escA(href)}${sep}id=${encodeURIComponent(String(r.id))}${backto}">` +
      `${esc(r.title)} <span class="minutes-date">${esc(r.meeting_date)}</span></a></li>`
   ).join('\n');
   return `<ul class="${escA(cls)}">\n${items}\n</ul>`;
}
