/**
 * @desc  Creates a user personal page on the filesystem and in is_docs if needed, then renders a link or button to it.
 * @args  [-user <int>  User ID (falls back to URL params or session).]  [-href <url>  Override link target.]  [-textexists <string>  Link label when page exists.]  [-textnew <string>  Link label when page must be created.]
 * @example  #[UserPage -user $(user)]#
 */
import { parseArgs }        from '../lib/parseArgs.js';
import { query, queryOne } from '../lib/db.js';
import { esc }             from '../lib/formHelper.js';
import { config }          from '../lib/config.js';
import { randomUUID }      from 'node:crypto';
import { existsSync, mkdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { execFileSync }    from 'node:child_process';
import path                from 'node:path';
import { t }               from '../lib/texts.js';

export default async function UserPage(ctx, argsStr) {
   const urlP = ctx.params ?? {};
   const opts = { user: '', href: '', textexists: 'Zur Benutzerseite', textnew: 'Benutzerseite anlegen', class: 'page-link-btn' };
   Object.assign(opts, parseArgs(argsStr, urlP));

   let userid = opts.user || urlP.user || urlP.userid || urlP.uid || urlP.id || ctx.session?.userid || '';
   userid = parseInt(userid || '0', 10);
   if (!userid || userid <= 0) return '';

   const lang    = ctx.lang ?? 'de';
   const docname = `user.${userid}`;
   const docpath = `works/${lang}/${docname}`;
   const docdir  = path.join(config.workbase, lang, docname);
   const wikif   = path.join(docdir, '_wiki.html');

   let href = opts.href || `/coop/works/${lang}/wikipage/${docname}/_wiki.html`;
   const sep = href.includes('?') ? '&amp;' : '?';
   href = `${href}${sep}user=${userid}`;

   if (existsSync(wikif)) {
      return `<a class="${esc(opts.class)}" href="${esc(href)}">${esc(opts.textexists)}</a>`;
   }

   // Create directory and _wiki.html
   try {
      mkdirSync(docdir, { recursive: true });
      mkdirSync(path.join(docdir, 'files'), { recursive: true });
   } catch {
      return `<span class="error">${t('userpage_error_create', lang, 'Fehler beim Anlegen der Benutzerseite')}</span>`;
   }

   const tmplWiki = path.join(config.workbase, lang, 'template.userpage', '_wiki.html');
   try {
      if (existsSync(tmplWiki)) {
         copyFileSync(tmplWiki, wikif);
      } else {
         writeFileSync(wikif, '<h3>Benutzerseite</h3>\n', 'utf8');
      }
   } catch { /* ignore */ }

   // Argumente als Array — kein Shell beteiligt, strukturell nicht injizierbar
   try { execFileSync('chown', ['-R', 'portal:www-data', docdir]); } catch { /* ignore */ }

   // Read template is_docs for pagetemplate/skin
   let pt = '', sk = '';
   try {
      const row = await queryOne(
         `SELECT pagetemplate, skin FROM is_docs WHERE path = $1 AND istemplate = true LIMIT 1`,
         [`works/${lang}/template.userpage`]
      );
      if (row) { pt = row.pagetemplate ?? ''; sk = row.skin ?? ''; }
   } catch { /* ignore */ }

   try {
      // $1::varchar: ohne den Cast meldet Postgres "inconsistent types deduced
      // for parameter $1", da $1 einmal in der SELECT-Liste (Wert) und einmal
      // im WHERE NOT EXISTS (Spaltenvergleich) auftaucht.
      await query(
         `INSERT INTO is_docs (path, doctype, uuid, audience, contribute, publisher, upload, owner, pagetemplate, skin)
          SELECT $1::varchar, $2, $3, $4, $5, $6, $7, $8, $9, $10
          WHERE NOT EXISTS (SELECT 1 FROM is_docs WHERE path = $1::varchar)`,
         [docpath, 'user', randomUUID(), userid, userid, userid, userid, userid, pt, sk]
      );
   } catch { /* ignore */ }

   return `<a class="${esc(opts.class)}" href="${esc(href)}">${esc(opts.textnew)}</a>`;
}
