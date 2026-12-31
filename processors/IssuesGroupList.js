/**
 * @desc  Renders a compact list of the most recent issues grouped by the session user's groups.
 * @args  [-groups <string>  Comma-separated group IDs to filter (defaults to session groups).]  [-kind <string>  Issue kind filter.]  [-limit <int>  Max rows per group.]  [-href <string>  Base href for item links.]
 * @example  #[IssuesGroupList -groups $(groups) -kind issue -limit 5]#
 */
import { query }      from '../lib/db.js';
import { parseArgs } from '../lib/parseArgs.js';

const esc  = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const escA = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

export default async function IssuesGroupList(ctx, argsStr) {
   const opts      = parseArgs(argsStr, ctx.params);
   const groupsArg = opts.groups ?? '';
   const cls       = opts.class  ?? 'issues-group-list';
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
   if (kind && kind !== '*') { where.push(`i.kind = $${vals.length+1}`); vals.push(kind); }

   const rows = await query(`
      SELECT i.id, i.title, i.status,
             (COALESCE(d.contribute,0) IN (${glist})
              OR COALESCE(d.owner,0)      IN (${glist})
              OR COALESCE(d.publisher,0)  IN (${glist})) AS writable
      FROM   is_issues i
      JOIN   is_docs d ON d.path = 'issues/' || i.id
      WHERE  d.audience IN (${inList})
         AND (d.audience IN (${glist}) OR d.contribute IN (${glist})
           OR d.owner IN (${glist}) OR d.publisher IN (${glist}) OR d.observer IN (${glist}))
      ${where.length ? `AND ${where.join(' AND ')}` : ''}
      ORDER  BY i.updated_at DESC NULLS LAST
      LIMIT  ${limit}`, vals);

   if (!rows.length) return '';

   // Read-only href: replace _wiki.html with view.html
   const hrefRo = href.replace('_wiki.html', 'view.html');
   const backto  = ctx.url ? `&backto=${encodeURIComponent(ctx.url)}` : '';

   const items = rows.map(r => {
      const status   = esc(r.status ?? '');
      const idEnc    = encodeURIComponent(String(r.id));
      const hrefBase = r.writable ? href : hrefRo;
      const base     = hrefBase.endsWith('=') ? `${hrefBase}${idEnc}` : `${hrefBase}?id=${idEnc}`;
      const link     = `${base}${backto}`;
      return `<li><a class="doclink" href="${escA(link)}">` +
         `${esc(r.title)} <span class="status-badge status-${status}">${status}</span></a></li>`;
   }).join('\n');
   return `<ul class="${escA(cls)}">\n${items}\n</ul>`;
}
