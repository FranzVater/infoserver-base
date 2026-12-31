/**
 * @desc  Renders a detail info panel showing the group hierarchy (peergroup/usergroup) for the current page's audience.
 * @args  –
 * @example  #[PageInfo]#
 */
import { query, queryOne } from '../lib/db.js';
import { parseArgs }       from '../lib/parseArgs.js';
import { t }               from '../lib/texts.js';

const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

async function groupHierarchy(gid) {
   if (!gid || !/^\d+$/.test(String(gid))) return null;

   const pg = await queryOne(
      `SELECT pgid::text AS id, COALESCE(nickname, name) AS name FROM is_peergroups WHERE pgid = $1`,
      [gid]).catch(() => null);
   if (pg) {
      const members = await query(
         `SELECT ug.ugid::text AS id, COALESCE(ug.nickname, ug.name) AS name
          FROM is_pgmembers m JOIN is_usergroups ug ON ug.ugid = m.ugid
          WHERE m.pgid = $1 ORDER BY ug.nickname, ug.name`, [gid]).catch(() => []);
      return { type: 'pg', id: pg.id, name: pg.name, members };
   }

   const ug = await queryOne(
      `SELECT ugid::text AS id, COALESCE(nickname, name) AS name FROM is_usergroups WHERE ugid = $1`,
      [gid]).catch(() => null);
   if (ug) return { type: 'ug', id: ug.id, name: ug.name };

   const u = await queryOne(
      `SELECT p.pid::text AS id, COALESCE(p.displayname, TRIM(COALESCE(p.firstname,'')||' '||COALESCE(p.name,''))) AS name
       FROM is_persons p JOIN is_users u ON u.pid = p.pid WHERE p.pid = $1`, [gid]).catch(() => null);
   if (u) return { type: 'user', id: u.id, name: u.name };

   return null;
}

function renderGroup(h) {
   if (!h) return '–';
   if (h.type === 'pg') {
      let inner = '';
      if (h.members?.length) {
         inner = '<table style="width:99%" class="table_fine">' +
            h.members.map(m =>
               `<tr><td style="color:red">${esc(m.id)}</td><td style="color:green">${esc(m.name)}</td></tr>`
            ).join('') + '</table>';
      }
      return `<table style="width:99%" class="table_fine">` +
         `<tr><td>${esc(h.id)}</td><td>${esc(h.name)}<br>${inner}</td></tr>` +
         `</table>`;
   }
   if (h.type === 'ug') {
      return `<table style="width:99%" class="table_fine">` +
         `<tr><td>${esc(h.id)}</td><td>${esc(h.name)}</td></tr>` +
         `</table>`;
   }
   return esc(`${h.id} (${h.name})`);
}

export default async function PageInfo(ctx, argsStr) {
   const lang = ctx.lang ?? 'de';
   const opts = parseArgs(argsStr, ctx.params);
   const page = opts.page ?? ctx.params?.page ?? '';

   if (!page) return t('pageinfo_no_page', lang, 'Keine Seite angegeben');

   // Parse: /branch/language/processing/docdir/docfile
   const m = String(page).match(/^\/?([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)\/(.*)$/);
   if (!m) return `<p>${t('pageinfo_bad_path', lang, 'Ungültiger Seitenpfad:')} <code>${esc(page)}</code></p>`;

   const [, branch, language, guipage, docdir, docfile] = m;
   const docPath = `${branch}/${language}/${docdir}`;

   const doc = await queryOne(
      `SELECT publisher::text, audience::text, contribute::text, upload::text,
              owner::text, observer::text,
              title, keywords, id::text, uuid, istemplate AS template, pagetemplate, skin
       FROM is_docs WHERE path = $1`, [docPath]).catch(() => null);

   const parts = [];
   parts.push('<table class="table_fine">');
   parts.push(`<tr><td>URL</td><td>${esc(page)}</td></tr>`);
   parts.push(`<tr><td>Branch</td><td>${esc(branch)}</td></tr>`);
   parts.push(`<tr><td>Language</td><td>${esc(language)}</td></tr>`);
   parts.push(`<tr><td>GUI</td><td>${esc(guipage)}</td></tr>`);
   parts.push(`<tr><td>DocDir</td><td>${esc(docdir)}</td></tr>`);
   parts.push(`<tr><td>DocFile</td><td>${esc(docfile)}</td></tr>`);

   if (!doc) {
      parts.push(`<tr><td>${t('pageinfo_rights', lang, 'Zugriffsrechte')}</td><td>${t('pageinfo_unknown', lang, 'UNBEKANNT')}</td></tr>`);
   } else {
      for (const [key, val] of [
         ['found',    '1'],
         ['Title',    doc.title],
         ['Keywords', doc.keywords],
         ['ID',       doc.id],
         ['UUID',     doc.uuid],
         ['Template', doc.template ? '1' : '0'],
      ]) {
         parts.push(`<tr><td>${esc(key)}</td><td>${esc(val ?? '')}</td></tr>`);
      }

      for (const [label, gid] of [
         ['AG_Audience',   doc.audience],
         ['AG_Publisher',  doc.publisher],
         ['AG_Contribute', doc.contribute],
         ['AG_Upload',     doc.upload],
         ['AG_Owner',      doc.owner],
         ['AG_Observer',   doc.observer],
      ]) {
         const h = gid ? await groupHierarchy(gid) : null;
         parts.push(`<tr><td>${esc(label)}</td><td>${renderGroup(h)}</td></tr>`);
      }
   }

   parts.push('<tr><td></td><td></td></tr>');
   parts.push('</table>');
   return parts.join('\n');
}
