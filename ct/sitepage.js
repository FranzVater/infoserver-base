import { readFile, writeFile, chmod } from 'fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'path';
import { readSkinTemplate, safeName } from '../lib/skin.js';
import { guardGetAction } from '../lib/getActions.js';
import { expandCommands } from '../lib/expand.js';
import { config } from '../lib/config.js';
import { lookupDocsXml } from '../lib/docsxml.js';
import { queryOne } from '../lib/db.js';
import { checkAccess } from '../lib/session.js';
import { emptyDocNotice, isBlankContent } from '../lib/docNotice.js';
import { ensureLocalDoc } from '../lib/localDoc.js';

// Token store for editor save validation
const editTokens = new Map();

const ADMIN_GROUPS = new Set((config.adminAccounts ?? '2005000').split(',').map(s => s.trim()));

function hasEditAccess(session) {
   return (session?.groups ?? []).some(g => ADMIN_GROUPS.has(g));
}

export async function init(ctx) {
   guardGetAction(ctx);
   ctx.viProcessor  = 'ct/sitepage.js';
   const { lang, docdir } = ctx;
   const docPath    = `public/${lang}/${docdir}`;
   const row        = await queryOne('SELECT title, uuid, doctype FROM is_docs WHERE path = $1', [docPath]);
   const docsEntry  = lookupDocsXml(`coop${ctx.suffix}`);
   ctx.pagetemplate = safeName(ctx.params?.pagetemplate) || docsEntry?.pagetemplate || ctx.pagetemplate || 'pt_web_1';
   ctx.skin         = safeName(ctx.params?.skin)         || docsEntry?.skin         || ctx.skin         || 'skin.site';
   ctx.title        = row?.title || '';
   ctx.docInfo      = row ?? {};
   ctx.fragments    ??= {};
   return 'ok';
}

export async function create(ctx) {
   const { lang, docdir, docfile } = ctx;
   const editor      = ctx.params?.editor ?? '';
   const contentPath = path.join(config.workbase, lang, docdir, docfile);

   let rawContent = null;
   try {
      rawContent = await readFile(contentPath, 'utf8');
   } catch { /* fehlt: siehe unten */ }

   // Editor save: POST with editorInput
   if (editor && hasEditAccess(ctx.session) && ctx.params?.editorInput !== undefined) {
      const token = editTokens.get(ctx.params?.editID ?? '');
      if (token && token.docdir === docdir && token.docfile === docfile) {
         editTokens.delete(ctx.params.editID);
         await ensureLocalDoc(lang, docdir);
         await writeFile(contentPath, String(ctx.params.editorInput ?? ''), 'utf8');
         await chmod(contentPath, 0o664);
      }
      ctx.redirect = ctx.url;
      return '';
   }

   // Startseite fehlt oder ist leer: Hinweis auf die enthaltenen Dateien.
   // Öffentliche Seiten zeigen den Ordnerinhalt nur Bearbeitern.
   if (!editor && docfile === '_wiki.html' && hasEditAccess(ctx.session)
       && (rawContent === null || isBlankContent(rawContent))) {
      const notice = await emptyDocNotice(ctx, {
         canEdit:  true,
         editHref: `${ctx.url.split('?')[0]}?editor=ace`,
         pageHref: f => f,
      });
      if (notice) rawContent = notice;
   }

   const ptBase   = ctx.pagetemplate ?? 'pt_web_1';
   const ptName   = (editor && hasEditAccess(ctx.session)) ? `${ptBase}_edit` : ptBase;
   const skinName = ctx.skin || 'skin.site';

   // Eigene _edit-Variante ist optional, sonst gilt pt_desktop_1_edit (Editor ohne Seitenlayout)
   let pageTemplate = await readSkinTemplate(lang, skinName, `${ptName}.html`, { optional: ptName !== ptBase });
   if (!pageTemplate) {
      if (editor) {
         pageTemplate = await readSkinTemplate(lang, skinName, 'pt_desktop_1_edit.html')
                     ?? '<html><body>#[WikiEditorBegin]##[Content]##[WikiEditorEnd]#</body></html>';
      } else {
         pageTemplate = '<html><body>#[Content]#</body></html>';
      }
   }

   // Seitenmenü (PageFunctions): Editor wie beim Speichern oben; „Neue Seite“ nur mit Recht 4
   ctx.canEdit = hasEditAccess(ctx.session);
   if (ctx.canEdit) {
      const access = await checkAccess(`public/${lang}/${docdir}`, ctx.session);
      ctx.permissions = typeof access === 'number' ? access & 4 : 0;
   }

   ctx.fragments.Title = ctx.title || docfile;
   if (!(editor && hasEditAccess(ctx.session))) rawContent ??= '<p>Seite nicht gefunden.</p>';

   if (editor && hasEditAccess(ctx.session)) {
      ctx.pageContent = rawContent ?? '';
      ctx.editor      = editor;
      ctx.editID      = randomUUID();
      editTokens.set(ctx.editID, { docdir, docfile });
      return expandCommands(pageTemplate, ctx);
   }

   const expandedContent = await expandCommands(rawContent, ctx);
   if (ctx.redirect) return '';
   ctx.fragments.Content = expandedContent;
   return expandCommands(pageTemplate, ctx);
}
