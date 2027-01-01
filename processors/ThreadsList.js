/**
 * @desc  Renders a table of threads accessible to the session user with optional group and kind filtering.
 * @args  [-group <int>  Filter by audience group.]  [-kind <string>  Filter by thread kind.]
 * @example  #[ThreadsList -group $(groups)]#
 */
import { query }      from '../lib/db.js';
import { parseArgs } from '../lib/parseArgs.js';
import { tf }               from '../lib/texts.js';

const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

export default async function ThreadsList(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const group   = opts.group ?? ctx.params?.group ?? '';
   const kind    = opts.kind  ?? ctx.params?.kind  ?? '';
   const session = ctx.session;
   const groups  = session?.groups ?? [];
   const glist   = groups.filter(g => /^\d+$/.test(g) && BigInt(g) > 0n).join(',') || '0';

   const where = [];
   const vals  = [];
   if (kind && kind !== '*') { where.push(`t.kind = $${vals.length+1}`); vals.push(kind); }
   if (group && /^\d+$/.test(group)) { where.push(`d.audience = $${vals.length+1}`); vals.push(group); }

   const lang = ctx.lang || 'de';
   vals.unshift(lang);
   // renumber placeholders — lang is now $1, kind/group shift by 1
   const numberedWhere = where.map(w => w.replace(/\$(\d+)/g, (_, n) => `$${+n + 1}`));

   const rows = await query(`
      SELECT t.threadid, d.title, t.status,
             COUNT(p.id)::int AS post_count
      FROM   is_threads t
      JOIN   is_docs d ON d.path = 'works/' || $1 || '/thread.' || t.threadid
      LEFT   JOIN is_posts p ON p.threadid = t.threadid
      WHERE  (d.audience IN (${glist}) OR d.contribute IN (${glist})
           OR d.owner IN (${glist}) OR d.publisher IN (${glist}) OR d.observer IN (${glist}))
      ${numberedWhere.length ? `AND ${numberedWhere.join(' AND ')}` : ''}
      GROUP  BY t.threadid, d.title, t.status, t.created
      ORDER  BY t.created DESC NULLS LAST
      LIMIT  200`, vals);

   return rows.map(r => {
      const status    = esc(r.status ?? '');
      const postCount = Number(r.post_count ?? 0);
      return `<div class="mnav" data-id="${esc(String(r.threadid))}">` +
         `<span class="ntitle">${esc(r.title)}</span>` +
         `<span class="nmeta"><span class="status-badge status-${status}">${status}</span>` +
         ` &middot; ${tf('threads_posts', lang, { n: postCount })}</span>` +
         `</div>`;
   }).join('\n');
}
