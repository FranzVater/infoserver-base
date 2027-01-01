/**
 * @desc  Returns the language of the shown page (e.g. de), for links that cannot be relative.
 * @args  –
 * @example  #[URLBase]#/works/#[Lang]#/wikipage/skin.site/skin/logo.png
 */
export default function Lang(ctx) {
   return ctx.lang ?? 'de';
}
