/**
 * @desc  Outputs the current page's keyword meta string from the page context.
 * @args  –
 * @example  #[Keywords]#
 */
export default async function Keywords(ctx) {
   return ctx.keywords ?? '';
}
