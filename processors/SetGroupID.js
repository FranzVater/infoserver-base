/**
 * @desc  Sets ctx.params.groups from the docdir name pattern group.{id} if not already present in URL params.
 * @args  –
 * @example  #[SetGroupID]#
 */
// Sets ctx.params.groups from the docdir name (pattern: group.{id}).
// Leaves existing ?groups= URL param untouched.
export default async function SetGroupID(ctx) {
   if (ctx.params?.groups) return '';
   const m = ctx.docdir.match(/^group\.(\d+)$/);
   if (m) ctx.params.groups = m[1];
   return '';
}
