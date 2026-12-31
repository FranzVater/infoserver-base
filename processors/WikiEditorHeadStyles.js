/**
 * @desc  Outputs the HTML head link tags for editor-specific CSS when the wiki editor is active.
 * @args  –
 * @example  #[WikiEditorHeadStyles]#
 */
export default async function WikiEditorHeadStyles(ctx) {
   if (!(ctx.editor ?? '')) return '';
   return `      <link rel="stylesheet" href="/public/js/jquery/css/jquery-ui.css" type="text/css" media="screen">\n`
        + `      <link rel="stylesheet" href="../skin.site/skin/screen.css"       type="text/css" media="screen">\n`
        + `      <link rel="stylesheet" href="../skin.site/skin/editor.css"       type="text/css" media="screen">\n`;
}
