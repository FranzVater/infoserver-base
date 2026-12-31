/**
 * @desc  Closes the wiki editor form and textarea elements opened by WikiEditorBegin.
 * @args  –
 * @example  #[WikiEditorEnd]#
 */
export default async function WikiEditorEnd(ctx) {
   switch (ctx.editor ?? '') {
      case 'ace':
         return `</textarea>\n`
              + `  <div id="editor"></div>\n`
              + `</form>\n`;
      case 'tinymce':
         return `</textarea>\n</form>\n`;
      default:
         return '</div>';
   }
}
