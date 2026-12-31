// Gruppen für den Aufgabenplan (TaskList, TaskForm): eine Aufgabe gehört einer
// Benutzergruppe oder PeerGroup (is_tasks.ugid). Sehen und eintragen dürfen nur deren
// Mitglieder; wer auf der Seite contribute hat, verwaltet die Aufgaben seiner Gruppen.
// Admin-Accounts sehen und verwalten alle Aufgaben und können jede Gruppe zuordnen.
import { query } from './db.js';
import { config } from './config.js';

const ADMIN_GROUPS = String(config.adminAccounts ?? '2005000').split(',').map(s => s.trim());

export function isTaskAdmin(session) {
   const groups = (session?.groups ?? []).map(String);
   return ADMIN_GROUPS.some(g => groups.includes(g));
}

// Gruppen, deren Aufgaben der Benutzer sieht und die er zuordnen kann: [{ gid, label }]
// (Pseudo-Gruppen und die eigene Person ausgenommen, Admins: alle Gruppen)
export async function taskGroups(session) {
   if (!session?.userid) return [];
   const all  = isTaskAdmin(session);
   const gids = (session.groups ?? []).map(String).filter(g => /^\d+$/.test(g));
   if (!all && !gids.length) return [];
   const rows = await query(
      `SELECT gid::text AS gid, label FROM (
          SELECT ugid AS gid, COALESCE(NULLIF(nickname, ''), name) AS label FROM is_usergroups
          UNION ALL
          SELECT pgid, COALESCE(NULLIF(nickname, ''), name) FROM is_peergroups
       ) g
       WHERE $1 OR gid = ANY($2::bigint[])
       ORDER BY label`,
      [all, gids]
   );
   return rows;
}

// -groups <id,id,…> (Argument oder URL-Parameter, wie TodoList): nur diese Gruppen, soweit
// sie der Benutzer sehen darf. Liefert die ausgewählten IDs ([] = keine Einschränkung).
export function groupsParam(opts, urlP) {
   return String(opts.groups ?? urlP.groups ?? '').split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s));
}
export function restrictGroups(groups, sel) {
   return sel.length ? groups.filter(g => sel.includes(g.gid)) : groups;
}
