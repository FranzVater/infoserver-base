/**
 * @desc  Renders active teaser blocks visible to the current user, with optional session-based hide toggle.
 * @args  [-select <string>  Comma-separated CSS selector list to include only matching teasers.]
 * @example  #[TeasersShow -select news]#
 */
import { parseArgs }        from '../lib/parseArgs.js';
import { query }            from '../lib/db.js';
import { esc }              from '../lib/formHelper.js';
import { sessionMemorySet,
         sessionMemoryGet } from '../lib/session.js';
import { t }               from '../lib/texts.js';

const MEM_KEY = 'teasers_hidden';

export default async function TeasersShow(ctx, argsStr) {
   const opts      = parseArgs(argsStr, ctx.params);
   const selectors = opts.select
      ? String(opts.select).split(',').map(s => s.trim()).filter(Boolean)
      : [];

   const lang        = ctx.lang ?? 'de';
   const sessionGrps = new Set((ctx.session?.groups ?? []).map(String));
   const sid = ctx.sid ?? null;

   // Clean URL without toggle param (used for redirect and toggle button)
   const pageUrl  = (ctx.url ?? '').replace(/([?&])teasers_toggle=1&?/g, '$1').replace(/[?&]$/, '');

   // Handle toggle action
   if (sid && ctx.params?.teasers_toggle === '1') {
      const cur = await sessionMemoryGet(sid, MEM_KEY, '0');
      await sessionMemorySet(sid, MEM_KEY, String(cur) === '1' ? '0' : '1');
      ctx.redirect = pageUrl;
      return '';
   }

   const hidden = sid ? String(await sessionMemoryGet(sid, MEM_KEY, '0')) === '1' : false;

   const rows = await query(
      `SELECT id, h1, h2, text, picturefile, bgpicturefile, class,
              viewer, selector
       FROM is_teasers
       WHERE active AND language = $1
       ORDER BY position, id`,
      [lang]
   );

   // Apply selector and viewer filters
   const visible = rows.filter(row => {
      if (selectors.length > 0 && !selectors.includes(row.selector ?? '')) return false;
      const viewer = String(row.viewer ?? '');
      if (viewer && viewer !== '0') {
         if (!ctx.session) return false;
         if (!sessionGrps.has(viewer)) return false;
      }
      return true;
   });

   if (visible.length === 0) return '';

   // Toggle button — only shown when there are visible teasers
   const sep       = pageUrl.includes('?') ? '&' : '?';
   const toggleUrl = `${pageUrl}${sep}teasers_toggle=1`;
   const btnLabel  = hidden ? t('teaser_show', lang) : t('teaser_hide', lang);
   const toggleBtn = `<div class="teaser-toggle"><a href="${esc(toggleUrl)}" class="btn btn-ghost btn-sm">${btnLabel}</a></div>\n`;

   if (hidden) return toggleBtn;

   let out = toggleBtn;
   for (const row of visible) {
      const bgimg    = row.bgpicturefile
         ? ` style="background-image:url('${esc(row.bgpicturefile)}')"` : '';
      const subclass = row.class ? ` ${esc(row.class)}` : '';

      out += `<div class="teaser${subclass}"${bgimg}>\n`;
      if (row.picturefile)
         out += `<img class="teaserpicture" src="${esc(row.picturefile)}" alt="">\n`;
      if (row.h1) out += `<h1>${esc(row.h1)}</h1>\n`;
      if (row.h2) out += `<h2>${esc(row.h2)}</h2>\n`;
      if (row.text) out += `<div class="teasertext">${row.text}</div>\n`;
      out += `</div>\n`;
   }
   return out;
}
