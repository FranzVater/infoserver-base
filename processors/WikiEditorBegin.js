/**
 * @desc  Opens the wiki editor form and textarea for the active editor (ace, tinymce, or plain div).
 * @args  –
 * @example  #[WikiEditorBegin]#
 */
import path from 'node:path';
import { esc } from '../lib/formHelper.js';
import { sharedDocTarget } from '../lib/localDoc.js';

// Hinweis über dem Editor, wenn die Seite noch aus infoserver-base geteilt wird:
// beim Speichern legt lib/localDoc.js eine lokale Kopie an
const SHARED_NOTICE = '<div class="warning">Diese Seite stammt aus der gemeinsamen Basis (infoserver-base). '
   + 'Beim Speichern wird für diese Instanz eine lokale Kopie angelegt; '
   + 'spätere Änderungen an der Basis wirken hier dann nicht mehr.</div>\n';

// Standard processor calls offered in the ace editor ("Einfügen"); inserted at the cursor by
// WikiEditorBodyScript. {prompt:[label, default]} values replace the matching ‹n› in the text.
const SNIPPETS = [
   ['doclink',   'Dokument-Link (DocLink)'],
   ['newpage',   'Neue Seite anlegen und verlinken (DocLink)'],
   ['navtile',   'Navigationskachel (NavTile)'],
   ['cloud',     'Cloud-Dateibaum (CloudDocTree)'],
   ['photos',    'Fotos – Verzeichnis (PhotostockDirtree)'],
   ['album',     'Foto-Album (PhotostockAlbum)'],
   ['title',     'Seitentitel (DocTitle)'],
   ['tasks',     'Aufgabenplan (TaskList)'],
];

export default async function WikiEditorBegin(ctx) {
   const url    = (ctx.url ?? '').split('?')[0];
   const editID = ctx.editID ?? '';
   // carry the template/skin the editor was opened with through the POST + redirect
   const keep   = ['pagetemplate', 'skin'].filter(k => ctx.params?.[k])
      .map(k => `&${k}=${encodeURIComponent(ctx.params[k])}`).join('');
   const isHtml = /^\.html?$/i.test(path.extname(ctx.docfile ?? '_wiki.html'));
   const insert = isHtml
      ? `  <select id="aceInsert" title="Standard-Baustein an der Cursorposition einfügen">\n`
      + `    <option value="">Einfügen …</option>\n`
      + SNIPPETS.map(([k, label]) => `    <option value="${k}">${esc(label)}</option>\n`).join('')
      + `  </select>\n`
      : '';
   const notice = (await sharedDocTarget(ctx.lang, ctx.docdir)) ? SHARED_NOTICE : '';
   switch (ctx.editor ?? '') {
      case 'ace':
         return notice + `<form action="${esc(url)}?editor=ace${esc(keep)}" method="post" accept-charset="UTF-8">\n`
              + `  <input type="hidden" name="editID" value="${esc(editID)}">\n`
              + `  <label for="editor">Editor</label>\n`
              + `  <input id="submitbutton" type="submit" value="Dokument abschicken">\n`
              + insert
              + `  <textarea id="editorInput" name="editorInput" style="display:none">`;
      case 'tinymce':
         return notice + `<form action="${esc(url)}?editor=tinymce${esc(keep)}" method="post" accept-charset="UTF-8">\n`
              + `  <input type="hidden" name="editID" value="${esc(editID)}">\n`
              + `  <label for="edit_${esc(editID)}">Editor</label>\n`
              + `  <input id="submitbutton" type="submit" value="Dokument abschicken">\n`
              + `  <textarea id="edit_${esc(editID)}" name="editorInput" style="height:1000px;width:800px">`;
      default:
         return notice + '<div id="editorInput">';
   }
}
