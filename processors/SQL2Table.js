/**
 * @desc  Shows a named query from is_queries as a table with paging, search and sorting. Read access: group in is_queries.read (empty = everyone).
 * @args  -query name, -colhdrN "header" -dbcolN column -colwidthN 150px -maxlenN 200 (N = 1…99, order of N), -imgN url -linkN "url with ##column##" -needpermN rw -confirmN "question" (link column; rw = only with write permission on the page, confirm = sent by POST after the question), -linesperpage 50, -lineheight 28px, -sort column (default order), -searchparam q, -pageparam page
 * @example  #[SQL2Table -query Biblio_Biblio -colhdr1 Titel -dbcol1 title -colhdr2 Autor -dbcol2 author -colhdr9 "" -img9 "../skin.site/skin/icons/info.svg" -link9 "../biblio_biblio.title/_wiki.html?uuid=##uuid##"]#
 */
import { parseArgs }           from '../lib/parseArgs.js';
import { query, queryOne }     from '../lib/db.js';
import { esc, postOnClick }    from '../lib/formHelper.js';
import { config }              from '../lib/config.js';
import { t, tf }               from '../lib/texts.js';

const ADMIN_GROUPS = (config.adminAccounts ?? '2005000').split(',').map(s => s.trim());
const RE_COL = /^[a-z_][a-z0-9_]*$/i;
const qi = c => `"${c}"`;   // only after RE_COL

function pageUrl(ctx, changes) {
   const base = (ctx.url ?? '').split('?')[0];
   const p = new URLSearchParams();
   for (const [k, v] of Object.entries(ctx.params ?? {})) {
      if (k === 'action' || typeof v !== 'string') continue;
      p.set(k, v);
   }
   for (const [k, v] of Object.entries(changes)) {
      if (v === '' || v == null) p.delete(k); else p.set(k, String(v));
   }
   const s = p.toString();
   return s ? `${base}?${s}` : base;
}

export default async function SQL2Table(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params ?? {});
   const lang = ctx.lang ?? 'de';
   const name = String(opts.query ?? '');
   if (!name) return `<div class="error">SQL2Table: ${t('sql2table_no_query', lang)}</div>\n`;

   const row = await queryOne('SELECT query, read FROM is_queries WHERE name = $1', [name]);
   if (!row) return `<div class="error">SQL2Table: ${esc(tf('sql2table_unknown_query', lang, { name }))}</div>\n`;
   const groups = ctx.session?.groups ?? ['1'];
   if (row.read != null && !groups.includes(String(row.read)) && !ADMIN_GROUPS.some(g => groups.includes(g))) return '';
   // Abfragen mit $option(...) brauchen Werte, die SQL2Table nicht kennt
   if (/\$option\(/.test(row.query)) return `<div class="error">SQL2Table: ${esc(tf('sql2table_placeholder', lang, { name }))}</div>\n`;
   const sql = String(row.query).trim().replace(/;\s*$/, '');

   // Spalten in der Reihenfolge ihrer Nummer
   const nums = [...new Set(Object.keys(opts).map(k => k.match(/^(?:colhdr|dbcol|img|link)(\d+)$/)?.[1]).filter(Boolean))]
      .map(Number).sort((a, b) => a - b);
   const canWrite = ((ctx.permissions ?? 0) & 6) !== 0;
   const cols = nums.map(n => ({
      hdr: opts[`colhdr${n}`] ?? '', db: opts[`dbcol${n}`] ?? '', width: opts[`colwidth${n}`] ?? '',
      maxlen: parseInt(opts[`maxlen${n}`] ?? '', 10) || 0,
      img: opts[`img${n}`] ?? '', link: opts[`link${n}`] ?? '', confirm: opts[`confirm${n}`],
      needWrite: /w/.test(String(opts[`needperm${n}`] ?? '')),
   })).filter(c => !c.needWrite || canWrite);
   const bad = cols.find(c => c.db && !RE_COL.test(c.db));
   if (bad) return `<div class="error">SQL2Table: ${esc(tf('sql2table_bad_column', lang, { name: bad.db }))}</div>\n`;
   const dbCols = cols.map(c => c.db).filter(Boolean);

   // Suche, Sortierung, Seite
   const P        = ctx.params ?? {};
   const searchP  = String(opts.searchparam || 'q');
   const pageP    = String(opts.pageparam || 'page');
   const search   = String(P[searchP] ?? '').trim();
   const perPage  = Math.max(1, parseInt(opts.linesperpage ?? '50', 10) || 50);
   let   sort     = String(P.sort ?? opts.sort ?? '');
   const desc     = sort.startsWith('-');
   sort = sort.replace(/^-/, '');
   if (!dbCols.includes(sort)) sort = '';

   const where  = search ? 'WHERE t::text ILIKE $1' : '';
   const params = search ? [`%${search.replace(/[\\%_]/g, m => '\\' + m)}%`] : [];
   const total  = Number((await query(`SELECT count(*) AS n FROM (${sql}) t ${where}`, params))[0]?.n ?? 0);
   const pages  = Math.max(1, Math.ceil(total / perPage));
   const page   = Math.min(pages, Math.max(1, parseInt(P[pageP] ?? '1', 10) || 1));
   const order  = sort ? `ORDER BY t.${qi(sort)} ${desc ? 'DESC' : 'ASC'} NULLS LAST` : '';
   const rows   = await query(`SELECT t.* FROM (${sql}) t ${where} ${order} LIMIT ${perPage} OFFSET ${(page - 1) * perPage}`, params);

   const lh   = opts.lineheight ? ` style="height:${esc(opts.lineheight)}"` : '';
   const fill = (tpl, r) => String(tpl).replace(/##(\w+)##/g, (_, c) => encodeURIComponent(String(r[c] ?? '').trim()));

   let out = `<div class="sql2table">\n<table class="list sql2table">\n<tr>`;
   for (const c of cols) {
      const w = c.width ? ` style="width:${esc(c.width)}"` : '';
      let h = esc(c.hdr);
      if (c.db && c.hdr) {
         const next = sort === c.db && !desc ? `-${c.db}` : c.db;
         const mark = sort === c.db ? (desc ? ' ▼' : ' ▲') : '';
         h = `<a href="${esc(pageUrl(ctx, { sort: next, [pageP]: '' }))}">${h}</a>${mark}`;
      }
      out += `<th${w}>${h}</th>`;
   }
   out += `</tr>\n`;
   for (const r of rows) {
      out += `<tr${lh}>`;
      for (const c of cols) {
         let v = c.db ? String(r[c.db] ?? '').trim() : '';
         let cell;
         if (c.img) {
            cell = `<img src="${esc(c.img)}" alt="${esc(c.hdr)}" width="16" height="16">`;
         } else {
            const full = v;
            if (c.maxlen && v.length > c.maxlen) v = v.slice(0, c.maxlen) + ' …';
            cell = esc(v).replace(/\n/g, '<br>');
            if (full !== v) cell = `<span title="${esc(full)}">${cell}</span>`;
         }
         if (c.link) {
            const href = fill(c.link, r);
            const post = c.confirm !== undefined ? ` onclick="${postOnClick(c.confirm || '')}"` : '';
            cell = `<a href="${esc(href)}"${post}>${cell}</a>`;
         }
         out += `<td>${cell}</td>`;
      }
      out += `</tr>\n`;
   }
   if (!rows.length) out += `<tr><td colspan="${cols.length || 1}"><em>${search ? 'Keine Treffer.' : 'Keine Einträge.'}</em></td></tr>\n`;
   out += `</table>\n`;

   // Seitenleiste
   const from = total ? (page - 1) * perPage + 1 : 0;
   out += `<div class="sql2table_pager">${tf('psm_block_range', lang, { from, to: Math.min(total, page * perPage), total })}`;
   if (pages > 1) {
      if (page > 1)     out += ` <a href="${esc(pageUrl(ctx, { [pageP]: page - 1 }))}">« ${t('sql2table_prev', lang)}</a>`;
      out += ` ${tf('sql2table_page', lang, { page, pages })}`;
      if (page < pages) out += ` <a href="${esc(pageUrl(ctx, { [pageP]: page + 1 }))}">${t('sql2table_next', lang)} »</a>`;
   }
   out += `</div>\n</div>\n`;
   return out;
}
