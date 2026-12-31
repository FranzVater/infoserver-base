/**
 * @desc  Renders full-text search results for the query in ?q=. Results are
 *        filtered so each user only sees documents they are permitted to read.
 *        Read access follows checkAccess(): the session's groups (incl. the
 *        pseudo-groups 1/2/3 and the user id) intersect one of the reader
 *        columns of is_docs; admin accounts see everything.
 * @args  [-limit <int>  Max results (default 50).]
 * @example  #[SearchResults]#
 */
import { query }    from '../lib/db.js';
import { esc }      from '../lib/formHelper.js';
import { t }        from '../lib/texts.js';
import { parseArgs} from '../lib/parseArgs.js';
import { config }   from '../lib/config.js';

const ADMIN_GROUPS = String(config.adminAccounts ?? '2005000').split(',').map(s => s.trim());

export default async function SearchResults(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const lang    = ctx.lang    ?? 'de';
   const session = ctx.session ?? {};
   const qRaw    = String(ctx.params?.q ?? '').trim();

   if (!qRaw) return '';

   let limit = parseInt(opts.limit ?? '50', 10);
   if (isNaN(limit) || limit < 1 || limit > 200) limit = 50;

   // ── User's effective group set ──────────────────────────────────────────────
   // session.groups is built at login (lib/session.js): public, all users, the user
   // id, the user groups and their peer groups. Without a session only public.
   const gids    = [...new Set(['1', ...(session.userid ? (session.groups ?? []) : [])])]
      .filter(g => /^\d+$/.test(g));
   const isAdmin = gids.some(g => ADMIN_GROUPS.includes(g));

   // ── Query ────────────────────────────────────────────────────────────────────
   // ts_headline uses sentinel markers so we can safely escape the surrounding
   // text and then substitute the markers back as HTML <mark> tags.
   let rows;
   try {
      rows = await query(`
         WITH q AS (SELECT websearch_to_tsquery('german', $1) AS tsq)
         SELECT
            si.url,
            si.title,
            si.file_type,
            ts_headline('german', si.body, q.tsq,
               'MaxWords=30,MinWords=8,MaxFragments=2,FragmentDelimiter=···,StartSel=\x01,StopSel=\x02'
            ) AS snippet,
            ts_rank_cd(si.tsv, q.tsq, 32) AS rank
         FROM   infoserver.is_search_index si
         CROSS JOIN q
         JOIN   infoserver.is_docs d ON d.path = si.doc_path
         WHERE  si.tsv @@ q.tsq
           AND  ($4 OR EXISTS (
                   SELECT 1
                   FROM   unnest($2::bigint[]) AS g(gid)
                   WHERE  g.gid IN (d.audience, d.contribute, d.upload, d.owner, d.publisher, d.observer)
                ))
         ORDER  BY rank DESC
         LIMIT  $3
      `, [qRaw, gids, limit, isAdmin]);
   } catch (e) {
      return `<div class="error">${esc(e.message)}</div>`;
   }

   if (!rows.length)
      return `<p style="color:#666;">${esc(t('search_no_results', lang, 'Keine Ergebnisse gefunden.'))}</p>`;

   const FILE_ICON = { pdf: '&#x1F4C4;', html: '&#x1F5CE;' };
   for (const ext of ['odt', 'ods', 'odp', 'odg', 'docx', 'xlsx', 'pptx', 'txt', 'md', 'csv']) FILE_ICON[ext] = '&#x1F4C4;';
   FILE_ICON.beleg = '&#x1F9FE;';

   let out = `<p style="color:#666;font-size:0.9em;margin-bottom:0.8em;">`
           + `${rows.length} ${esc(t('search_results_count', lang, 'Treffer'))}</p>\n`;

   for (const r of rows) {
      const icon    = FILE_ICON[r.file_type] ?? '';
      // Escape the entire snippet, then restore sentinel markers as <mark> tags.
      const snippet = esc(r.snippet)
         .replace(/\x01/g,  '<mark>')
         .replace(/\x02/g,  '</mark>')
         .replace(/···/g, ' … ');

      out += `<div style="margin-bottom:1.2em;padding-bottom:1em;border-bottom:1px solid #eee;">
  <a href="${esc(r.url)}" style="font-size:1.05em;font-weight:bold;">${icon} ${esc(r.title)}</a>
  <div style="font-size:0.8em;color:#888;margin:0.15em 0;">${esc(r.url)}</div>
  <div style="font-size:0.9em;color:#333;line-height:1.5;">${snippet}</div>
</div>\n`;
   }

   return out;
}
