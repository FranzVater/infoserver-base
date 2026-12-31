/**
 * @desc  Displays and clears the one-shot flash message stored in the session (e.g. after a save action).
 * @args  –
 * @example  #[SessionMessage]#
 */
import { sessionMemoryRecall } from '../lib/session.js';

export default async function SessionMessage(ctx) {
   const sid = ctx.session?.sid;
   if (!sid) return '';
   const msg = await sessionMemoryRecall(sid, 'Message', '');
   if (!msg) return '';
   return `<div class="session_msg">${msg}</div>`;
}
