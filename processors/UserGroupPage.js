/**
 * @desc  Creates a group wiki page on the filesystem and in is_docs if it does not yet exist, then renders a link to it.
 * @args  [-groups <int>  Group ID.]  [-href <url>  Override link target.]
 * @example  #[UserGroupPage -groups $(groups)]#
 */
import { parseArgs }                                             from '../lib/parseArgs.js';
import { query, queryOne }                                       from '../lib/db.js';
import { esc }                                                   from '../lib/formHelper.js';
import { config }                                                from '../lib/config.js';
import { randomUUID }                                            from 'node:crypto';
import { existsSync, mkdirSync, copyFileSync, writeFileSync }   from 'node:fs';
import { execFileSync }                                          from 'node:child_process';
import path                                                      from 'node:path';
import { t }                                                     from '../lib/texts.js';

async function createGroupPage(ugid, lang, docpath, docdir, wikif, config) {
   try {
      mkdirSync(docdir,                     { recursive: true });
      mkdirSync(path.join(docdir, 'files'), { recursive: true });
   } catch (e) {
      return { ok: false, msg: e.message };
   }

   if (!existsSync(wikif)) {
      const tmplWiki = path.join(config.workbase, lang, 'template.group', '_wiki.html');
      try {
         if (existsSync(tmplWiki)) {
            copyFileSync(tmplWiki, wikif);
         } else {
            writeFileSync(wikif, `#[SetGroupID]#\n<h3>${t('grouppage_heading', lang)}</h3>\n`, 'utf8');
         }
      } catch (e) {
         console.error(`UserGroupPage: could not write wiki file for ${docpath}: ${e.message}`);
      }
      // Argumente als Array — kein Shell beteiligt, strukturell nicht injizierbar
      try { execFileSync('chown', ['-R', 'portal:www-data', docdir]); } catch (e) {
         console.error(`UserGroupPage: chown failed for ${docdir}: ${e.message}`);
      }
   }

   let pt = '', sk = '';
   try {
      const row = await queryOne(
         `SELECT pagetemplate, skin FROM is_docs WHERE path = $1 AND istemplate = true LIMIT 1`,
         [`works/${lang}/template.group`]
      );
      if (row) { pt = row.pagetemplate ?? ''; sk = row.skin ?? ''; }
   } catch (e) {
      console.error(`UserGroupPage: could not read template.group is_docs: ${e.message}`);
   }

   const ownerAccount = config.ownerAccount ? String(config.ownerAccount) : null;
   try {
      const exists = await queryOne(`SELECT 1 FROM is_docs WHERE path = $1`, [docpath]);
      if (!exists) {
         await query(
            `INSERT INTO is_docs (path, doctype, uuid, audience, contribute, publisher, upload, owner, pagetemplate, skin)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
            [docpath, 'group', randomUUID(), ugid, ugid, ugid, ugid, ownerAccount, pt, sk]
         );
      }
   } catch (e) {
      console.error(`UserGroupPage: is_docs insert failed for ${docpath}: ${e.message}`);
      return { ok: false, msg: e.message };
   }

   return { ok: true };
}

export default async function UserGroupPage(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const lang = ctx.lang ?? 'de';
   const opts = {
      ugid:       '',
      href:       '',
      textexists: t('grouppage_link_exists', lang),
      textnew:    t('grouppage_link_new', lang),
      class:      'page-link-btn',
   };
   Object.assign(opts, parseArgs(argsStr, urlP));

   const ugid = parseInt(opts.ugid || urlP.ugid || urlP.id || '0', 10);
   if (!ugid || ugid <= 0) return '';

   const docname = `group.${ugid}`;
   const docpath = `works/${lang}/${docname}`;
   const docdir  = path.join(config.workbase, lang, docname);
   const wikif   = path.join(docdir, '_wiki.html');

   const href = opts.href || `/coop/works/${lang}/wikipage/${docname}/_wiki.html?groups=${ugid}`;

   // Explicit create request (also repairs missing is_docs if wiki already exists)
   if (urlP.createGroupPage === String(ugid)) {
      const result = await createGroupPage(ugid, lang, docpath, docdir, wikif, config);
      if (!result.ok) {
         return `<span class="error">${t('grouppage_error_create', lang)}: ${esc(result.msg)}</span>`;
      }
   }

   if (existsSync(wikif)) {
      return `<a class="${esc(opts.class)}" href="${esc(href)}">${esc(opts.textexists)}</a>`;
   }

   // Page does not exist — show create link (same URL + createGroupPage param)
   const baseUrl    = (ctx.url ?? '').split('?')[0];
   const qs         = new URLSearchParams(urlP);
   qs.set('createGroupPage', String(ugid));
   const createHref = `${baseUrl}?${qs.toString()}`;
   return `<a class="${esc(opts.class)} page-link-btn--create" href="${esc(createHref)}">${esc(opts.textnew)}</a>`;
}
