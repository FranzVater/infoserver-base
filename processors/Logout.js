/**
 * @desc  Terminates the current session and redirects to the public start page.
 * @args  –
 * @example  #[Logout]#
 */
import { deleteSession } from '../lib/session.js';

export default async function Logout(ctx) {
   await deleteSession(ctx.session?.sid);
   ctx.expireSid = true;
   ctx.redirect  = `/coop/public/${ctx.lang ?? 'de'}/pages/site/index.html`;
   return '';
}
