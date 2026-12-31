/**
 * @desc  Renders a table of usergroups with optional membership filtering and configurable columns.
 * @args  [-query <string>  Named query (default: ListOfUserGroups).]  [-sort <string>  Sort column.]  [-membership all|mine|others  Filter by session membership.]  [-landingpage <url>  Link target for each group.]
 * @example  #[GroupList -membership mine -landingpage _wiki.html]#
 */
import { parseArgs }               from '../lib/parseArgs.js';
import { namedQuery, userGroupIds } from '../lib/namedQuery.js';
import { esc }                      from '../lib/formHelper.js';
import { query }                    from '../lib/db.js';

export default async function GroupList(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const opts = {
      h2: '', h3: '', h4: '', h5: '', h6: '',
      query: 'ListOfUserGroups',
      sort: 'nickname',
      membership: '',     // "all" | "mine" | "others" | "" (show all)
      landingpage: '_wiki.html',
   };
   Object.assign(opts, parseArgs(argsStr, urlP));
   for (const k of Object.keys(opts)) {
      if (urlP[k] != null) opts[k] = urlP[k];
   }

   // Get current user's group membership list for the mygroups substitution.
   // Uses ctx.params.user (set by SetUserID) as best approximation.
   const userGroups = await userGroupIds(urlP.user);
   const mygroups   = userGroups.join(',');

   const rows = await namedQuery(opts.query, { mygroups, sort: opts.sort, userid: urlP.user ?? '0' });

   let out = '';
   for (const h of ['h2', 'h3', 'h4', 'h5', 'h6']) {
      if (opts[h]) out += `<${h}>${esc(opts[h])}</${h}>\n`;
   }

   const mySet       = new Set(userGroups);
   const sessionGrps = new Set((ctx.session?.groups ?? []).map(String));
   const lang        = ctx.lang || 'de';

   // For non-member rendering: fetch audience from is_docs for all groups at once
   let audienceMap = {};
   if (opts.membership === 'others' || opts.membership === 'all' || !opts.membership) {
      const paths = rows.map(r => `works/${lang}/group.${r.ugid}`);
      if (paths.length) {
         const aRows = await query(
            `SELECT path, audience FROM is_docs WHERE path = ANY($1)`, [paths]);
         for (const a of aRows) {
            const ugid = String(a.path).replace(`works/${lang}/group.`, '');
            audienceMap[ugid] = String(a.audience ?? '');
         }
      }
   }

   for (const r of rows) {
      const isMember = String(r.ismember) === '1' || mySet.has(String(r.ugid));
      const ugid     = r.ugid;
      const nickname = r.nickname ?? r.name ?? String(ugid);
      const href     = `../group.${ugid}/${esc(opts.landingpage)}?groups=${ugid}&name=${encodeURIComponent(r.name ?? '')}&nickname=${encodeURIComponent(nickname)}`;

      if (isMember && (opts.membership === 'all' || opts.membership === 'mine' || !opts.membership)) {
         out += `<div style="font-weight:600" class="downnavigation"><a href="${href}">${esc(nickname)}</a></div>\n`;
      } else if (!isMember && (opts.membership === 'all' || opts.membership === 'others' || !opts.membership)) {
         const audienceEntry = audienceMap[String(ugid)]; // undefined = no is_docs entry
         let hasAccess;
         if (audienceEntry === undefined)        hasAccess = false;        // no is_docs → nopermission
         else if (audienceEntry === '1')         hasAccess = true;         // audience=1 → public
         else if (!audienceEntry || audienceEntry === '0') hasAccess = false;
         else                                    hasAccess = sessionGrps.has(audienceEntry);
         if (hasAccess) {
            out += `<div class="downnavigation"><a href="${href}">${esc(nickname)}</a></div>\n`;
         } else {
            out += `<div class="downnavigation inactive"><span style="color:var(--text-3)">${esc(nickname)}</span></div>\n`;
         }
      }
   }

   return out;
}
