/**
 * @desc  Emits the JavaScript initialisation data (groups, persons, kind options) for the Minutes AJAX widget.
 * @args  [-group <int>  Pre-select a group.]  [-kind <string>  Pre-select a kind (default: sitzung).]
 * @example  #[MinutesSelectLists -group $(groups)]#
 */
import { query, queryOne } from '../lib/db.js';
import { checkAccess }    from '../lib/session.js';
import { parseArgs }      from '../lib/parseArgs.js';
import { mayUsePublic } from '../lib/docRights.js';

const esc = s => JSON.stringify(String(s ?? ''));

export default async function MinutesSelectLists(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const group   = opts.group ?? ctx.params?.group ?? '';
   const kind    = opts.kind  ?? ctx.params?.kind  ?? 'sitzung';
   const session = ctx.session;
   const groups  = session?.groups ?? [];

   const gatePerms = await checkAccess('data/minutes', session);
   const writable  = (typeof gatePerms === 'number' && (gatePerms & 6)) ? 1 : 0;

   let groupName = '';
   if (group && /^\d+$/.test(group)) {
      const gRow = await queryOne('SELECT nickname FROM is_usergroups WHERE ugid = $1', [group]);
      groupName = gRow?.nickname ?? '';
   }

   const persons = [];
   if (group && /^\d+$/.test(group)) {
      const pRows = await query(
         `SELECT p.pid::text AS pid, COALESCE(p.displayname, TRIM(COALESCE(p.firstname,'')||' '||COALESCE(p.name,'')), p.name) AS name
          FROM is_persons p JOIN is_ugmembers m ON m.userid = p.pid
          WHERE m.ugid = $1 ORDER BY p.name, p.firstname`, [group]);
      for (const r of pRows) persons.push({ symbol: r.pid, name: r.name ?? '' });
   } else {
      const pRows = await query(
         `SELECT pid::text AS pid, COALESCE(displayname, TRIM(COALESCE(firstname,'')||' '||COALESCE(name,'')), name) AS name
          FROM is_persons ORDER BY name, firstname`);
      for (const r of pRows) persons.push({ symbol: r.pid, name: r.name ?? '' });
   }

   const ugRows = await query(`SELECT ugid::text AS ugid, nickname FROM is_usergroups ORDER BY nickname`);
   const ugList = ugRows.map(r => ({ symbol: r.ugid, name: r.nickname ?? '' }));

   const permGroups = [];
   const intGroups  = groups.filter(g => /^\d+$/.test(g));
   if (intGroups.length) {
      const ugm = await query(
         `SELECT ugid::text AS id, nickname AS name FROM is_usergroups WHERE ugid = ANY($1::bigint[]) ORDER BY nickname`,
         [intGroups]);
      for (const r of ugm) if (r.id !== '1' || mayUsePublic(ctx.session)) permGroups.push({ symbol: r.id, name: r.name ?? '' });
      const pgm = await query(
         `SELECT pgid::text AS id, nickname AS name FROM is_peergroups WHERE pgid = ANY($1::bigint[]) ORDER BY nickname`,
         [intGroups]);
      for (const r of pgm) if (r.id !== '1' || mayUsePublic(ctx.session)) permGroups.push({ symbol: r.id, name: r.name ?? '' });
   }

   const symRows = await query(
      `SELECT symbol, textvalue, text FROM is_symbols
       WHERE realm = 'minutes'
       ORDER BY symbol, numvalue`).catch(() => []);

   const stateRows = await query(
      `SELECT numvalue AS symbol, text AS label FROM is_symbols
       WHERE realm = 'todo' AND symbol = 'state'
       ORDER BY numvalue`).catch(() => []);
   const prioRows = await query(
      `SELECT textvalue AS symbol, text AS label FROM is_symbols
       WHERE realm = 'todo' AND symbol = 'priority'
       ORDER BY numvalue`).catch(() => []);
   const teamRows = await query(
      `SELECT ugid::text AS ugid, COALESCE(nickname, name) AS name
       FROM is_usergroups WHERE isteam = true ORDER BY nickname, name`).catch(() => []);

   const lists = {
      persons,
      groups:         ugList,
      orgs:           [],
      topics:         [],
      personRels:     symRows.filter(r=>r.symbol==='personrel').map(r=>({symbol:r.textvalue,name:r.text})),
      groupRels:      symRows.filter(r=>r.symbol==='grouprel' ).map(r=>({symbol:r.textvalue,name:r.text})),
      orgRels:        symRows.filter(r=>r.symbol==='orgrel'   ).map(r=>({symbol:r.textvalue,name:r.text})),
      topicRels:      symRows.filter(r=>r.symbol==='topicrel' ).map(r=>({symbol:r.textvalue,name:r.text})),
      apptTypes:      symRows.filter(r=>r.symbol==='appttype' ).map(r=>({symbol:r.textvalue,name:r.text})),
      permGroups,
      todoStates:     stateRows.map(r => ({ symbol: String(r.symbol), name: r.label ?? '' })),
      todoPriorities: prioRows.map(r => ({ symbol: r.symbol, name: r.label ?? '' })),
      teams:          teamRows.map(r => ({ symbol: r.ugid, name: r.name ?? '' })),
   };

   return `var DOC=${esc('minutes')};
var KIND=${esc(kind)};
var GROUP=${esc(group)};
var GROUPNAME=${esc(groupName)};
var WRITABLE=${writable};
var LISTS=${JSON.stringify(lists)};`;
}
