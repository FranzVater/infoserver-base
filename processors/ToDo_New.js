/**
 * @desc  Renders a "New open point" link for members of the specified group that navigates to the ToDo edit page.
 * @args  -groups <int>  Group ID (only group members see the link).
 * @example  #[ToDo_New -groups $(groups)]#
 */
import { parseArgs } from '../lib/parseArgs.js';
import { t }               from '../lib/texts.js';

export default async function ToDo_New(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const groups  = opts.groups ?? ctx.params?.groups ?? '';
   const session = ctx.session;

   if (!groups || !session?.userid) return '';

   const groupId = String(groups).trim();
   if (!/^\d+$/.test(groupId)) return '';

   const userGroups = session.groups ?? [];
   if (!userGroups.includes(groupId) && !userGroups.includes(Number(groupId))) return '';

   const backto = encodeURIComponent(ctx.url ?? '');
   const href = `../portal.todos.edit/_wiki.html?groups=${encodeURIComponent(groupId)}&backto=${backto}`;
   return `<div class="downnavigation" style="margin-top:1em;"><a href="${href}">${t('grpblock_todo_new', ctx.lang ?? 'de')}</a></div>`;
}
