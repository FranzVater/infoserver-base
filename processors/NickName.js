/**
 * @desc  Outputs the session user's nickname.
 * @args  –
 * @example  #[NickName]#
 */
export default async function NickName(ctx) {
   return ctx.session?.nickname ?? '';
}
