/**
 * @desc  Sets ctx.params.user and ctx.params.groups from the docdir pattern user.{id} or the active session.
 * @args  –
 * @example  #[SetUserID]#
 */
// Sets ctx.params.user and ctx.params.groups from docdir / session.
// Leaves existing URL params untouched so they take precedence.
export default async function SetUserID(ctx) {
   if (!ctx.params) ctx.params = {};
   if (!ctx.params.user) {
      const m = ctx.docdir.match(/^user\.(\d+)$/);
      if (m) ctx.params.user = m[1];
      else if (ctx.session?.userid) ctx.params.user = String(ctx.session.userid);
   }
   if (!ctx.params.groups && ctx.session?.groups) {
      const gids = ctx.session.groups.filter(g => /^\d+$/.test(g) && BigInt(g) > 0n);
      if (gids.length) ctx.params.groups = gids.join(',');
   }
   return '';
}
