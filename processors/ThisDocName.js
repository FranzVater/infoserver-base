/**
 * @desc  Returns the current document's docdir (and optionally docfile) as a plain string.
 * @args  –
 * @example  #[ThisDocName]#
 */
export default async function ThisDocName(ctx) {
   let ret = ctx.docdir ?? '';
   if (ctx.docfile && ctx.docfile !== '_wiki.html') {
      ret += `/${ctx.docfile}`;
   }
   return ret;
}
