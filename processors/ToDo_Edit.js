/**
 * @desc  Create/edit form for a ToDo item with text, responsible, due date, priority, and status fields.
 * @args  [-backto <url>  Return URL after save.]  [-groups <int>  Group ID to assign the todo to.]
 * @example  #[ToDo_Edit -backto _wiki.html -groups $(groups)]#
 */
import { randomUUID } from 'node:crypto';
import { query, queryOne } from '../lib/db.js';
import { parseArgs }       from '../lib/parseArgs.js';
import { t }               from '../lib/texts.js';
import { checkAccess }     from '../lib/session.js';
import { config }          from '../lib/config.js';

const ADMIN_GROUPS = (config.adminAccounts ?? '2005000').split(',').map(s => s.trim());
const LOCKABLE     = { minutes: 'is_minutes', issues: 'is_issues' };

// Rechte am ToDo -> { exists, write, reason }
// Bearbeiten darf, wer im zugehörigen Comlog/Protokoll/Issue schreiben darf, oder wer
// Owner (Person oder Mitglied der Owner-Gruppe), verantwortlich oder Anfragende*r ist.
// In einem festgeschriebenen Protokoll/Issue darf niemand ändern.
async function todoAccess(uuid, session) {
   const groups = (session.groups ?? []).map(String);
   const row = await queryOne(`
      SELECT t.owner, t.responsible, t.responsible2, t.requester,
             cr.container_type, cr.container_id
      FROM   is_todo t
      LEFT JOIN is_chunk_refs cr ON cr.chunk_id = t.chunk_id
      WHERE  t.uuid = $1 LIMIT 1`, [uuid]);
   if (!row) return { exists: false, write: true };

   if (row.container_type && LOCKABLE[row.container_type]) {
      const lk = await queryOne(`SELECT locked FROM ${LOCKABLE[row.container_type]} WHERE id = $1`, [row.container_id]);
      if (lk?.locked) return { exists: true, write: false, reason: 'locked' };
   }
   if (ADMIN_GROUPS.some(g => groups.includes(g))) return { exists: true, write: true };
   if (row.container_type) {
      const perm = await checkAccess(`${row.container_type}/${row.container_id}`, session);
      if (typeof perm === 'number' && (perm & 14)) return { exists: true, write: true };
   }
   const me      = String(session.userid);
   const persons = [row.owner, row.responsible, row.responsible2, row.requester].map(v => String(v ?? ''));
   const write   = persons.includes(me) || groups.includes(String(row.owner ?? ''));
   return { exists: true, write };
}

// Neues ToDo: Owner muss die eigene Person oder eine eigene Gruppe sein
function mayOwn(owner, session) {
   const groups = (session.groups ?? []).map(String);
   const o = String(owner ?? '');
   return !o || o === String(session.userid) || groups.includes(o) || ADMIN_GROUPS.some(g => groups.includes(g));
}

const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

function toInt(v) {
   if (v === '' || v == null) return null;
   const n = Number(v);
   return isNaN(n) ? null : n;
}

function toDate(v) {
   const s = String(v ?? '').slice(0, 10);
   return (!s || s === '0000-00-00') ? null : s;
}

function fmtDate(v) {
   return String(v ?? '').slice(0, 10);
}

function sel(rows, val, emptyLabel) {
   let h = emptyLabel !== undefined ? `<option value="">${esc(emptyLabel)}</option>` : '';
   for (const r of rows) {
      const v  = String(r.value ?? r.id ?? '');
      const t  = esc(r.text ?? r.nickname ?? '');
      const sl = String(val ?? '') === v ? ' selected' : '';
      h += `<option value="${v}"${sl}>${t}</option>`;
   }
   return h;
}

const DB_COLS = ['uuid','owner','responsible','responsible2','text',
                 'date','duedate','donedate','result','state',
                 'observer','requester','priority','donetext','tags'];

const INT_COLS   = new Set(['owner','responsible','responsible2','state','observer','requester','priority']);
const DATE_COLS  = new Set(['date','duedate','donedate']);
const ARRAY_COLS = new Set(['tags']);

export default async function ToDo_Edit(ctx, argsStr) {
   const opts    = parseArgs(argsStr, ctx.params);
   const lang    = ctx.lang ?? 'de';
   const session = ctx.session;
   if (!session?.userid) return `<div class="info">${t('todo_please_login', lang, 'Bitte anmelden.')}</div>`;

   const p        = ctx.params ?? {};
   const uuid     = (p.uuid     ?? opts.uuid     ?? '').trim();
   const backto   = (p.backto   ?? opts.backto   ?? '').trim();
   const mygroups = (p.groups ?? opts.groups ?? p.mygroups ?? opts.mygroups ?? '').trim();
   let   action   = (p.action   ?? '').trim();

   if (!action) action = uuid ? 'editToDo' : 'newToDo';

   // ── Rechteprüfung ─────────────────────────────────────────────────────────
   const noPerm = reason => `<div class="error">${reason === 'locked'
      ? t('todo_locked', lang, 'Das zugehörige Protokoll bzw. Issue ist festgeschrieben, das ToDo kann nicht mehr geändert werden.')
      : t('todo_no_permission', lang, 'Keine Berechtigung, dieses ToDo zu bearbeiten.')}</div>`;
   if (uuid && action !== 'newToDo') {
      const acc = await todoAccess(uuid, session);
      if (acc.exists && !acc.write) return noPerm(acc.reason);
      if (!acc.exists && ['updateToDo', 'deleteToDo', 'deleteConfirmedToDo'].includes(action))
         return `<div class="error">${t('todo_not_found', lang, 'ToDo nicht gefunden.')}</div>`;
   }
   if (action === 'createToDo' && !mayOwn(p.owner, session)) return noPerm();
   if (action === 'updateToDo' && p.owner !== undefined && !mayOwn(p.owner, session)) {
      // Owner nur auf eigene Person/Gruppe umsetzen, unveränderter Owner bleibt erlaubt
      const cur = await queryOne(`SELECT owner FROM is_todo WHERE uuid = $1`, [uuid]);
      if (String(cur?.owner ?? '') !== String(p.owner ?? '')) return noPerm();
   }

   // ── deleteToDo: confirm dialog ────────────────────────────────────────────
   if (action === 'deleteToDo') {
      const ba = backto.replace(/"/g,'&quot;');
      return `<form id="deleteToDo" action="./_wiki.html" method="post" accept-charset="UTF-8">
  <input name="uuid"   type="hidden" value="${esc(uuid)}">
  <input name="backto" type="hidden" value="${ba}">
  <input name="action" type="hidden" value="deleteConfirmedToDo">
</form>
<script>
if (confirm(${JSON.stringify(t('todo_confirm_delete', lang, 'Soll der Eintrag wirklich gelöscht werden?'))}))
   document.getElementById('deleteToDo').submit();
else
   history.back();
</script>`;
   }

   // ── deleteConfirmedToDo ───────────────────────────────────────────────────
   if (action === 'deleteConfirmedToDo') {
      await query('DELETE FROM is_todo WHERE uuid = $1', [uuid]).catch(() => {});
      if (backto) { ctx.redirect = backto; return ''; }
      return `<div class="success">${t('todo_deleted', lang, 'Der Eintrag wurde gelöscht.')}</div>`;
   }

   // ── Load symbol select lists (parallel) ───────────────────────────────────
   const [stateRows, prioRows, groupRows, tagRows] = await Promise.all([
      query(`SELECT numvalue AS value, text FROM is_symbols WHERE realm='todo' AND symbol='state'   ORDER BY position, numvalue`),
      query(`SELECT numvalue AS value, text FROM is_symbols WHERE realm='todo' AND symbol='priority' ORDER BY position, numvalue`),
      query(`SELECT id, nickname FROM is_allnames WHERE id >= 2005000 ORDER BY nickname`),
      query(`SELECT tag_id, label, category FROM is_tags ORDER BY category, sortkey, label`),
   ]);

   // ── If private todo (no group context), add current user as owner option ─────
   let ownerRows = [...groupRows];
   if (!mygroups && session.userid) {
      const personRow = await queryOne(
         `SELECT pid AS id,
                 COALESCE(displayname, TRIM(COALESCE(firstname,'')||' '||COALESCE(name,'')), name) AS nickname
          FROM is_persons WHERE pid = $1`,
         [session.userid]
      );
      if (personRow) ownerRows = [personRow, ...ownerRows];
   }

   // ── Form data initialisation ──────────────────────────────────────────────
   let fd = {};
   for (const k of DB_COLS) fd[k] = ARRAY_COLS.has(k) ? [] : '';
   fd.owner       = mygroups || session.userid;
   fd.responsible = mygroups ? '' : session.userid;
   fd.requester   = session.userid;
   fd.state       = 1;   // neu
   fd.priority  = 4;   // normal
   fd.date      = new Date().toISOString().slice(0, 10);

   // Load from DB if editing (not on create — uuid is pre-generated but not yet in DB)
   if (uuid && action !== 'newToDo' && action !== 'createToDo') {
      const dbRow = await queryOne(`SELECT ${DB_COLS.join(',')} FROM is_todo WHERE uuid = $1`, [uuid]);
      if (dbRow) {
         for (const k of DB_COLS) {
            if (ARRAY_COLS.has(k)) {
               fd[k] = Array.isArray(dbRow[k]) ? dbRow[k] : (dbRow[k] ?? []);
            } else {
               fd[k] = dbRow[k] ?? fd[k];
            }
         }
      } else {
         action = 'newToDo';
      }
   }

   const workUuid = uuid || randomUUID();

   // Override from POST on create / update
   if (action === 'createToDo' || action === 'updateToDo') {
      for (const k of DB_COLS) {
         if (ARRAY_COLS.has(k)) {
            const raw = p[k];
            fd[k] = raw == null ? [] : (Array.isArray(raw) ? raw : String(raw).split(',').map(s => s.trim()).filter(Boolean));
         } else if (p[k] !== undefined) {
            fd[k] = p[k];
         }
      }
   }

   // ── createToDo ───────────────────────────────────────────────────────────
   if (action === 'createToDo') {
      const cols = [], vals = [];
      const push = (k, v) => { if (v !== null) { cols.push(k); vals.push(v); } };
      push('uuid',         workUuid);
      push('owner',        toInt(fd.owner));
      push('responsible',  toInt(fd.responsible));
      push('responsible2', toInt(fd.responsible2));
      push('text',         fd.text || null);
      push('date',         toDate(fd.date));
      push('duedate',      toDate(fd.duedate));
      push('donedate',     toDate(fd.donedate));
      push('result',       fd.result || null);
      push('state',        toInt(fd.state) ?? 1);
      push('observer',     toInt(fd.observer));
      push('requester',    toInt(fd.requester) || toInt(session.userid));
      push('priority',     toInt(fd.priority));
      push('donetext',     fd.donetext || null);
      push('tags',         fd.tags?.length ? fd.tags : []);
      const nums = cols.map((_,i) => `$${i+1}`);
      await query(`INSERT INTO is_todo (${cols.join(',')}) VALUES (${nums.join(',')})`, vals)
         .catch(e => {
            if (e.code === '23505') return; // uuid already exists (retry) — idempotent
            throw new Error(`DB-Fehler beim Anlegen: ${e.message}`);
         });
      if (backto) { ctx.redirect = backto; return ''; }
      // fall through to show edit form for the newly created entry
      action = 'editToDo';
      const newRow = await queryOne(`SELECT ${DB_COLS.join(',')} FROM is_todo WHERE uuid = $1`, [workUuid]);
      if (newRow) for (const k of DB_COLS) fd[k] = ARRAY_COLS.has(k) ? (newRow[k] ?? []) : (newRow[k] ?? '');
   }

   // ── updateToDo ───────────────────────────────────────────────────────────
   if (action === 'updateToDo') {
      const setCols = DB_COLS.filter(k => k !== 'uuid');
      const vals    = setCols.map(k =>
         INT_COLS.has(k)   ? toInt(fd[k]) :
         DATE_COLS.has(k)  ? toDate(fd[k]) :
         ARRAY_COLS.has(k) ? (Array.isArray(fd[k]) ? fd[k] : []) :
         fd[k] || null
      );
      const setClause = setCols.map((k,i) => `${k}=$${i+1}`).join(',');
      await query(`UPDATE is_todo SET ${setClause} WHERE uuid=$${setCols.length+1}`, [...vals, uuid])
         .catch(e => { throw new Error(`DB-Fehler beim Speichern: ${e.message}`); });
      if (backto) { ctx.redirect = backto; return ''; }
   }

   // ── Context banner: Issue, Comlog oder Protokoll? ────────────────────────
   let contextBanner = '';
   try {
      const ctxRow = await queryOne(`
         SELECT cr.container_type, cr.container_id,
                COALESCE(i.title, m.title,
                   CASE cl.subject_type
                      WHEN 'person'    THEN (SELECT displayname FROM is_persons    WHERE pid   = cl.subject_id)
                      WHEN 'ou'        THEN (SELECT name        FROM is_ou         WHERE ouid  = cl.subject_id)
                      WHEN 'usergroup' THEN (SELECT nickname    FROM is_usergroups WHERE ugid  = cl.subject_id)
                      WHEN 'peergroup' THEN (SELECT nickname    FROM is_peergroups WHERE pgid  = cl.subject_id)
                      ELSE NULL
                   END,
                   cr.container_id) AS title
         FROM   is_todo t
         JOIN   is_chunk_refs cr ON cr.chunk_id = t.chunk_id
         LEFT JOIN is_issues  i  ON cr.container_type = 'issues'  AND i.id  = cr.container_id
         LEFT JOIN is_minutes m  ON cr.container_type = 'minutes' AND m.id  = cr.container_id
         LEFT JOIN is_comlogs cl ON cr.container_type = 'comlogs' AND cl.id = cr.container_id
         WHERE  t.uuid = $1 LIMIT 1`, [workUuid]);
      if (ctxRow) {
         const ct    = ctxRow.container_type;
         const label = ct === 'issues' ? 'Issue' : ct === 'comlogs' ? 'Comlog' : 'Protokoll';
         const url   = ct === 'issues'
            ? `/coop/works/de/wikipage/portal.issues/view.html?id=${encodeURIComponent(ctxRow.container_id)}`
            : ct === 'comlogs'
            ? `/coop/works/de/wikipage/portal.admin.comlogs/_wiki.html?id=${encodeURIComponent(ctxRow.container_id)}`
            : `/coop/works/de/wikipage/portal.minutes/view.html?id=${encodeURIComponent(ctxRow.container_id)}`;
         contextBanner = `<div class="todo-context-banner">
  <span class="todo-context-label">${label}:</span>
  <a href="${url}">${esc(ctxRow.title)}</a>
</div>\n`;
      }
   } catch { /* no chunk ref – standalone todo */ }

   // ── Responsible list: group members or all persons as fallback ───────────
   const ownerVal = toInt(fd.owner);
   let respRows = ownerVal
      ? await query(`
         SELECT DISTINCT a.id, a.nickname
         FROM   is_ugmembers m JOIN is_allnames a ON a.id = m.userid
         WHERE  m.ugid = $1
            OR  m.ugid IN (SELECT ugid FROM is_pgmembers WHERE pgid = $1)
         ORDER BY a.nickname`, [ownerVal]).catch(() => [])
      : [];
   if (!respRows.length) {
      respRows = await query(
         `SELECT pid AS id,
                 COALESCE(displayname, TRIM(COALESCE(firstname,'')||' '||COALESCE(name,'')), name) AS nickname
          FROM is_persons ORDER BY name, firstname`).catch(() => []);
   }

   // ── Build form ────────────────────────────────────────────────────────────
   const isNew      = action === 'newToDo' || !uuid;
   const nextAction = isNew ? 'createToDo' : 'updateToDo';
   const ba         = backto.replace(/"/g,'&quot;');
   const uu         = esc(workUuid);

   let html = contextBanner;
   if (backto) {
      html += `<div class="downnavigation" style="margin-bottom:0.5em">
  <a href="${ba}">${t('todo_back', lang, '← Zurück')}</a>
</div>\n`;
   }

   html += `<form action="./_wiki.html" method="post" accept-charset="UTF-8">
<input name="uuid"   type="hidden" value="${uu}">
<input name="backto" type="hidden" value="${ba}">
<input name="action" type="hidden" value="${nextAction}">
<table class="form-table" cellspacing="0" cellpadding="4">
<tr><td colspan="2"><small>${t('todo_field_mustfill', lang, '* = Pflichtfeld')}</small></td></tr>
<tr><td>${t('todo_field_owner', lang, 'Gruppe (Owner)')}</td>
    <td><select name="owner">${sel(ownerRows, fd.owner, '---')}</select></td></tr>
<tr><td>${t('todo_field_text', lang, 'Zu tun *')}</td>
    <td><textarea name="text" rows="5" cols="60">${esc(fd.text)}</textarea></td></tr>
<tr><td>${t('todo_field_date', lang, 'Datum')}</td>
    <td><input type="text" class="datepicker" name="date"     value="${fmtDate(fd.date)}"     size="12"></td></tr>
<tr><td>${t('todo_field_duedate', lang, 'Zieldatum')}</td>
    <td><input type="text" class="datepicker" name="duedate"  value="${fmtDate(fd.duedate)}"  size="12"></td></tr>
<tr><td>${t('todo_field_donedate', lang, 'Fertig-Datum')}</td>
    <td><input type="text" class="datepicker" name="donedate" value="${fmtDate(fd.donedate)}" size="12"></td></tr>
<tr><td>${t('todo_field_status', lang, 'Status *')}</td>
    <td><select name="state">${sel(stateRows, fd.state)}</select></td></tr>
<tr><td>${t('todo_field_priority', lang, 'Priorität *')}</td>
    <td><select name="priority">${sel(prioRows, fd.priority)}</select></td></tr>
<tr><td>${t('todo_field_responsible', lang, 'Verantwortlich')}</td>
    <td><select name="responsible">${sel(respRows, fd.responsible, t('todo_resp_unknown', lang, 'noch nicht bestimmt'))}</select></td></tr>
<tr><td>${t('todo_field_responsible2', lang, 'Verantwortlich 2')}</td>
    <td><select name="responsible2">${sel(respRows, fd.responsible2, t('todo_resp_unknown', lang, 'noch nicht bestimmt'))}</select></td></tr>
<tr><td>${t('todo_field_observer', lang, 'BeobachterInnen')}</td>
    <td><select name="observer">${sel(groupRows, fd.observer, '---')}</select></td></tr>
<tr><td>${t('todo_field_result', lang, 'Ergebnis')}</td>
    <td><textarea name="result"   rows="3" cols="60">${esc(fd.result)}</textarea></td></tr>
<tr><td>${t('todo_field_donetext', lang, 'Erledigt-Text')}</td>
    <td><textarea name="donetext" rows="3" cols="60">${esc(fd.donetext)}</textarea></td></tr>
<tr><td>${t('todo_field_tags', lang, 'Tags')}</td>
    <td>${(function() {
      const selected = new Set((fd.tags ?? []).map(String));
      let s = `<select name="tags" class="chosen-select-multi" multiple style="width:100%">\n`;
      for (const r of tagRows) {
        const label = r.category ? `${esc(r.category)}: ${esc(r.label)}` : esc(r.label);
        s += `<option value="${esc(r.tag_id)}"${selected.has(String(r.tag_id)) ? ' selected' : ''}>${label}</option>\n`;
      }
      return s + `</select>`;
    })()}</td></tr>
<tr><td></td><td>
  <button type="submit" class="btn btn-primary">${isNew ? t('todo_but_create', lang, 'Eintrag anlegen') : t('todo_but_update', lang, 'Änderungen speichern')}</button>`;

   if (!isNew) {
      html += `
  <button type="button" class="btn btn-danger"
    onclick="if(confirm('${t('todo_confirm_delete2', lang, 'Eintrag wirklich löschen?').replace(/'/g, "&#39;")}'))document.getElementById('todo_del_form').submit()">${t('todo_but_delete', lang, 'Eintrag löschen')}</button>`;
   }

   html += `\n</td></tr>\n</table>\n</form>\n`;

   if (!isNew) {
      html += `<form id="todo_del_form" action="./_wiki.html" method="post" accept-charset="UTF-8">
  <input name="uuid"   type="hidden" value="${uu}">
  <input name="backto" type="hidden" value="${ba}">
  <input name="action" type="hidden" value="deleteConfirmedToDo">
</form>\n`;
   }

   return html;
}
