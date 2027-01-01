/**
 * @desc  Create/edit form for a single Aufgabenplan task (group, title, description,
 *        due date, optional externally-fed "currently due" signal token). Needs
 *        contribute on the page; only tasks of the user's own groups (admins: all).
 * @args  [-groups <id,id,…>  Only these groups to choose from (as far as the user is a member; also URL ?groups=,
 *        which TaskList passes on).]  [-backto <url>  Return URL after save/delete (default: ./_wiki.html).]
 * @example  #[TaskForm -groups $(groups) -backto "./_wiki.html"]#
 */
import { query, queryOne } from '../lib/db.js';
import { parseArgs }       from '../lib/parseArgs.js';
import { esc, postOnClick } from '../lib/formHelper.js';
import { randomBytes }     from 'node:crypto';
import { config }          from '../lib/config.js';
import { sessionMemorySet } from '../lib/session.js';
import { taskGroups, isTaskAdmin, groupsParam, restrictGroups } from '../lib/taskGroups.js';
import { t, tf }               from '../lib/texts.js';

function escA(s) {
   return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
}
function inp(name, val, type = 'text', extra = '') {
   return `<input type="${type}" name="${name}" value="${escA(val ?? '')}" ${extra} style="width:100%;">`;
}
function textarea(name, val, rows = 3) {
   return `<textarea name="${name}" rows="${rows}" style="width:100%;">${esc(val ?? '')}</textarea>`;
}
function frow(label, input) {
   return `<tr><td style="width:12em;padding:0.25em 0.5em;vertical-align:top;">${esc(label)}</td>`
        + `<td style="padding:0.25em 0.5em;">${input}</td></tr>\n`;
}
function fmtDate(d) {
   if (!d) return '';
   return String(d).slice(0, 10);
}
function fmtDateTime(d) {
   if (!d) return '';
   return new Date(d).toISOString().slice(0, 16).replace('T', ' ');
}

export default async function TaskForm(ctx, argsStr) {
   const urlP   = ctx.params ?? {};
   const lang   = ctx.lang ?? 'de';
   const opts   = parseArgs(argsStr, urlP);
   const action = urlP.action ?? 'newTask';
   const id     = urlP.id     ?? '';
   const backto = opts.backto ?? urlP.backto ?? './_wiki.html';
   const docdir = ctx.docdir ?? '';
   const perms  = ctx.permissions ?? 0;
   // Formulare gehen an die Seite, in der das Formular steht (edit.html oder die Seite der TaskList)
   const self   = './' + (ctx.docfile || 'edit.html');

   if (!(perms & 4)) {
      return `<div class="error">${t('taskform_no_permission', lang)}</div>`;
   }

   // Gruppen, deren Aufgaben der Benutzer verwalten und die er zuordnen kann
   const sel     = groupsParam(opts, urlP);
   const groups  = restrictGroups(await taskGroups(ctx.session), sel);
   const groupsQ = sel.length ? `&groups=${encodeURIComponent(sel.join(','))}` : '';
   const allowed = new Set(groups.map(g => g.gid));
   const isAdmin = isTaskAdmin(ctx.session) && !sel.length;
   if (!groups.length) {
      return `<div class="error">${t('taskform_no_group', lang)}</div>`;
   }
   const loadTask = async taskId => {
      const row = await queryOne(`SELECT * FROM is_tasks WHERE id = $1 AND docdir = $2`, [taskId, docdir])
         .catch(() => null);
      return row && (isAdmin || allowed.has(String(row.ugid))) ? row : null;
   };

   let out = '';

   // ── deleteTask: confirm dialog ────────────────────────────────────────────
   if (action === 'deleteTask' && id) {
      out += `<form id="delForm" action="${escA(self)}" method="post">
<input type="hidden" name="id"     value="${escA(id)}">
<input type="hidden" name="backto" value="${escA(backto)}">
<input type="hidden" name="groups" value="${escA(sel.join(','))}">
<input type="hidden" name="action" value="deleteConfirmedTask">
</form>
<script>if(confirm('${t('taskform_confirm_delete', lang)}'))document.getElementById('delForm').submit();
else history.back();</script>`;
      return out;
   }

   // ── deleteConfirmedTask ───────────────────────────────────────────────────
   if (action === 'deleteConfirmedTask' && id) {
      if (await loadTask(id))
         await query(`DELETE FROM is_tasks WHERE id = $1 AND docdir = $2`, [id, docdir]).catch(() => {});
      ctx.redirect = backto;
      return '';
   }

   // ── Load or init ──────────────────────────────────────────────────────────
   let task   = {};
   let isEdit = false;

   if ((action === 'editTask' || action === 'saveTask') && id) {
      const row = await loadTask(id);
      if (row) { task = row; isEdit = true; }
      else return `<div class="error">${t('taskform_not_found', lang)}</div>`;
   }

   // ── duplicateTask ─────────────────────────────────────────────────────────
   // Lädt die Quellaufgabe in ein ungespeichertes neues Formular (keine id,
   // kein Signal-Token übernommen — ein Signal gehört zu genau einer Aufgabe).
   if (action === 'duplicateTask' && id) {
      const src = await loadTask(id);
      if (src) {
         task = { ...src };
         delete task.id;
         task.title        = `${src.title} (${t('taskform_copy', lang)})`;
         task.signal_token = null;
         task.signal_active = null;
         task.signal_value  = null;
         task.signal_updated_at = null;
         isEdit = false;
         out += `<div class="info">${esc(tf('taskform_copy_of', lang, { title: src.title }))}</div>\n`;
      } else {
         out += `<div class="error">${t('taskform_dup_not_found', lang)}</div>\n`;
      }
   }

   // ── saveTask ──────────────────────────────────────────────────────────────
   if (action === 'saveTask') {
      const f = urlP;
      const enableSignal = f.enable_signal === 'true';
      const db = {
         ugid:        String(f.ugid ?? ''),
         title:       f.title       ?? '',
         description: f.description || null,
         due_date:    f.due_date    || null,
      };

      if (!allowed.has(db.ugid)) {
         out += `<div class="error">${t('taskform_select_group', lang)}</div>`;
         task = { ...task, ...db };
      } else try {
         if (isEdit) {
            const cols  = Object.keys(db);
            const exprs = cols.map((k, i) => `${k} = $${i + 2}`).join(', ');
            await query(
               `UPDATE is_tasks SET ${exprs}, updated_at = now() WHERE id = $1`,
               [id, ...cols.map(k => db[k])]
            );
            // Signal nachträglich (de)aktivieren
            if (enableSignal && !task.signal_token) {
               await query(`UPDATE is_tasks SET signal_token = $2 WHERE id = $1`, [id, randomBytes(16).toString('hex')]);
            } else if (!enableSignal && task.signal_token) {
               await query(
                  `UPDATE is_tasks SET signal_token = NULL, signal_active = NULL, signal_value = NULL, signal_updated_at = NULL WHERE id = $1`,
                  [id]
               );
            }
            if (ctx.sid) sessionMemorySet(ctx.sid, 'Message', t('tpledit_saved', lang));
            ctx.redirect = backto;
            return '';
         } else {
            const cols   = Object.keys(db);
            const vals   = cols.map(k => db[k]);
            const token  = enableSignal ? randomBytes(16).toString('hex') : null;
            cols.push('docdir', 'signal_token');
            vals.push(docdir, token);
            const nums = cols.map((_, i) => `$${i + 1}`);
            await query(`INSERT INTO is_tasks (${cols.join(',')}) VALUES (${nums.join(',')})`, vals);
            if (ctx.sid) sessionMemorySet(ctx.sid, 'Message', t('taskform_created', lang));
            ctx.redirect = backto;
            return '';
         }
      } catch (e) {
         out += `<div class="error">Datenbankfehler: ${esc(e.message)}</div>`;
      }
   }

   // ── Render form ───────────────────────────────────────────────────────────
   out += `<form action="${escA(self)}" method="post">\n`;
   out += `<input type="hidden" name="id"     value="${escA(String(task.id ?? ''))}">\n`;
   out += `<input type="hidden" name="backto" value="${escA(backto)}">\n`;
   out += `<input type="hidden" name="groups" value="${escA(sel.join(','))}">\n`;
   out += `<input type="hidden" name="action" value="saveTask">\n`;

   out += `<table border="0" cellspacing="0" cellpadding="0" style="width:100%;">\n`;
   let curGroup = String(task.ugid ?? urlP.ugid ?? (groups.length === 1 ? groups[0].gid : ''));
   // Gruppe gelöscht (nur Admins sehen solche Aufgaben): bleibt angezeigt, Speichern verlangt eine andere
   const orphan = isAdmin && isEdit && curGroup && !allowed.has(curGroup);
   if (!orphan && !allowed.has(curGroup)) curGroup = '';
   const groupOpts = orphan ? [...groups, { gid: curGroup, label: curGroup }] : groups;
   out += frow(`${t('ui_col_group', lang)} *`, `<select name="ugid" style="width:100%;">`
      + (curGroup ? '' : `<option value="">${t('ui_select_empty', lang)}</option>`)
      + groupOpts.map(g => `<option value="${escA(g.gid)}"${g.gid === curGroup ? ' selected' : ''}>${esc(g.label)}</option>`).join('')
      + `</select> <span style="color:#666;font-size:0.85em;">${t('taskform_group_hint', lang)}</span>`);
   out += frow(`${t('ui_col_title', lang)} *`, inp('title', task.title));
   out += frow(t('ui_col_descr', lang), textarea('description', task.description, 3));
   out += frow(t('task_col_date', lang), inp('due_date', fmtDate(task.due_date), 'date') + ` <span style="color:#666;font-size:0.85em;">${t('taskform_date_hint', lang)}</span>`);

   const hasSignal = !!task.signal_token;
   out += frow(t('taskform_signal', lang), `<label><input type="checkbox" name="enable_signal" value="true"${hasSignal ? ' checked' : ''}> ${t('taskform_signal_label', lang)}</label>`);

   if (hasSignal) {
      const signalUrl = `https://${config.thisDomain}/node/api/tasks/${task.signal_token}/signal`;
      const curlCmd    = `curl -X POST '${signalUrl}' -H 'Content-Type: application/json' -d '{"active": true, "value": "34% Feuchte"}'`;
      const stateText  = task.signal_updated_at
         ? `${esc(tf('task_signal_last', lang, { time: fmtDateTime(task.signal_updated_at) }))} — ${task.signal_active ? t('task_due', lang) : t('task_not_due', lang)}${task.signal_value ? ` (${esc(task.signal_value)})` : ''}`
         : `${t('task_signal_never', lang)}.`;
      out += `<tr><td></td><td style="padding:0.25em 0.5em;">
<div class="info">
   <p>${stateText}</p>
   <p>${t('taskform_api_call', lang)}</p>
   <div class="code" style="overflow-x:auto;">${esc(curlCmd)}</div>
   <p style="font-size:0.85em;color:#666;">${t('taskform_api_hint', lang)}</p>
</div>
</td></tr>\n`;
   }

   out += `<tr><td colspan="2" style="padding:0.75em 0.5em;">
  <button type="submit" class="action_button">${t('ui_save', lang)}</button>
  &nbsp;
  <a href="${escA(backto)}"><button type="button" class="btn">${t('ui_cancel', lang)}</button></a>`;
   if (isEdit)
      out += ` &nbsp; <a href="${escA(self)}?action=duplicateTask&id=${escA(String(task.id))}${escA(groupsQ)}&backto=${escA(backto)}" onclick="${postOnClick()}" title="${escA(t('taskform_duplicate_title', lang))}">&#x29C9; ${t('taskform_duplicate', lang)}</a>`
           + ` &nbsp; <a href="${escA(self)}?action=deleteTask&id=${escA(String(task.id))}${escA(groupsQ)}&backto=${escA(backto)}" style="color:#c33;margin-left:2em;">${t('taskform_delete', lang)}</a>`;
   out += `\n</td></tr>\n</table>\n</form>\n`;

   return out;
}
