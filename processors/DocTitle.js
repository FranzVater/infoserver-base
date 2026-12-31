/**
 * @desc  Outputs the current document's title from the page context.
 * @args  –
 * @example  #[DocTitle]#
 */
// Equivalent to common_wiki.tcl::DocTitle
export default function DocTitle(ctx) {
   return ctx.title ?? '';
}
