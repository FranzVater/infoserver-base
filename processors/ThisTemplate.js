/**
 * @desc  Returns the active skin/template name for use in CSS/JS href attributes.
 * @args  –
 * @example  #[ThisTemplate]#
 */
// Returns the active skin/template name — used in CSS/JS href attributes
export default function ThisTemplate(ctx) {
   return ctx.skin ?? 'skin.site';
}
