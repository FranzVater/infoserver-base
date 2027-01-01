/**
 * @desc  Opens the wiki editor form and textarea for the active editor (ace, tinymce, or plain div).
 * @args  –
 * @example  #[WikiEditorBegin]#
 */
import path from 'node:path';
import { esc } from '../lib/formHelper.js';
import { sharedDocTarget } from '../lib/localDoc.js';
import { t }               from '../lib/texts.js';

// Hinweis über dem Editor, wenn die Seite noch aus infoserver-base geteilt wird:
// beim Speichern legt lib/localDoc.js eine lokale Kopie an
const sharedNotice = lang => `<div class="warning">${t('editor_shared_notice', lang)}</div>\n`;

// Standard processor calls offered in the ace editor ("Einfügen"); inserted at the cursor by
// WikiEditorBodyScript. {prompt:[label, default]} values replace the matching ‹n› in the text.
// Bausteine im Menü „Einfügen …“; Beschriftung: is_texts editor_snippet_<key>
const SNIPPETS = ['doclink', 'newpage', 'navtile', 'cloud', 'photos', 'album', 'title', 'tasks'];

export default async function WikiEditorBegin(ctx) {
   const url    = (ctx.url ?? '').split('?')[0];
   const lang   = ctx.lang ?? 'de';
   const editID = ctx.editID ?? '';
   // carry the template/skin the editor was opened with through the POST + redirect
   const keep   = ['pagetemplate', 'skin'].filter(k => ctx.params?.[k])
      .map(k => `&${k}=${encodeURIComponent(ctx.params[k])}`).join('');
   const isHtml = /^\.html?$/i.test(path.extname(ctx.docfile ?? '_wiki.html'));
   const insert = isHtml
      ? `  <select id="aceInsert" title="${esc(t('editor_insert_title', lang))}">\n`
      + `    <option value="">${esc(t('editor_insert', lang))}</option>\n`
      + SNIPPETS.map(k => `    <option value="${k}">${esc(t(`editor_snippet_${k}`, lang))}</option>\n`).join('')
      + `  </select>\n`
      : '';
   const notice = (await sharedDocTarget(ctx.lang, ctx.docdir)) ? sharedNotice(lang) : '';
   switch (ctx.editor ?? '') {
      case 'ace':
         return notice + `<form action="${esc(url)}?editor=ace${esc(keep)}" method="post" accept-charset="UTF-8">\n`
              + `  <input type="hidden" name="editID" value="${esc(editID)}">\n`
              + `  <label for="editor">Editor</label>\n`
              + `  <input id="submitbutton" type="submit" value="${esc(t('editor_submit', lang))}">\n`
              + insert
              + `  <textarea id="editorInput" name="editorInput" style="display:none">`;
      case 'tinymce':
         return notice + `<form action="${esc(url)}?editor=tinymce${esc(keep)}" method="post" accept-charset="UTF-8">\n`
              + `  <input type="hidden" name="editID" value="${esc(editID)}">\n`
              + `  <label for="edit_${esc(editID)}">Editor</label>\n`
              + `  <input id="submitbutton" type="submit" value="${esc(t('editor_submit', lang))}">\n`
              + `  <textarea id="edit_${esc(editID)}" name="editorInput" style="height:1000px;width:800px">`;
      default:
         return notice + '<div id="editorInput">';
   }
}
