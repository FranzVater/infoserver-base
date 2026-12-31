/**
 * @desc  Renders a docdir-scoped task list ("Aufgabenplan"). Every task belongs to a
 *        group (user group or PeerGroup): only its members see it and can sign up
 *        (multiple people per task). Users with contribute on the page create, edit
 *        and delete the tasks of their own groups; admins see and manage all.
 *        Optional externally-fed "currently due" signal per task.
 * @args  [-groups <id,id,…>  Only tasks of these groups (as far as the user is a member; also URL ?groups=).]
 *        [-backto <url>  Return URL after edit actions (default: ./_wiki.html).]
 * @example  #[TaskList -groups $(groups) -backto "./_wiki.html"]#
 */
import { query, queryOne } from '../lib/db.js';
import { parseArgs }       from '../lib/parseArgs.js';
import { esc, postOnClick, ICON_PENCIL } from '../lib/formHelper.js';
import { sessionMemorySet } from '../lib/session.js';
import { taskGroups, isTaskAdmin, groupsParam, restrictGroups } from '../lib/taskGroups.js';
import TaskForm from './TaskForm.js';

// Aktionen des Formulars: TaskList zeigt dann TaskForm an ihrer Stelle, die Seite braucht kein edit.html
const FORM_ACTIONS = new Set(['newTask', 'editTask', 'saveTask', 'duplicateTask', 'deleteTask', 'deleteConfirmedTask']);

function escA(s) {
   return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}
function fmtDate(d) {
   if (!d) return '';
   return String(d).slice(0, 10).split('-').reverse().join('.');
}
function fmtDateTime(d) {
   if (!d) return '';
   return new Date(d).toISOString().slice(0, 16).replace('T', ' ');
}

function signalBadge(t) {
   if (!t.signal_token) return '';
   if (t.signal_updated_at) {
      const ageMs   = Date.now() - new Date(t.signal_updated_at).getTime();
      const staleMs = (t.signal_stale_after_seconds ?? 172800) * 1000;
      if (ageMs > staleMs) {
         return `<span title="Letztes Signal: ${esc(fmtDateTime(t.signal_updated_at))}">&#10067; kein aktuelles Signal</span>`;
      }
   } else {
      return `<span title="Noch kein Signal empfangen">&#10067; kein aktuelles Signal</span>`;
   }
   const label = t.signal_value ? esc(t.signal_value) : (t.signal_active ? 'fällig' : 'nicht fällig');
   return t.signal_active
      ? `<span style="color:#1a7a1a;" title="${esc(fmtDateTime(t.signal_updated_at))}">&#128994; ${label}</span>`
      : `<span style="color:#888;" title="${esc(fmtDateTime(t.signal_updated_at))}">&#9898; ${label}</span>`;
}

export default async function TaskList(ctx, argsStr) {
   const urlP    = ctx.params ?? {};
   const opts    = parseArgs(argsStr, urlP);
   const backto  = opts.backto ?? urlP.backto ?? './_wiki.html';
   const docdir  = ctx.docdir ?? '';
   const lang    = ctx.lang ?? 'de';
   const perms   = ctx.permissions ?? 0;
   const canEdit = !!(perms & 4);   // contribute: Aufgaben der eigenen Gruppen anlegen/bearbeiten
   const pid     = ctx.session?.userid ? String(ctx.session.userid) : '';
   // Eintragen darf jedes Mitglied der Gruppe, der die Aufgabe gehört
   const myGroups = (ctx.session?.groups ?? []).map(String);
   const isMember = t => !!pid && myGroups.includes(String(t.ugid));

   const action  = urlP.action ?? '';
   const taskId  = urlP.task_id ?? '';

   if (FORM_ACTIONS.has(action)) return TaskForm(ctx, argsStr);
   const self = './' + (ctx.docfile || '_wiki.html');

   let out = '';

   // ── signup / withdraw ───────────────────────────────────────────────────
   if (action === 'signup' && taskId && pid) {
      const task = await queryOne(`SELECT ugid FROM is_tasks WHERE id = $1 AND docdir = $2`, [taskId, docdir])
         .catch(() => null);
      if (task && isMember(task)) {
         await query(
            `INSERT INTO is_task_signups (task_id, person_id) VALUES ($1, $2)
             ON CONFLICT (task_id, person_id) DO NOTHING`,
            [taskId, pid]
         ).catch(e => ctx.sid && sessionMemorySet(ctx.sid, 'Message', `Eintragen fehlgeschlagen: ${e.message}`));
      } else if (ctx.sid) {
         sessionMemorySet(ctx.sid, 'Message', 'Eintragen nur für Mitglieder der Gruppe dieser Aufgabe.');
      }
      ctx.redirect = backto;
      return '';
   }
   if (action === 'withdraw' && taskId && pid) {
      await query(`DELETE FROM is_task_signups WHERE task_id = $1 AND person_id = $2`, [taskId, pid])
         .catch(e => ctx.sid && sessionMemorySet(ctx.sid, 'Message', `Austragen fehlgeschlagen: ${e.message}`));
      ctx.redirect = backto;
      return '';
   }

   // ── load tasks (own groups, admins: all) + signups ───────────────────────
   const sel         = groupsParam(opts, urlP);
   const groups      = restrictGroups(await taskGroups(ctx.session), sel);
   const groupLabels = new Map(groups.map(g => [g.gid, g.label]));
   // Auswahl an das Formular weitergeben (dort nur diese Gruppen zur Auswahl)
   const groupsQ     = sel.length ? `&groups=${encodeURIComponent(sel.join(','))}` : '';
   const tasks = await query(
      `SELECT id, ugid, title, description, due_date, signal_token, signal_active, signal_value,
              signal_updated_at, EXTRACT(EPOCH FROM signal_stale_after) AS signal_stale_after_seconds
       FROM is_tasks WHERE docdir = $1 AND ($2 OR ugid = ANY($3::bigint[]))
       ORDER BY due_date NULLS LAST, title`,
      [docdir, isTaskAdmin(ctx.session) && !sel.length, groups.map(g => g.gid)]
   );

   const signups = tasks.length
      ? await query(
           `SELECT su.task_id, su.person_id,
                   TRIM(CONCAT_WS(' ', p.firstname, p.name)) AS name
            FROM is_task_signups su
            JOIN is_persons p ON p.pid = su.person_id
            WHERE su.task_id = ANY($1::uuid[])
            ORDER BY su.signed_up_at`,
           [tasks.map(t => t.id)]
        )
      : [];
   const signupsByTask = new Map();
   for (const s of signups) {
      if (!signupsByTask.has(s.task_id)) signupsByTask.set(s.task_id, []);
      signupsByTask.get(s.task_id).push(s);
   }

   if (canEdit && groups.length) {
      out += `<div style="margin-bottom:1em;"><a class="btn btn-primary" href="${escA(self)}?action=newTask${escA(groupsQ)}&backto=${escA(backto)}">`
           + `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`
           + ` Aufgabe anlegen</a></div>\n`;
   }

   if (!tasks.length) {
      out += `<p class="text-muted">(noch keine Aufgaben)</p>\n`;
      return out;
   }

   out += `<table class="table_fine" style="width:100%;">\n`
        + `<tr><th>Titel</th><th>Beschreibung</th><th>Gruppe</th><th>Datum</th><th>Signal</th><th>Trägt sich ein</th><th></th>${canEdit ? '<th></th>' : ''}</tr>\n`;

   for (const t of tasks) {
      const mine     = signupsByTask.get(t.id)?.some(s => s.person_id === pid) ?? false;
      const names    = (signupsByTask.get(t.id) ?? []).map(s => esc(s.name)).join(', ') || '<span class="text-muted">–</span>';
      const joinLink = !(mine || isMember(t)) ? '' : mine
         ? `<a href="./_wiki.html?action=withdraw&task_id=${escA(t.id)}&backto=${escA(backto)}" onclick="${postOnClick('Von dieser Aufgabe austragen?')}">Austragen</a>`
         : `<a class="btn btn-sm btn-primary" href="./_wiki.html?action=signup&task_id=${escA(t.id)}&backto=${escA(backto)}" onclick="${postOnClick()}">Ich übernehme das</a>`;
      const editCell = canEdit
         ? `\n  <td><a href="${escA(self)}?action=editTask&id=${escA(t.id)}${escA(groupsQ)}&backto=${escA(backto)}" title="Bearbeiten" aria-label="Bearbeiten">${ICON_PENCIL}</a></td>`
         : '';

      out += `<tr>
  <td>${esc(t.title)}</td>
  <td>${esc(t.description ?? '').replace(/\r?\n/g, '<br>')}</td>
  <td>${esc(groupLabels.get(String(t.ugid)) ?? String(t.ugid))}</td>
  <td>${esc(fmtDate(t.due_date)) || '<span class="text-muted">laufend</span>'}</td>
  <td>${signalBadge(t)}</td>
  <td>${names}</td>
  <td style="white-space:nowrap;">${joinLink}</td>${editCell}
</tr>\n`;
   }
   out += `</table>\n`;

   return out;
}
