/**
 * @desc  Renders a hierarchical tree or flat list of docs from is_docs filtered by group, doctype, or regex.
 * @args  [-group <int>  Filter by audience group.]  [-doctype <string>  Filter by doctype.]  [-glob <string>  Path glob filter.]  [-regpattern <string>  Regex filter on path.]  [-format tree|list  Output format.]  [-label path|title  Display label.]  [-adminlink 1  Add admin edit links.]
 * @example  #[DocTree -group $(groups) -doctype info -format tree]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { query }     from '../lib/db.js';
import { t }               from '../lib/texts.js';

function htmlDecode(val) {
   return val.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

export default async function DocTree(ctx, argsStr) {
   const urlParams = ctx.params ?? {};

   // Defaults (same as Tcl)
   const opts = {
      languages: 'de,en', format: 'tree', glob: '', regpattern: '',
      infolink: '0', adminlink: '0', doctype: '', info: '', label: 'path',
      group: '', uuid: '', ugid: '', pgid: '',
   };

   // URL params override defaults (Tcl: foreach p ... if dict exists data(Params) $p)
   for (const key of Object.keys(opts)) {
      if (urlParams[key] != null) opts[key] = htmlDecode(urlParams[key]);
   }

   // Inline args have highest priority
   Object.assign(opts, parseArgs(argsStr, urlParams));

   // If -group was explicitly given but resolved to empty (e.g. @ugid with no ugid param),
   // the group doesn't exist yet — return nothing rather than showing all docs unfiltered.
   // parseArgs without urlParams: @x substitutes to '' but the key is still present.
   if ('group' in parseArgs(argsStr) && !opts.group) return '';

   const languages  = opts.languages.split(',').map(l => l.trim());
   const regpattern = opts.regpattern ? new RegExp(opts.regpattern) : null;

   // Query is_docs
   const cols = 'path, title, uuid, owner, publisher, audience, contribute, upload, observer, doctype';
   const rows = opts.doctype
      ? await query(`SELECT ${cols} FROM is_docs WHERE doctype = $1`, [opts.doctype])
      : await query(`SELECT ${cols} FROM is_docs`);

   // Build per-language doc lists
   const doclist = Object.fromEntries(languages.map(l => [l, []]));

   for (const row of rows) {
      // path format: works/{lang}/{docdir}
      const m = row.path.match(/^[^/]+\/([^/]+)\/(.+)$/);
      if (!m) continue;
      const [, lang, docdir] = m;
      if (!languages.includes(lang)) continue;
      if (regpattern && !regpattern.test(row.path)) continue;

      if (opts.group) {
         const g = String(opts.group);
         const inGroup = [row.owner, row.publisher, row.audience, row.contribute, row.upload, row.observer]
            .some(v => v != null && String(v) === g);
         if (!inGroup) continue;
      }

      doclist[lang].push({ uuid: row.uuid, title: row.title ?? docdir, docdir });
   }

   let out = '<ul>\n';

   for (const lang of languages) {
      const pages = doclist[lang].sort((a, b) => a.docdir.localeCompare(b.docdir, 'de'));
      out += `   <li>${lang}\n      <ul>\n`;

      if (opts.infolink === '1' || opts.infolink === 1) {
         // Rebuild query string from URL params (same keys as Tcl)
         const qparts = ['dummy=1'];
         for (const key of ['languages', 'format', 'glob', 'regpattern', 'infolink']) {
            if (urlParams[key] != null) qparts.push(`${key}=${encodeURIComponent(urlParams[key])}`);
         }
         const myquery = '?' + qparts.join('&');

         for (const { uuid, title, docdir } of pages) {
            const label  = opts.label === 'path' ? docdir : title;
            const anchor = `${lang}_${docdir}`;
            const href   = `${ctx.url ?? ''}${myquery}&info=${anchor}#${anchor}`;
            if (anchor === opts.info) {
               out += `      <li><strong><a href="${href}" id="${anchor}">${label}</a></strong>\n`;
               out += `         <p class="pageinfo">${lang}/${docdir}</p>\n`;
               out += `      </li>\n`;
            } else {
               out += `      <li><a href="${href}" id="${anchor}">${label}</a></li>\n`;
            }
         }
      } else if (opts.adminlink === '1' || opts.adminlink === 1) {
         const backto = encodeURIComponent(ctx.url ?? '');
         for (const { uuid, title, docdir } of pages) {
            const label   = opts.label === 'path' ? docdir : title;
            const pageHref = `/coop/works/${lang}/wikipage/${docdir}/_wiki.html`;
            out += `      <li><a href="${pageHref}">${label}</a>`
                 +  ` (<a href="../portal.admin.pages/properties.html?action=editPage&backto=${backto}&uuid=${uuid}">${t('doctree_properties', ctx.lang ?? 'de')}</a>)</li>\n`;
         }
      } else {
         for (const { title, docdir } of pages) {
            const label = opts.label === 'path' ? docdir : title;
            out += `      <li>${label}</li>\n`;
         }
      }

      out += `      </ul>\n   </li>\n`;
   }

   out += '</ul>\n';
   return out;
}
