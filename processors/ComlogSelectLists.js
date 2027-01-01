/**
 * @desc  Emits the JavaScript initialisation data (persons, groups, kinds) for the Comlog AJAX widget.
 * @args  [-group <int>  Pre-select a group ID.]
 * @example  #[ComlogSelectLists -group $(groups)]#
 */
import { query, queryOne } from '../lib/db.js';
import { checkAccess }     from '../lib/session.js';
import { parseArgs }       from '../lib/parseArgs.js';
import { mayUsePublic } from '../lib/docRights.js';

const esc = s => JSON.stringify(String(s ?? ''));

export default async function ComlogSelectLists(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const group   = opts.group ?? ctx.params?.group ?? '';
   const session = ctx.session;
   const groups  = session?.groups ?? [];

   const gatePerms = await checkAccess('data/comlogs', session);
   const writable  = (typeof gatePerms === 'number' && (gatePerms & 14)) ? 1 : 0;

   let groupName = '';
   if (group && /^\d+$/.test(group)) {
      const gRow = await queryOne('SELECT nickname FROM is_usergroups WHERE ugid = $1', [group]);
      groupName = gRow?.nickname ?? '';
   }

   const personRows = await query(
      `SELECT pid::text AS symbol,
              COALESCE(displayname, TRIM(COALESCE(firstname,'')||' '||COALESCE(name,'')), name) AS name
       FROM is_persons ORDER BY displayname`).catch(() => []);
   const persons = personRows.map(r => ({ symbol: r.symbol, name: r.name ?? '' }));

   const ouRows = await query(
      `SELECT ouid::text AS symbol, name FROM is_ou ORDER BY name`).catch(() => []);
   const ous = ouRows.map(r => ({ symbol: r.symbol, name: r.name ?? '' }));

   const ugRows = await query(
      `SELECT ugid::text AS symbol, nickname AS name FROM is_usergroups ORDER BY nickname`).catch(() => []);
   const usergroups = ugRows.map(r => ({ symbol: r.symbol, name: r.name ?? '' }));

   const pgRows = await query(
      `SELECT pgid::text AS symbol, name FROM is_peergroups ORDER BY name`).catch(() => []);
   const peergroups = pgRows.map(r => ({ symbol: r.symbol, name: r.name ?? '' }));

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

   const ctRows = await query(
      `SELECT numvalue::text AS symbol, text AS name FROM is_symbols
       WHERE realm = 'comlog' AND symbol = 'contact_type'
       ORDER BY position, numvalue`).catch(() => []);
   const contactTypes = ctRows.map(r => ({ symbol: r.symbol, name: r.name ?? '' }));

   const stateRows = await query(
      `SELECT textvalue AS symbol, text AS name FROM is_symbols
       WHERE realm = 'todo' AND symbol = 'state' AND textvalue != 'closed'
       ORDER BY position, numvalue`).catch(() => []);
   const prioRows = await query(
      `SELECT textvalue AS symbol, text AS name FROM is_symbols
       WHERE realm = 'todo' AND symbol = 'priority'
       ORDER BY position, numvalue`).catch(() => []);
   const apptTypeRows = await query(
      `SELECT textvalue AS symbol, text AS name FROM is_symbols
       WHERE symbol = 'appttype' ORDER BY position, numvalue`).catch(() => []);

   const lists = {
      persons,
      ous,
      usergroups,
      peergroups,
      contactTypes,
      permGroups,
      apptTypes:      apptTypeRows.map(r => ({ symbol: r.symbol, name: r.name ?? '' })),
      todoStates:     stateRows.map(r => ({ symbol: r.symbol, name: r.name ?? '' })),
      todoPriorities: prioRows.map(r => ({ symbol: r.symbol, name: r.name ?? '' })),
   };

   return `var DOC=${esc('comlogs')};
var GROUP=${esc(group)};
var GROUPNAME=${esc(groupName)};
var WRITABLE=${writable};
var LISTS=${JSON.stringify(lists)};`;
}
