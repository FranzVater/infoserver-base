/**
 * @desc  Emits the JavaScript initialisation data and widget HTML for the Minutes AJAX editor.
 * @args  [-group <int>  Pre-select a group.]  [-kind <string>  Pre-select a kind (default: sitzung).]
 * @example  #[MinutesLists -group $(groups) -kind sitzung]#
 */
import { query, queryOne } from '../lib/db.js';
import { checkAccess }    from '../lib/session.js';
import { parseArgs }      from '../lib/parseArgs.js';

const esc = s => JSON.stringify(String(s ?? ''));

export default async function MinutesLists(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const group   = opts.group ?? ctx.params?.group ?? '';
   const kind    = opts.kind  ?? ctx.params?.kind  ?? 'sitzung';
   const session = ctx.session;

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
   }

   const ugRows = await query(`SELECT ugid::text AS ugid, nickname FROM is_usergroups ORDER BY nickname`);
   const ugList = ugRows.map(r => ({ symbol: r.ugid, name: r.nickname ?? '' }));

   const lists = {
      persons,
      groups:    ugList,
      orgs:      [],
      topics:    [],
      personRels: ['zuständig','informieren','weitergeben','Autor','Entscheider'],
      groupRels:  ['zuständig','informieren','weitergeben','Teilnehmer'],
      orgRels:    ['Lieferant','zuständig','informieren','Auftraggeber','Partner'],
      topicRels:  ['zugeordnet','betrifft','veranlasst'],
      apptTypes:  ['Erledigen bis','Anrufen','Meeting','Deadline','Wiedervorlage','Präsentation'],
   };

   return `<script>
var DOC=${esc('minutes')};
var KIND=${esc(kind)};
var GROUP=${esc(group)};
var GROUPNAME=${esc(groupName)};
var WRITABLE=${writable};
var LISTS=${JSON.stringify(lists)};
</script>`;
}
