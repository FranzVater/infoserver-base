/**
 * @desc  Renders a compact list of the most recent threads grouped by the session user's groups.
 * @args  [-groups <string>  Comma-separated group IDs.]  [-kind <string>  Thread kind filter.]  [-limit <int>  Max rows per group.]  [-href <string>  Base href for item links.]
 * @example  #[ThreadsGroupList -groups $(groups) -limit 5]#
 */
import { query }      from '../lib/db.js';
import { parseArgs } from '../lib/parseArgs.js';

const esc  = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const escA = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

export default async function ThreadsGroupList(ctx, argsStr) {
   const opts      = parseArgs(argsStr, ctx.params);
   const groupsArg = opts.groups ?? '';
   const cls       = opts.class  ?? 'threads-group-list';
   const kind      = opts.kind   ?? '';
   const href      = opts.href   ?? '?id=';
   let   limit     = parseInt(opts.limit ?? '50', 10);
   if (isNaN(limit) || limit < 1) limit = 50;
   if (limit > 500) limit = 500;

   const session = ctx.session;
   const groups  = session?.groups ?? [];
   const glist   = groups.filter(g => /^\d+$/.test(g) && BigInt(g) > 0n).join(',') || '0';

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
   if (kind && kind !== '*') { where.push(`t.kind = $${vals.length+1}`); vals.push(kind); }

   const lang = ctx.lang || 'de';
   vals.unshift(lang);
   const numberedWhere = where.map(w => w.replace(/\$(\d+)/g, (_, n) => `$${+n + 1}`));

   const rows = await query(`
      SELECT t.threadid, d.title, t.status
      FROM   is_threads t
      JOIN   is_docs d ON d.path = 'works/' || $1 || '/thread.' || t.threadid
      WHERE  d.audience IN (${inList})
         AND (d.audience IN (${glist}) OR d.contribute IN (${glist})
           OR d.owner IN (${glist}) OR d.publisher IN (${glist}) OR d.observer IN (${glist}))
      ${numberedWhere.length ? `AND ${numberedWhere.join(' AND ')}` : ''}
      ORDER  BY t.created DESC NULLS LAST
      LIMIT  ${limit}`, vals);

   if (!rows.length) return '';
   const backto = ctx.url ? `&backto=${encodeURIComponent(ctx.url)}` : '';
   const items  = rows.map(r => {
      const status = esc(r.status ?? '');
      const idEnc  = encodeURIComponent(String(r.threadid));
      const base   = href.endsWith('=') ? `${href}${idEnc}` : `${href}?id=${idEnc}`;
      const link   = `${base}${backto}`;
      return `<li><a class="doclink" href="${escA(link)}">` +
         `${esc(r.title)} <span class="status-badge status-${status}">${status}</span></a></li>`;
   }).join('\n');
   return `<ul class="${escA(cls)}">\n${items}\n</ul>`;
}
