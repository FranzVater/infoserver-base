/**
 * @desc  Emits the JavaScript configuration data for the Threads AJAX widget (thread detail or group list mode).
 * @args  [-group <int>  Group ID to load threads for.]
 * @example  #[ThreadsConfig -group $(groups)]#
 */
import { query, queryOne } from '../lib/db.js';
import { checkAccess }    from '../lib/session.js';
import { parseArgs }      from '../lib/parseArgs.js';
import { t }               from '../lib/texts.js';
import { mayUsePublic }    from '../lib/docRights.js';

const j = s => JSON.stringify(String(s ?? '')) ;

export default async function ThreadsConfig(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const lang    = ctx.lang ?? 'de';
   const session = ctx.session;

   // Thread-ID from URL param (either 'id' or 'thread')
   const rawId   = String(ctx.params?.id ?? ctx.params?.thread ?? '').trim();
   const threadId = /^[0-9a-fA-F-]{12,36}$/.test(rawId) ? rawId : '';

   // Group from URL param
   const group = String(ctx.params?.group ?? '').trim();
   const validGroup = group && /^\d+$/.test(group) ? group : '';

   // Permissions at global gate 'data/threads'
   const gatePerms  = await checkAccess('data/threads', session);
   const writable   = (typeof gatePerms === 'number' && (gatePerms & 6))  ? 1 : 0;
   const isPublisher = (typeof gatePerms === 'number' && (gatePerms & 8)) ? 1 : 0;

   // Current user
   const userId = session?.userid ? String(session.userid) : '';
   let userName = '';
   if (userId) {
      const row = await queryOne(
         `SELECT COALESCE(displayname,
                    NULLIF(TRIM(COALESCE(firstname,'')||' '||COALESCE(name,'')),  ''),
                    login, '') AS name
          FROM is_persons p
          LEFT JOIN is_users u ON u.pid = p.pid
          WHERE p.pid = $1`, [Number(userId)]).catch(() => null);
      userName = row?.name ?? '';
   }

   // Perm-groups: user- and peer-groups the session user belongs to
   const permGroups = [
      ...(mayUsePublic(session) ? [{ symbol: '1', name: t('doctype_sys_public', lang) }] : []),
      { symbol: '2', name: t('doctype_sys_users', lang) },
      { symbol: '3', name: t('doctype_sys_users_guests', lang) },
   ];
   const intGroups  = (session?.groups ?? []).filter(g => /^\d+$/.test(String(g)) && !['1', '2', '3'].includes(String(g)));
   if (intGroups.length) {
      const ugRows = await query(
         `SELECT ugid::text AS id, nickname AS name FROM is_usergroups
          WHERE ugid = ANY($1::bigint[]) ORDER BY nickname`, [intGroups]).catch(() => []);
      for (const r of ugRows) permGroups.push({ symbol: r.id, name: r.name ?? '' });

      const pgRows = await query(
         `SELECT pgid::text AS id, nickname AS name FROM is_peergroups
          WHERE pgid = ANY($1::bigint[]) ORDER BY nickname`, [intGroups]).catch(() => []);
      for (const r of pgRows) permGroups.push({ symbol: r.id, name: r.name ?? '' });
   }

   return `var DOC          = "threads";
var THREAD_ID    = ${threadId ? j(threadId) : 'null'};
var GROUP        = ${validGroup ? j(validGroup) : 'null'};
var WRITABLE     = ${writable};
var IS_PUBLISHER = ${isPublisher};
var USER_ID      = ${userId ? j(userId) : 'null'};
var USER_NAME    = ${j(userName)};
var PERM_GROUPS  = ${JSON.stringify(permGroups)};`;
}
