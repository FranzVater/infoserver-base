import { readFile, writeFile, chmod } from 'fs/promises';
import path from 'path';
import { readSkinTemplate, safeName } from '../lib/skin.js';
import { guardGetAction } from '../lib/getActions.js';
import { randomUUID } from 'node:crypto';
import { expandCommands } from '../lib/expand.js';
import { queryOne } from '../lib/db.js';
import { config } from '../lib/config.js';
import { loadContext } from '../lib/context.js';
import { checkAccess } from '../lib/session.js';
import { lookupDocsXml } from '../lib/docsxml.js';
import { emptyDocNotice, isBlankContent } from '../lib/docNotice.js';
import { ensureLocalDoc } from '../lib/localDoc.js';

// Token store for editor save validation: uuid → { docdir, docfile }
const editTokens = new Map();

export async function init(ctx) {
   guardGetAction(ctx);
   ctx.viProcessor = 'ct/wikipage.js';
   const { lang, docdir, docfile } = ctx;
   const docPath = `works/${lang}/${docdir}`;
   const row = await queryOne(
      'SELECT title, pagetemplate, skin, audience, uuid, subdocs, doctype FROM is_docs WHERE path = $1',
      [docPath]
   );
   const docsEntry  = lookupDocsXml(`coop${ctx.suffix}`);
   ctx.title        = row?.title        || docdir;
   ctx.pagetemplate = safeName(ctx.params?.pagetemplate) || row?.pagetemplate || docsEntry?.pagetemplate || 'pt_wiki_1';
   ctx.skin         = safeName(ctx.params?.skin)         || row?.skin         || docsEntry?.skin         || 'skin.site';
   ctx.audience     = row?.audience     ?? 0;
   ctx.docInfo      = row ?? {};
   await loadContext(ctx, config.workbase);

   if (ctx.crawlerNoauth) {
      ctx.permissions = 1;
   } else {
      const access = await checkAccess(docPath, ctx.session);
      if (access === 'nosession' || access === 'nopermission') {
         if (ctx.shareGranted) {
            ctx.permissions = ctx.shareGranted; // share-Cookie als Fallback
            ctx.shareMode   = true;             // keine Session → Share-Template
         } else if (access === 'nosession') {
            return 'nosession';
         } else {
            return 'nopermission';
         }
      } else {
         ctx.permissions = access;
      }
   }
   return 'ok';
}

export async function create(ctx) {
   const { lang, docdir, docfile } = ctx;
   const editor = ctx.params?.editor ?? '';

   // Make title available as fragment for #[Title]# in templates
   ctx.fragments.Title = ctx.title ?? docdir;

   const contentPath = path.join(config.workbase, lang, docdir, docfile);

   // Editor save: POST with editorInput → write file, redirect back into editor
   if (editor && (ctx.permissions & 6) && ctx.params?.editorInput !== undefined) {
      const editID = ctx.params?.editID ?? '';
      const token  = editTokens.get(editID);
      if (token && token.docdir === docdir && token.docfile === docfile) {
         editTokens.delete(editID);
         let content = String(ctx.params.editorInput ?? '');
         // TinyMCE wraps processor tags in <p> — unwrap them
         content = content.replace(/<p>\s*#\[/g, '#[').replace(/\]#\s*<\/p>/g, ']#');
         // browsers send textarea text as CRLF; keep the book structure file LF-only
         if (docfile === '_toc.txt') content = content.replace(/\r\n?/g, '\n');
         await ensureLocalDoc(lang, docdir);
         await writeFile(contentPath, content, 'utf8');
         await chmod(contentPath, 0o664);
      }
      // keep the template/skin the editor was opened with, else the default edit template (bare form, no ACE) is used
      const keep = ['pagetemplate', 'skin'].filter(k => ctx.params?.[k])
         .map(k => `&${k}=${encodeURIComponent(ctx.params[k])}`).join('');
      ctx.redirect = `${ctx.url.split('?')[0]}?editor=${editor}${keep}`;
      return '';
   }

   // Read content file
   let rawContent = null;
   try {
      rawContent = await readFile(contentPath, 'utf8');
   } catch { /* fehlt: siehe unten */ }

   // Determine page template (add _edit suffix when editing). Das
   // Editor-Template (mit Upload-Button, Editor-Optik etc.) darf nur bei
   // tatsächlicher Schreibberechtigung geladen werden — sonst wirkt eine
   // schreibgeschützte Seite fälschlich editierbar, obwohl Speichern/Upload
   // serverseitig ohnehin blockiert werden.
   const canEdit  = editor && (ctx.permissions & 6);
   // Share-Modus (keine Session, nur _ps-Cookie): Navigations-freies Template erzwingen
   // (pt_empty bleibt: die Seite liefert ihr ganzes HTML selbst, z.B. TodoDashboard)
   const ptBase   = ctx.shareMode && ctx.pagetemplate !== 'pt_empty' ? 'pt_share_1' : (ctx.pagetemplate ?? 'pt_desktop_1');
   const ptName   = canEdit ? `${ptBase}_edit` : ptBase;
   const skinName = ctx.skin ?? 'skin.site';

   // Eigene _edit-Variante ist optional, sonst gilt pt_desktop_1_edit (Editor ohne Seitenlayout)
   let pageTemplate = await readSkinTemplate(lang, skinName, `${ptName}.html`, { optional: !!canEdit });
   if (!pageTemplate) {
      if (canEdit) {
         pageTemplate = await readSkinTemplate(lang, skinName, 'pt_desktop_1_edit.html')
                     ?? '<html><body>#[WikiEditorBegin]##[Content]##[WikiEditorEnd]#</body></html>';
      } else {
         pageTemplate = '<html><body>#[Content]#</body></html>';
      }
   }

   if (canEdit) {
      // Editor mode: store raw content for Content processor, generate save token
      ctx.pageContent = rawContent ?? '';
      ctx.editor      = editor;
      ctx.editID      = randomUUID();
      editTokens.set(ctx.editID, { docdir, docfile });
      return expandCommands(pageTemplate, ctx);
   }

   // Startseite fehlt oder ist leer, der Ordner hat aber Inhalt (typisch für
   // skin.* und site): Hinweis statt "nicht gefunden" bzw. leerer Seite
   if (docfile === '_wiki.html' && (rawContent === null || isBlankContent(rawContent))) {
      const notice = await emptyDocNotice(ctx, {
         canEdit:  !!(ctx.permissions & 6),
         editHref: `${ctx.url.split('?')[0]}?editor=ace`,
         pageHref: f => f,
      });
      if (notice) rawContent = notice;
   }
   rawContent ??= '<p>Dokument nicht gefunden.</p>';

   // Normal mode: expand content first (supports >Slot redirections), then template
   const expandedContent = await expandCommands(rawContent, ctx);
   if (ctx.redirect) return '';
   ctx.fragments.Content = expandedContent;
   return expandCommands(pageTemplate, ctx);
}
