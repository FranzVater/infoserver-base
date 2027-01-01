// AJAX handlers for /ajax/v1.0/issues/*
// Mirrors siteadmin/ajax/issues.tcl

import { readdir, unlink as fsUnlink, stat as fsStat, rm as fsRm } from 'node:fs/promises';
import path                from 'node:path';
import { query, queryOne, beginTransaction } from '../db.js';
import { checkAccess }     from '../session.js';
import { config }          from '../config.js';
import { publicDenied } from '../docRights.js';

const PUBLIC_MSG = '„Öffentlich“ darf nur mit dem Recht may_openfor_public vergeben werden';

const ok    = (records) => ({ Result: 'OK', Records: records });
const okMsg = (msg = '') => ({ Result: 'OK', Message: msg });
const err   = (msg)     => ({ Result: 'ERROR', Message: msg });

function groupList(session) {
   const groups = (session?.groups ?? []).filter(g => /^\d+$/.test(g) && BigInt(g) > 0n);
   return groups.length ? groups.join(',') : '0';
}

async function recordPerms(docPath, session) {
   const p = await checkAccess(docPath, session);
   if (typeof p !== 'number') return 0;
   return p;
}

// Anhänge hängen am einzelnen Sachstand (is_chunks-Zeile), nicht am ganzen
// Issue. Berechtigung richtet sich trotzdem nach dem Issue, das den Sachstand
// referenziert — is_chunks selbst hat kein eigenes Rechtemodell. issueId wird
// vom Aufrufer explizit mitgegeben (statt über is_chunk_refs aufgelöst), damit
// Anhänge schon während des Komponierens eines neuen Sachstands hochgeladen
// werden können, bevor dafür überhaupt eine is_chunk_refs-Zeile existiert.
export function chunkFilesDir(chunkId) {
   return path.join(config.workbase, 'de', `issue_chunk.${chunkId}`);
}

async function upsertDocEntry({ docpath, doctype, id, title, audience, contribute, publisher }) {
   const ownerAccount = config.ownerAccount ? String(config.ownerAccount) : null;
   const exists = await queryOne('SELECT 1 FROM is_docs WHERE path = $1', [docpath]);
   if (!exists) {
      await query(
         `INSERT INTO is_docs (path, doctype, uuid, title, audience, contribute, publisher, owner)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
         [docpath, doctype, id, title || null,
          audience || null, contribute || null, publisher || null, ownerAccount]);
   } else {
      const sets = ['uuid = $1'];
      const vals = [id];
      let i = 2;
      if (title)        { sets.push(`title      = $${i++}`); vals.push(title);        }
      if (audience)     { sets.push(`audience   = $${i++}`); vals.push(audience);     }
      if (contribute)   { sets.push(`contribute = $${i++}`); vals.push(contribute);   }
      if (publisher)    { sets.push(`publisher  = $${i++}`); vals.push(publisher);    }
      if (ownerAccount) { sets.push(`owner      = $${i++}`); vals.push(ownerAccount); }
      vals.push(docpath);
      await query(`UPDATE is_docs SET ${sets.join(', ')} WHERE path = $${i}`, vals);
   }
}


// ── GET /ajax/v1.0/issues/issues  (list) ─────────────────────────────────────

export async function getList(session, params) {
   const glist  = groupList(session);
   const kind   = params.kind   ?? '';
   const group  = /^\d+$/.test(params.group ?? '') ? params.group : '';
   const status = params.status ?? '';
   let limit    = parseInt(params.limit  ?? '50', 10);
   let offset   = parseInt(params.offset ?? '0',  10);
   if (isNaN(limit)  || limit  < 1) limit  = 50;
   if (isNaN(offset) || offset < 0) offset = 0;
   if (limit > 500) limit = 500;

   const where = [];
   const vals  = [];
   if (kind && kind !== '*')   { where.push(`i.kind = $${vals.length+1}`);   vals.push(kind);   }
   if (group)                  { where.push(`d.audience = $${vals.length+1}`); vals.push(group); }
   if (status && status !== '*') { where.push(`i.status = $${vals.length+1}`); vals.push(status); }

   const rows = await query(`
      SELECT i.id, i.title,
             COALESCE(i.kind,   'issue')         AS kind,
             COALESCE(i.status, 'open')           AS status,
             CASE WHEN COALESCE(i.locked, false)
                  THEN true ELSE false END        AS locked,
             COUNT(DISTINCT r.chunk_id)::int      AS chunk_count,
             COALESCE(SUM(CASE WHEN t.state != 9 THEN 1 ELSE 0 END), 0)::int AS open_todo_count,
             i.updated_at::text                   AS updated_at
      FROM   is_issues i
      JOIN   is_docs d ON d.path = 'issues/' || i.id
      LEFT JOIN is_chunk_refs r ON r.container_type = 'issues' AND r.container_id = i.id
      LEFT JOIN is_todo t ON t.chunk_id = r.chunk_id
      WHERE  (   d.audience   IN (${glist})
              OR d.contribute IN (${glist})
              OR d.owner      IN (${glist})
              OR d.publisher  IN (${glist})
              OR d.observer   IN (${glist}))
      ${where.length ? `AND ${where.join(' AND ')}` : ''}
      GROUP  BY i.id, i.title, i.kind, i.status, i.locked, i.updated_at
      ORDER  BY i.updated_at DESC NULLS LAST
      LIMIT  ${limit} OFFSET ${offset}`, vals);

   return ok(rows.map(r => ({
      id:            String(r.id),
      title:         r.title ?? '',
      kind:          r.kind  ?? 'issue',
      status:        r.status ?? 'open',
      locked:        Boolean(r.locked),
      chunkCount:    Number(r.chunk_count ?? 0),
      openTodoCount: Number(r.open_todo_count ?? 0),
      updatedAt:     r.updated_at ?? '',
   })));
}


// ── GET /ajax/v1.0/issues/issues/:id  (single) ───────────────────────────────

export async function getSingle(id, session) {
   const perm = await recordPerms(`issues/${id}`, session);
   if (!perm) return err('Keine Leseberechtigung für dieses Issue');

   const rows = await query(`
      SELECT i.id, i.title,
             COALESCE(i.kind,   'issue')         AS kind,
             COALESCE(i.status, 'open')           AS status,
             COALESCE(i.intro, '')               AS intro,
             COALESCE(i.footer_title, '')         AS footer_title,
             COALESCE(i.footer_text, '')          AS footer_text,
             CASE WHEN COALESCE(i.locked, false)
                  THEN true ELSE false END        AS locked,
             COALESCE(d.audience::text,   '0')    AS audience,
             COALESCE(d.contribute::text, '0')    AS contribute,
             COALESCE(d.publisher::text,  '0')    AS publisher,
             COALESCE(
                jsonb_agg(
                   jsonb_build_object(
                      'id',          c.id,
                      'title',       c.title,
                      'text',        c.text,
                      'tags',        to_jsonb(c.tags),
                      'searchterms', to_jsonb(c.searchterms),
                      'persons',     COALESCE(c.data->'persons','[]'::jsonb),
                      'groups',      COALESCE(c.data->'groups', '[]'::jsonb),
                      'orgs',        COALESCE(c.data->'orgs',   '[]'::jsonb),
                      'topics',      COALESCE(c.data->'topics', '[]'::jsonb),
                      'createdAt',   c.created_at,
                      'todos', (
                         SELECT COALESCE(jsonb_agg(
                            jsonb_build_object(
                               'uuid',         t.uuid,
                               'task',         t.text,
                               'personSymbol', COALESCE(t.responsible::text, ''),
                               'person',       COALESCE(tp.displayname, t.responsible::text, ''),
                               'due',          COALESCE(t.duedate::text, ''),
                               'state',        t.state,
                               'priority',     t.priority,
                               'donedate',     COALESCE(t.donedate::text, ''),
                               'relorder',     COALESCE(t.relorder, 0)
                            ) ORDER BY t.relorder NULLS LAST, t.duedate NULLS LAST
                         ), '[]'::jsonb)
                         FROM is_todo t
                         LEFT JOIN is_persons tp ON tp.pid = t.responsible
                         WHERE t.chunk_id = c.id AND t.state != 9
                      ),
                      'appointments', (
                         SELECT COALESCE(jsonb_agg(
                            jsonb_build_object(
                               'uuid',     a.id, 'title', a.title,
                               'relation', a.relation,
                               'datetime', COALESCE(CASE WHEN (EXTRACT(EPOCH FROM a.appt_dt)::bigint) % 86400 = 0 THEN to_char(a.appt_dt AT TIME ZONE 'UTC', 'YYYY-MM-DD') ELSE to_char(a.appt_dt AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD"T"HH24:MI') END, '')
                            ) ORDER BY a.appt_dt NULLS LAST
                         ), '[]'::jsonb)
                         FROM is_appointments a WHERE a.chunk_id = c.id
                      )
                   ) ORDER BY r.sort_order
                ) FILTER (WHERE c.id IS NOT NULL),
                '[]'::jsonb
             )::text AS chunks
      FROM   is_issues i
      LEFT   JOIN is_docs d ON d.path = 'issues/' || i.id
      LEFT   JOIN is_chunk_refs r ON r.container_type = 'issues' AND r.container_id = i.id
      LEFT   JOIN is_chunks c ON c.id = r.chunk_id
      WHERE  i.id = $1
      GROUP  BY i.id, i.title, i.kind, i.status,
                i.intro, i.footer_title, i.footer_text, i.locked,
                d.audience, d.contribute, d.publisher`, [id]);

   if (!rows.length) return ok([]);
   const r = rows[0];
   const ver = await queryOne(`SELECT updated_at::text AS v FROM is_issues WHERE id = $1`, [id]);
   return ok([{
      version:          ver?.v ?? '',
      id:          String(r.id),
      title:       r.title      ?? '',
      kind:        r.kind       ?? 'issue',
      status:      r.status     ?? 'open',
      intro:       r.intro      ?? '',
      footerTitle: r.footer_title ?? '',
      footerText:  r.footer_text  ?? '',
      locked:      Boolean(r.locked),
      audience:    r.audience  ?? '0',
      contribute:  r.contribute ?? '0',
      publisher:   r.publisher  ?? '0',
      chunks:      JSON.parse(r.chunks ?? '[]'),
   }]);
}


// ── PUT /ajax/v1.0/issues/issues/:id  (save) ─────────────────────────────────

export async function put(id, body, session, globalPerm) {
   if (!id)   return err('Fehlende ID');
   if (!body) return err('Ungültiger oder leerer Request-Body');

   const docExists = !!(await queryOne('SELECT 1 FROM is_docs WHERE path = $1', [`issues/${id}`]));
   if (docExists) {
      const perm = await recordPerms(`issues/${id}`, session);
      if (!(perm & 14)) return err('Keine Schreibberechtigung für dieses Issue');
      const locked = await queryOne('SELECT locked FROM is_issues WHERE id = $1', [id]);
      if (locked?.locked) return err('Issue ist festgeschrieben und kann nicht mehr bearbeitet werden');
   } else {
      if (!(globalPerm & 6)) return err('Keine Schreibberechtigung');
   }

   const meta = await queryOne(
      `SELECT COALESCE(b->>'title','') AS title,
              NULLIF(b->>'audience','')  AS audience,
              NULLIF(b->>'contribute','') AS contribute,
              NULLIF(b->>'publisher','')  AS publisher
       FROM (SELECT $1::jsonb AS b) t`, [JSON.stringify(body)]);

   const current = await queryOne(
      `SELECT audience::text, contribute::text, publisher::text FROM is_docs WHERE path = $1`, [`issues/${id}`]);
   if (publicDenied(meta, current, session)) return err(PUBLIC_MSG);

   await upsertDocEntry({
      docpath: `issues/${id}`, doctype: 'issues', id,
      title: meta.title, audience: meta.audience,
      contribute: meta.contribute, publisher: meta.publisher,
   });

   const docOwnerRow = await queryOne(
      `SELECT COALESCE(owner::text,'') AS owner FROM is_docs WHERE path = $1`, [`issues/${id}`]);
   const docowner = docOwnerRow?.owner || null;
   const userid   = session?.userid ? String(session.userid) : null;
   const bodyJson = JSON.stringify(body);

   const tx = await beginTransaction();
   try {
      // Gleichzeitiges Bearbeiten: version = updated_at beim Laden (getSingle). Hat
      // inzwischen jemand anderes gespeichert, nicht überschreiben (Seite bietet Neuladen an).
      if (body.version) {
         const cur = await queryOne(`SELECT updated_at::text AS v FROM is_issues WHERE id = $1 FOR UPDATE`, [id]);
         if (cur && cur.v !== String(body.version)) {
            await tx.rollback();
            return { ...err('Das Issue wurde inzwischen von jemand anderem gespeichert.'), Conflict: true };
         }
      }
      // 1. Upsert issue metadata
      await query(`
         INSERT INTO is_issues (id, title, kind, status, intro, footer_title, footer_text, created_at, updated_at)
         SELECT $1,
                COALESCE(b->>'title', ''),
                COALESCE(NULLIF(b->>'kind',   ''), 'issue'),
                COALESCE(NULLIF(b->>'status', ''), 'open'),
                COALESCE(b->>'intro', ''),
                COALESCE(b->>'footerTitle', ''),
                COALESCE(b->>'footerText', ''),
                NOW(), NOW()
         FROM (SELECT $2::jsonb AS b) t
         ON CONFLICT (id) DO UPDATE SET
            title = EXCLUDED.title, kind = EXCLUDED.kind, status = EXCLUDED.status,
            intro = EXCLUDED.intro, footer_title = EXCLUDED.footer_title,
            footer_text = EXCLUDED.footer_text, updated_at = NOW()`, [id, bodyJson]);

      // 2. Upsert chunks
      await query(`
         INSERT INTO is_chunks (id, title, text, tags, searchterms, data, created_at, updated_at)
         SELECT elem->>'id', COALESCE(elem->>'title',''), COALESCE(elem->>'text',''),
                ARRAY(SELECT jsonb_array_elements_text(COALESCE(elem->'tags','[]'::jsonb))),
                ARRAY(SELECT jsonb_array_elements_text(COALESCE(elem->'searchterms','[]'::jsonb))),
                jsonb_build_object(
                   'persons', COALESCE(elem->'persons','[]'::jsonb),
                   'groups',  COALESCE(elem->'groups', '[]'::jsonb),
                   'orgs',    COALESCE(elem->'orgs',   '[]'::jsonb),
                   'topics',  COALESCE(elem->'topics', '[]'::jsonb)
                ),
                NOW(), NOW()
         FROM (SELECT $1::jsonb AS b) t,
              jsonb_array_elements(COALESCE(b->'chunks','[]'::jsonb)) WITH ORDINALITY AS arr(elem, ordinality)
         WHERE COALESCE(elem->>'id','') != ''
         ON CONFLICT (id) DO UPDATE SET
            title = EXCLUDED.title, text = EXCLUDED.text,
            tags = EXCLUDED.tags, searchterms = EXCLUDED.searchterms,
            data = EXCLUDED.data, updated_at = NOW()`, [bodyJson]);

      // 3. Replace chunk refs
      await query(`DELETE FROM is_chunk_refs WHERE container_type = 'issues' AND container_id = $1`, [id]);
      await query(`
         INSERT INTO is_chunk_refs (container_type, container_id, chunk_id, sort_order)
         SELECT 'issues', $1, elem->>'id', (ordinality - 1)::int
         FROM (SELECT $2::jsonb AS b) t,
              jsonb_array_elements(COALESCE(b->'chunks','[]'::jsonb)) WITH ORDINALITY AS arr(elem, ordinality)
         WHERE COALESCE(elem->>'id','') != ''`, [id, bodyJson]);

      // 4. Delete removed todos (preserve state/donedate for kept todos)
      await query(`
         DELETE FROM is_todo
         WHERE chunk_id IN (
            SELECT chunk_id FROM is_chunk_refs WHERE container_type = 'issues' AND container_id = $1
         )
         AND (uuid IS NULL OR uuid NOT IN (
            SELECT COALESCE(td->>'uuid','')
            FROM (SELECT $2::jsonb AS b) x,
                 jsonb_array_elements(COALESCE(b->'chunks','[]'::jsonb)) chunks_arr(chunk_el),
                 jsonb_array_elements(COALESCE(chunk_el->'todos','[]'::jsonb)) todos_arr(td)
            WHERE COALESCE(td->>'uuid','') != ''
         ))`, [id, bodyJson]);

      // 5. Delete removed appointments
      await query(`
         DELETE FROM is_appointments
         WHERE chunk_id IN (
            SELECT chunk_id FROM is_chunk_refs WHERE container_type = 'issues' AND container_id = $1
         )
         AND id NOT IN (
            SELECT COALESCE(ap->>'uuid','')
            FROM (SELECT $2::jsonb AS b) x,
                 jsonb_array_elements(COALESCE(b->'chunks','[]'::jsonb)) chunks_arr(chunk_el),
                 jsonb_array_elements(COALESCE(chunk_el->'appointments','[]'::jsonb)) appts_arr(ap)
            WHERE COALESCE(ap->>'uuid','') != ''
         )`, [id, bodyJson]);

      // 6. Upsert todos (state/donedate not overwritten)
      await query(`
         INSERT INTO is_todo (uuid, chunk_id, owner, responsible, text, date, duedate, requester, state)
         SELECT todo->>'uuid', chunk_el->>'id',
                $2::bigint, NULLIF(todo->>'personSymbol','')::bigint,
                COALESCE(todo->>'task',''), CURRENT_DATE,
                NULLIF(todo->>'due','')::date, $3::bigint, 1
         FROM (SELECT $1::jsonb AS b) t,
              jsonb_array_elements(COALESCE(b->'chunks','[]'::jsonb)) AS chunks_arr(chunk_el),
              jsonb_array_elements(COALESCE(chunk_el->'todos','[]'::jsonb)) AS todos_arr(todo)
         WHERE COALESCE(todo->>'uuid','') != '' AND COALESCE(todo->>'task','') != ''
         ON CONFLICT (uuid) WHERE uuid IS NOT NULL DO UPDATE SET
            chunk_id = EXCLUDED.chunk_id, text = EXCLUDED.text,
            responsible = EXCLUDED.responsible, duedate = EXCLUDED.duedate`,
         [bodyJson, docowner, userid]);

      // 7. Upsert appointments
      await query(`
         INSERT INTO is_appointments (id, chunk_id, owner, title, relation, appt_dt)
         SELECT appt->>'uuid', chunk_el->>'id', $2::bigint,
                COALESCE(appt->>'title',''), COALESCE(appt->>'relation',''),
                CASE WHEN NULLIF(appt->>'datetime','') LIKE '%T%' THEN NULLIF(appt->>'datetime','')::timestamp AT TIME ZONE 'Europe/Berlin' ELSE NULLIF(appt->>'datetime','')::timestamptz END
         FROM (SELECT $1::jsonb AS b) t,
              jsonb_array_elements(COALESCE(b->'chunks','[]'::jsonb)) AS chunks_arr(chunk_el),
              jsonb_array_elements(COALESCE(chunk_el->'appointments','[]'::jsonb)) AS appts_arr(appt)
         WHERE COALESCE(appt->>'uuid','') != '' AND COALESCE(appt->>'title','') != ''
         ON CONFLICT (id) DO UPDATE SET
            chunk_id = EXCLUDED.chunk_id, title = EXCLUDED.title,
            relation = EXCLUDED.relation, appt_dt = EXCLUDED.appt_dt, updated_at = NOW()`,
         [bodyJson, docowner]);

      await tx.commit();
   } catch (e) {
      await tx.rollback();
      return err(String(e.message));
   }

   const ver = await queryOne(`SELECT updated_at::text AS v FROM is_issues WHERE id = $1`, [id]);
   return { ...okMsg(''), version: ver?.v ?? '' };
}


// ── PATCH /ajax/v1.0/issues/issues/:uuid  (todo update) ──────────────────────

export async function patch(uuid, body, session) {
   if (!uuid) return err('Fehlende ToDo-UUID');
   if (!body)  return err('Ungültiger oder leerer Request-Body');

   const link = await queryOne(`
      SELECT cr.container_id
      FROM   is_todo t
      JOIN   is_chunk_refs cr ON cr.chunk_id = t.chunk_id AND cr.container_type = 'issues'
      WHERE  t.uuid = $1 LIMIT 1`, [uuid]);
   if (!link) return err('ToDo nicht gefunden oder kein zugehöriges Issue');

   const perm = await recordPerms(`issues/${link.container_id}`, session);
   if (!perm)      return err('Keine Berechtigung für dieses Issue');
   if (!(perm & 14)) return err('Keine Schreibberechtigung');

   const locked = await queryOne(`SELECT locked FROM is_issues WHERE id = $1`, [link.container_id]);
   if (locked?.locked) return err('Issue ist festgeschrieben');

   await query(`
      UPDATE is_todo
      SET  state       = CASE WHEN b ? 'state'       THEN (b->>'state')::bigint      ELSE state END,
           donedate    = CASE WHEN b ? 'donedate'     THEN NULLIF(b->>'donedate','')::date      ELSE donedate END,
           text        = CASE WHEN b ? 'task' AND (b->>'task') != '' THEN b->>'task' ELSE text END,
           responsible = CASE WHEN b ? 'personSymbol' THEN NULLIF(b->>'personSymbol','')::bigint ELSE responsible END,
           duedate     = CASE WHEN b ? 'due'          THEN NULLIF(b->>'due','')::date            ELSE duedate END,
           priority    = CASE WHEN b ? 'priority'     THEN NULLIF(b->>'priority','')::bigint     ELSE priority END,
           relorder    = CASE WHEN b ? 'relorder'     THEN NULLIF(b->>'relorder','')::bigint     ELSE relorder END
      FROM (SELECT $1::jsonb AS b) t
      WHERE uuid = $2`, [JSON.stringify(body), uuid]);

   return okMsg('');
}


// ── POST /ajax/v1.0/issues/issues/:id?action=lock ────────────────────────────

export async function post(id, action, session) {
   if (action === 'lock') {
      if (!id) return err('Fehlende Issue-ID');
      const perm = await recordPerms(`issues/${id}`, session);
      if (!perm)      return err('Keine Berechtigung für dieses Issue');
      if (!(perm & 14)) return err('Keine Schreibberechtigung');
      await query(`UPDATE is_issues SET locked = true, status = 'closed', updated_at = NOW() WHERE id = $1`, [id]);
      return okMsg('');
   }
   return err(`Unbekannte Aktion: ${action}`);
}


// ── DELETE /ajax/v1.0/issues/issues/:id ──────────────────────────────────────

export async function del(id, params, session) {
   if (!id) return err('Fehlende ID');
   const perm = await recordPerms(`issues/${id}`, session);
   if (!perm)        return err('Keine Berechtigung für dieses Issue');
   if (!(perm & 24)) return err('Keine Löschberechtigung');

   const deleteChunks = params?.chunks === '1';

   const chunkRows = deleteChunks
      ? await query(`SELECT chunk_id FROM is_chunk_refs WHERE container_type = 'issues' AND container_id = $1`, [id])
      : [];

   const tx = await beginTransaction();
   try {
      if (deleteChunks) {
         await query(`
            DELETE FROM is_chunks WHERE id IN (
               SELECT chunk_id FROM is_chunk_refs
               WHERE container_type = 'issues' AND container_id = $1)`, [id]);
      }
      await query(`DELETE FROM is_chunk_refs WHERE container_type = 'issues' AND container_id = $1`, [id]);
      await query(`DELETE FROM is_issues WHERE id = $1`, [id]);
      await query(`DELETE FROM is_docs WHERE path = 'issues/' || $1`, [id]);
      await tx.commit();
   } catch (e) {
      await tx.rollback();
      return err(String(e.message));
   }

   // Anhänge gelöschter Sachstände mit aufräumen (best effort, außerhalb der Transaktion)
   for (const r of chunkRows) {
      await fsRm(chunkFilesDir(r.chunk_id), { recursive: true, force: true }).catch(() => {});
   }

   return okMsg('');
}


// ── Datei-Anhänge pro Sachstand (chunk) ──────────────────────────────────────

// GET /ajax/v1.0/issues/files/:chunkId  (list)
export async function getFiles(issueId, chunkId, session) {
   const perm = await recordPerms(`issues/${issueId}`, session);
   if (!perm) return err('Keine Berechtigung');

   const dir = chunkFilesDir(chunkId);
   try {
      const entries = await readdir(dir, { withFileTypes: true });
      const files   = await Promise.all(
         entries
            .filter(e => e.isFile() && !e.name.startsWith('.'))
            .map(async e => {
               const s = await fsStat(path.join(dir, e.name)).catch(() => null);
               return { name: e.name, size: s ? s.size : 0 };
            })
      );
      return ok(files);
   } catch {
      return ok([]);
   }
}

// DELETE /ajax/v1.0/issues/files/:chunkId/:filename
export async function deleteFile(issueId, chunkId, filename, session) {
   const perm = await recordPerms(`issues/${issueId}`, session);
   if (typeof perm !== 'number' || !(perm & 6)) return err('Keine Schreibberechtigung');

   const safe = filename.replace(/[/\\:*?"<>|]/g, '_').replace(/^\.+/, '').trim();
   if (!safe) return err('Ungültiger Dateiname');

   const dir      = chunkFilesDir(chunkId);
   const filePath = path.resolve(path.join(dir, safe));
   if (!filePath.startsWith(path.resolve(dir))) return err('Ungültiger Pfad');

   await fsUnlink(filePath).catch(() => {});
   return okMsg('');
}
