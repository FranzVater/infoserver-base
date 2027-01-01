/**
 * @desc  Renders a link to the Comlog admin page pre-filtered to a specific publisher group or user.
 * @args  -publisher <int>  Group or user ID to filter by.  [-label <string>  Link text.]  [-target <url>  Target page URL.]
 * @example  #[ComlogListLink -publisher $(groups) -label Kommunikation]#
 */
import { query }        from '../lib/db.js';
import { checkAccess } from '../lib/session.js';
import { parseArgs }   from '../lib/parseArgs.js';
import { t }               from '../lib/texts.js';

const esc  = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const escA = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

// Renders a link to portal.admin.comlogs pre-filtered to publisher=X.
// Usage:  #[ComlogListLink -publisher $(groups) -label Kommunikation]#
//         #[ComlogListLink -publisher $(userid) -label Meine Kommunikation]#
export default async function ComlogListLink(ctx, argsStr) {
   // @user is a session placeholder, not a URL param — substitute before parseArgs
   const resolvedArgs = argsStr.replace(/@user\b/g, String(ctx.session?.userid ?? ''));
   const opts      = parseArgs(resolvedArgs, ctx.params);
   const session   = ctx.session;
   const publisher = String(opts.publisher ?? '').trim();
   const label     = opts.label ?? t('comlog_label_default', ctx.lang ?? 'de');
   let   target    = String(opts.target ?? '').trim();
   if (!target) target = '../portal.admin.comlogs/_wiki.html';

   if (!publisher || !/^\d+$/.test(publisher)) return '';

   const gatePerms = await checkAccess('data/comlogs', session);
   if (typeof gatePerms !== 'number' || gatePerms === 0) return '';

   const userGroups = (session?.groups ?? [])
      .filter(g => /^\d+$/.test(String(g))).map(String);
   const glist = userGroups.length ? userGroups.join(',') : '0';

   const rows = await query(`
      SELECT COUNT(DISTINCT cl.id)::int AS n
      FROM   is_comlogs cl
      JOIN   is_docs d ON d.path = 'comlogs/' || cl.id
      WHERE  d.publisher = $1
         AND (d.audience   IN (${glist})
           OR d.contribute IN (${glist})
           OR d.owner      IN (${glist})
           OR d.publisher  IN (${glist})
           OR d.observer   IN (${glist}))`, [publisher]).catch(() => []);

   const n    = Number(rows[0]?.n ?? 0);
   const href = `${target}?publisher=${encodeURIComponent(publisher)}`;
   const badge = n > 0
      ? ` <span style="font-family:var(--code-font-family,monospace);font-size:0.75em;` +
        `background:var(--accent-xl);color:var(--accent);padding:1px 6px;border-radius:8px;` +
        `border:1px solid var(--border)">${n}</span>`
      : '';

   return `<div class="downnavigation"><a href="${escA(href)}">${esc(label)}${badge}</a></div>`;
}
