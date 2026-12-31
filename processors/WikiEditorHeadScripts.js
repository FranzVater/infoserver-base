/**
 * @desc  Outputs the HTML head script tags required by the active wiki editor (ace or TinyMCE).
 * @args  –
 * @example  #[WikiEditorHeadScripts]#
 */
export default async function WikiEditorHeadScripts(ctx) {
   switch (ctx.editor ?? '') {
      case 'ace':
         return `      <script src="/public/js/jquery/jquery.js"></script>\n`
              + `      <script src="/public/js/jquery/jquery-ui.js"></script>\n`
              + `      <script src="/public/js/videt/wiki_helpers.js"></script>\n`
              + `      <script src="/public/js/ace-editor/ace.js" charset="utf-8"></script>\n`
              + `      <link href="/public/js/chosen/chosen.css" rel="stylesheet">\n`
              + `      <script src="/public/js/chosen/chosen.jquery.min.js"></script>\n`;
      case 'tinymce':
         return `      <script src="/public/js/jquery/jquery.js"></script>\n`
              + `      <script src="/public/js/jquery/jquery-ui.js"></script>\n`
              + `      <script src="/public/js/videt/wiki_helpers.js"></script>\n`
              + `      <script src="/public/js/tinymce/tinymce.min.js"></script>\n`;
      default:
         return '';
   }
}
