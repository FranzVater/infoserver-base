// AJAX handlers for /ajax/v1.0/minutes/*
// Mirrors siteadmin/ajax/minutes.tcl

import { readdir, unlink as fsUnlink, stat as fsStat, rm as fsRm } from 'node:fs/promises';
import path                from 'node:path';
import { query, queryOne, beginTransaction } from '../db.js';
import { checkAccess }     from '../session.js';
import { config }          from '../config.js';
import { publicDenied, withoutPublic } from '../docRights.js';

const PUBLIC_MSG = '„Öffentlich“ darf nur mit dem Recht may_openfor_public vergeben werden';

const ok    = (records) => ({ Result: 'OK', Records: records });
const okMsg = (msg = '') => ({ Result: 'OK', Message: msg });
const err   = (msg)     => ({ Result: 'ERROR', Message: msg });

// Comma-separated integer group list for SQL IN()
function groupList(session) {
   const groups = (session?.groups ?? []).filter(g => /^\d+$/.test(g) && BigInt(g) > 0n);
   return groups.length ? groups.join(',') : '0';
}

// Per-record permission check (returns bitmask or 0)
async function recordPerms(docPath, session) {
   const p = await checkAccess(docPath, session);
   if (typeof p !== 'number') return 0;
   return p;
}

// Upsert is_docs entry for a minutes/issues/comlogs record
async function upsertDocEntry({ docpath, doctype, id, title, audience, contribute, publisher }) {
   const ownerAccount = config.ownerAccount ? String(config.ownerAccount) : null;
   const exists = await queryOne('SELECT 1 FROM is_docs WHERE path = $1', [docpath]);
   if (!exists) {
      await query(
         `INSERT INTO is_docs (path, doctype, uuid, title, audience, contribute, publisher, owner)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
         [docpath, doctype, id,
          title    || null,
          audience || null, contribute || null, publisher || null,
          ownerAccount]);
   } else {
      const sets = ['uuid = $1'];
      const vals = [id];
      let   i   = 2;
      if (title)        { sets.push(`title       = $${i++}`); vals.push(title);        }
      if (audience)     { sets.push(`audience    = $${i++}`); vals.push(audience);     }
      if (contribute)   { sets.push(`contribute  = $${i++}`); vals.push(contribute);   }
      if (publisher)    { sets.push(`publisher   = $${i++}`); vals.push(publisher);    }
      if (ownerAccount) { sets.push(`owner       = $${i++}`); vals.push(ownerAccount); }
      vals.push(docpath);
      await query(`UPDATE is_docs SET ${sets.join(', ')} WHERE path = $${i}`, vals);
   }
}


// ── GET /ajax/v1.0/minutes/minutes  (list) ───────────────────────────────────

export async function getList(session, params) {
   const glist = groupList(session);

   const kind      = params.kind ?? '';
   const group     = /^\d+$/.test(params.group ?? '') ? params.group : '';
   const date_from = params.date_from ?? '';
   const date_to   = params.date_to   ?? '';
   let   limit     = parseInt(params.limit  ?? '50', 10);
   let   offset    = parseInt(params.offset ?? '0',  10);
   if (isNaN(limit)  || limit  < 1)   limit  = 50;
   if (isNaN(offset) || offset < 0)   offset = 0;
   if (limit > 500) limit = 500;

   const where = [];
   const vals  = [];

   if (kind && kind !== '*') { where.push(`m.kind = $${vals.length + 1}`); vals.push(kind); }
   if (group)                { where.push(`d.audience = $${vals.length + 1}`); vals.push(group); }
   if (date_from)            { where.push(`m.meeting_date >= $${vals.length + 1}::date`); vals.push(date_from); }
   if (date_to)              { where.push(`m.meeting_date <= $${vals.length + 1}::date`); vals.push(date_to); }

   const extraWhere = where.length ? `AND ${where.join(' AND ')}` : '';

   const rows = await query(`
      SELECT m.id,
             m.title,
             COALESCE(m.meeting_date::text, '') AS meeting_date,
             COUNT(r.chunk_id)::int             AS chunk_count
      FROM   is_minutes m
      JOIN   is_docs d ON d.path = 'minutes/' || m.id
      LEFT   JOIN is_chunk_refs r
             ON  r.container_type = 'minutes'
             AND r.container_id   = m.id
      WHERE  (   d.audience   IN (${glist})
              OR d.contribute IN (${glist})
              OR d.owner      IN (${glist})
              OR d.publisher  IN (${glist})
              OR d.observer   IN (${glist}))
      ${extraWhere}
      GROUP  BY m.id, m.title, m.meeting_date, m.updated_at
      ORDER  BY m.meeting_date DESC NULLS LAST, m.updated_at DESC NULLS LAST
      LIMIT  ${limit} OFFSET ${offset}`, vals);

   return ok(rows.map(r => ({
      id:         String(r.id),
      title:      r.title ?? '',
      date:       r.meeting_date ?? '',
      chunkCount: Number(r.chunk_count ?? 0),
   })));
}


// ── GET /ajax/v1.0/minutes/minutes/:id  (single) ─────────────────────────────

export async function getSingle(id, session) {
   const perm = await recordPerms(`minutes/${id}`, session);
   if (!perm) return err('Keine Leseberechtigung für dieses Protokoll');

   const rows = await query(`
      SELECT m.id,
             m.title,
             COALESCE(m.meeting_date::text, '')   AS date,
             COALESCE(m.participants::text, '[]') AS participants,
             COALESCE(
                (SELECT jsonb_agg(COALESCE(pp.displayname, arr.elem)
                                  ORDER BY pp.displayname NULLS LAST)
                 FROM   jsonb_array_elements_text(
                            COALESCE(m.participants, '[]'::jsonb)
                        ) arr(elem)
                 LEFT   JOIN is_persons pp ON pp.pid::text = arr.elem),
                '[]'::jsonb
             )::text                              AS participant_names,
             COALESCE(m.intro, '')                AS intro,
             COALESCE(m.footer_title, '')         AS footer_title,
             COALESCE(m.footer_text, '')          AS footer_text,
             COALESCE(m.kind, '')                 AS kind,
             CASE WHEN COALESCE(m.locked, false)
                  THEN 'true' ELSE 'false' END    AS locked,
             COALESCE(d.audience::text,   '0')    AS audience,
             COALESCE(d.contribute::text, '0')    AS contribute,
             COALESCE(d.publisher::text,  '0')    AS publisher,
             COALESCE(
                jsonb_agg(
                   jsonb_build_object(
                      'id',           c.id,
                      'title',        c.title,
                      'text',         c.text,
                      'tags',         to_jsonb(c.tags),
                      'searchterms',  to_jsonb(c.searchterms),
                      'persons',      COALESCE(c.data->'persons', '[]'::jsonb),
                      'groups',       COALESCE(c.data->'groups',  '[]'::jsonb),
                      'orgs',         COALESCE(c.data->'orgs',    '[]'::jsonb),
                      'topics',       COALESCE(c.data->'topics',  '[]'::jsonb),
                      'todos', CASE WHEN COALESCE(m.locked, false)
                         THEN COALESCE(c.data->'frozen_todos', '[]'::jsonb)
                         ELSE (
                            SELECT COALESCE(jsonb_agg(
                               jsonb_build_object(
                                  'uuid',         t.uuid,
                                  'task',         t.text,
                                  'owner',        COALESCE(t.owner::text, ''),
                                  'personSymbol', COALESCE(t.responsible::text, ''),
                                  'person',       COALESCE(tp.displayname,
                                                           t.responsible::text, ''),
                                  'due',          COALESCE(t.duedate::text, ''),
                                  'state',        t.state,
                                  'priority',     t.priority,
                                  'relorder',     COALESCE(t.relorder, 0)
                               ) ORDER BY t.relorder NULLS LAST, t.duedate NULLS LAST
                            ), '[]'::jsonb)
                            FROM is_todo t
                            LEFT JOIN is_persons tp ON tp.pid = t.responsible
                            WHERE t.chunk_id = c.id
                         )
                      END,
                      'appointments', (
                         SELECT COALESCE(jsonb_agg(
                            jsonb_build_object(
                               'uuid',     a.id,
                               'title',    a.title,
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
      FROM   is_minutes m
      LEFT   JOIN is_docs d ON d.path = 'minutes/' || m.id
      LEFT   JOIN is_chunk_refs r
             ON  r.container_type = 'minutes'
             AND r.container_id   = m.id
      LEFT   JOIN is_chunks c ON c.id = r.chunk_id
      WHERE  m.id = $1
      GROUP  BY m.id, m.title, m.meeting_date,
                m.participants, m.intro, m.footer_title, m.footer_text,
                m.kind, m.locked, d.audience, d.contribute, d.publisher`, [id]);

   if (!rows.length) return ok([]);

   const r = rows[0];
   const ver = await queryOne(`SELECT updated_at::text AS v FROM is_minutes WHERE id = $1`, [id]);
   return ok([{
      version:          ver?.v ?? '',
      id:               String(r.id),
      title:            r.title ?? '',
      date:             r.date  ?? '',
      kind:             r.kind  ?? '',
      participants:     JSON.parse(r.participants     ?? '[]'),
      participantNames: JSON.parse(r.participant_names ?? '[]'),
      intro:            r.intro        ?? '',
      footerTitle:      r.footer_title ?? '',
      footerText:       r.footer_text  ?? '',
      locked:           r.locked === 'true',
      audience:         r.audience   ?? '0',
      contribute:       r.contribute ?? '0',
      publisher:        r.publisher  ?? '0',
      chunks:           JSON.parse(r.chunks ?? '[]'),
   }]);
}


// ── PUT /ajax/v1.0/minutes/minutes/:id  (save) ───────────────────────────────

export async function put(id, body, session, globalPerm) {
   if (!id)   return err('Fehlende ID');
   if (!body) return err('Ungültiger oder leerer Request-Body');

   const docExists = !!(await queryOne('SELECT 1 FROM is_docs WHERE path = $1', [`minutes/${id}`]));

   if (docExists) {
      const perm = await recordPerms(`minutes/${id}`, session);
      if (!(perm & 14)) return err('Keine Schreibberechtigung für dieses Protokoll');
      const locked = await queryOne('SELECT locked FROM is_minutes WHERE id = $1', [id]);
      if (locked?.locked) return err('Protokoll ist festgeschrieben und kann nicht mehr bearbeitet werden');
   } else {
      if (!(globalPerm & 6)) return err('Keine Schreibberechtigung');
   }

   // Extract is_docs metadata via PostgreSQL JSON parsing
   const meta = await queryOne(
      `SELECT COALESCE(b->>'title','') AS title,
              NULLIF(b->>'audience','')  AS audience,
              NULLIF(b->>'contribute','') AS contribute,
              NULLIF(b->>'publisher','')  AS publisher
       FROM (SELECT $1::jsonb AS b) t`, [JSON.stringify(body)]);

   const current = await queryOne(
      `SELECT audience::text, contribute::text, publisher::text FROM is_docs WHERE path = $1`, [`minutes/${id}`]);
   if (publicDenied(meta, current, session)) return err(PUBLIC_MSG);

   await upsertDocEntry({
      docpath: `minutes/${id}`, doctype: 'minutes', id,
      title: meta.title, audience: meta.audience,
      contribute: meta.contribute, publisher: meta.publisher,
   });

   const docOwnerRow = await queryOne(
      `SELECT COALESCE(owner::text,'') AS owner FROM is_docs WHERE path = $1`, [`minutes/${id}`]);
   const docowner  = docOwnerRow?.owner || null;
   const userid    = session?.userid ? String(session.userid) : null;
   const bodyJson  = JSON.stringify(body);

   const tx = await beginTransaction();
   try {
      // Gleichzeitiges Bearbeiten: version = updated_at beim Laden (getSingle). Hat
      // inzwischen jemand anderes gespeichert, nicht überschreiben (Seite bietet Neuladen an).
      if (body.version) {
         const cur = await queryOne(`SELECT updated_at::text AS v FROM is_minutes WHERE id = $1 FOR UPDATE`, [id]);
         if (cur && cur.v !== String(body.version)) {
            await tx.rollback();
            return { ...err('Das Protokoll wurde inzwischen von jemand anderem gespeichert.'), Conflict: true };
         }
      }
      // 1. Upsert minutes metadata
      await query(`
         INSERT INTO is_minutes
                (id, title, meeting_date, participants, intro,
                 footer_title, footer_text, kind, created_at, updated_at)
         SELECT  $1,
                 COALESCE(b->>'title', ''),
                 NULLIF(b->>'date', '')::date,
                 COALESCE(b->'participants', '[]'::jsonb),
                 COALESCE(b->>'intro', ''),
                 COALESCE(b->>'footerTitle', ''),
                 COALESCE(b->>'footerText', ''),
                 COALESCE(NULLIF(b->>'kind', ''), 'sitzung'),
                 NOW(), NOW()
         FROM   (SELECT $2::jsonb AS b) t
         ON CONFLICT (id) DO UPDATE SET
            title        = EXCLUDED.title,
            meeting_date = EXCLUDED.meeting_date,
            participants = EXCLUDED.participants,
            intro        = EXCLUDED.intro,
            footer_title = EXCLUDED.footer_title,
            footer_text  = EXCLUDED.footer_text,
            kind         = EXCLUDED.kind,
            updated_at   = NOW()`, [id, bodyJson]);

      // 2. Upsert chunks
      await query(`
         INSERT INTO is_chunks (id, title, text, tags, searchterms, data, created_at, updated_at)
         SELECT  elem->>'id',
                 COALESCE(elem->>'title', ''),
                 COALESCE(elem->>'text', ''),
                 ARRAY(SELECT jsonb_array_elements_text(COALESCE(elem->'tags', '[]'::jsonb))),
                 ARRAY(SELECT jsonb_array_elements_text(COALESCE(elem->'searchterms', '[]'::jsonb))),
                 jsonb_build_object(
                    'persons', COALESCE(elem->'persons', '[]'::jsonb),
                    'groups',  COALESCE(elem->'groups',  '[]'::jsonb),
                    'orgs',    COALESCE(elem->'orgs',    '[]'::jsonb),
                    'topics',  COALESCE(elem->'topics',  '[]'::jsonb)
                 ),
                 NOW(), NOW()
         FROM   (SELECT $1::jsonb AS b) t,
                jsonb_array_elements(COALESCE(b->'chunks', '[]'::jsonb)) WITH ORDINALITY AS arr(elem, ordinality)
         WHERE  COALESCE(elem->>'id', '') != ''
         ON CONFLICT (id) DO UPDATE SET
            title = EXCLUDED.title, text = EXCLUDED.text,
            tags = EXCLUDED.tags, searchterms = EXCLUDED.searchterms,
            data = EXCLUDED.data, updated_at = NOW()`, [bodyJson]);

      // 3a. Delete removed todos
      await query(`
         DELETE FROM is_todo
         WHERE chunk_id IN (
            SELECT chunk_id FROM is_chunk_refs
            WHERE  container_type = 'minutes' AND container_id = $1
         )
         AND (uuid IS NULL OR uuid NOT IN (
            SELECT COALESCE(td->>'uuid','')
            FROM   (SELECT $2::jsonb AS b) x,
                   jsonb_array_elements(COALESCE(b->'chunks','[]'::jsonb)) chunks_arr(chunk_el),
                   jsonb_array_elements(COALESCE(chunk_el->'todos','[]'::jsonb)) todos_arr(td)
            WHERE  COALESCE(td->>'uuid','') != ''
         ))`, [id, bodyJson]);

      // 3b. Delete all appointments for this minutes' chunks
      await query(`
         DELETE FROM is_appointments
         WHERE chunk_id IN (
            SELECT chunk_id FROM is_chunk_refs
            WHERE  container_type = 'minutes' AND container_id = $1
         )`, [id]);

      // 4. Replace chunk refs
      await query(`
         DELETE FROM is_chunk_refs
         WHERE container_type = 'minutes' AND container_id = $1`, [id]);
      await query(`
         INSERT INTO is_chunk_refs (container_type, container_id, chunk_id, sort_order)
         SELECT 'minutes', $1, elem->>'id', (ordinality - 1)::int
         FROM   (SELECT $2::jsonb AS b) t,
                jsonb_array_elements(COALESCE(b->'chunks','[]'::jsonb)) WITH ORDINALITY AS arr(elem, ordinality)
         WHERE  COALESCE(elem->>'id','') != ''`, [id, bodyJson]);

      // 5. Insert todos
      await query(`
         INSERT INTO is_todo (uuid, chunk_id, owner, responsible, text, date, duedate, requester, state, priority)
         SELECT todo->>'uuid', chunk_el->>'id',
                COALESCE(NULLIF(todo->>'owner','')::bigint, $2::bigint),
                NULLIF(todo->>'personSymbol','')::bigint,
                COALESCE(todo->>'task',''), CURRENT_DATE,
                NULLIF(todo->>'due','')::date, $3::bigint,
                COALESCE(NULLIF(todo->>'state','')::bigint, 1),
                COALESCE(NULLIF(todo->>'priority','')::bigint, 4)
         FROM   (SELECT $1::jsonb AS b) t,
                jsonb_array_elements(COALESCE(b->'chunks','[]'::jsonb)) AS chunks_arr(chunk_el),
                jsonb_array_elements(COALESCE(chunk_el->'todos','[]'::jsonb)) AS todos_arr(todo)
         WHERE  COALESCE(todo->>'uuid','') != '' AND COALESCE(todo->>'task','') != ''
         ON CONFLICT (uuid) WHERE uuid IS NOT NULL DO UPDATE SET
            chunk_id = EXCLUDED.chunk_id, text = EXCLUDED.text,
            owner = EXCLUDED.owner, responsible = EXCLUDED.responsible,
            duedate = EXCLUDED.duedate, state = EXCLUDED.state, priority = EXCLUDED.priority`,
         [bodyJson, docowner, userid]);

      // 6. Insert appointments
      await query(`
         INSERT INTO is_appointments (id, chunk_id, owner, title, relation, appt_dt)
         SELECT appt->>'uuid', chunk_el->>'id', $2::bigint,
                COALESCE(appt->>'title',''), COALESCE(appt->>'relation',''),
                CASE WHEN NULLIF(appt->>'datetime','') LIKE '%T%' THEN NULLIF(appt->>'datetime','')::timestamp AT TIME ZONE 'Europe/Berlin' ELSE NULLIF(appt->>'datetime','')::timestamptz END
         FROM   (SELECT $1::jsonb AS b) t,
                jsonb_array_elements(COALESCE(b->'chunks','[]'::jsonb)) AS chunks_arr(chunk_el),
                jsonb_array_elements(COALESCE(chunk_el->'appointments','[]'::jsonb)) AS appts_arr(appt)
         WHERE  COALESCE(appt->>'uuid','') != '' AND COALESCE(appt->>'title','') != ''
         ON CONFLICT (id) DO UPDATE SET
            chunk_id = EXCLUDED.chunk_id, title = EXCLUDED.title,
            relation = EXCLUDED.relation, appt_dt = EXCLUDED.appt_dt, updated_at = NOW()`,
         [bodyJson, docowner]);

      await tx.commit();
   } catch (e) {
      await tx.rollback();
      return err(String(e.message));
   }

   const ver = await queryOne(`SELECT updated_at::text AS v FROM is_minutes WHERE id = $1`, [id]);
   return { ...okMsg(''), version: ver?.v ?? '' };
}


// ── POST /ajax/v1.0/minutes/minutes/:id?action=clone|lock ────────────────────

export async function post(id, action, session, globalPerm) {
   if (action === 'clone') {
      if (!id) return err('Fehlende Protokoll-ID');
      const srcPerm = await recordPerms(`minutes/${id}`, session);
      if (!srcPerm) return err('Keine Leseberechtigung für dieses Protokoll');
      if (!(globalPerm & 6)) return err('Keine Schreibberechtigung');

      const srcDoc = await queryOne(
         `SELECT COALESCE(audience::text,'') AS audience,
                 COALESCE(contribute::text,'') AS contribute,
                 COALESCE(publisher::text,'') AS publisher
          FROM is_docs WHERE path = $1`, [`minutes/${id}`]);

      const rows = await query(`
         WITH
         src_m AS MATERIALIZED (SELECT *, gen_random_uuid()::text AS new_id FROM is_minutes WHERE id = $1),
         cmap  AS MATERIALIZED (
            SELECT r.chunk_id AS old_id, gen_random_uuid()::text AS new_id, r.sort_order
            FROM is_chunk_refs r WHERE r.container_type = 'minutes' AND r.container_id = $1
         ),
         ins_m AS (
            INSERT INTO is_minutes (id, title, meeting_date, participants, intro,
                                    footer_title, footer_text, kind, created_at, updated_at)
            SELECT new_id, 'Kopie: ' || COALESCE(title,''), meeting_date, participants, intro,
                   footer_title, footer_text, kind, NOW(), NOW()
            FROM src_m RETURNING id
         ),
         ins_c AS (
            INSERT INTO is_chunks (id, title, text, tags, searchterms, data, created_at, updated_at)
            SELECT cmap.new_id, c.title, c.text, c.tags, c.searchterms, c.data, NOW(), NOW()
            FROM is_chunks c JOIN cmap ON cmap.old_id = c.id RETURNING id
         ),
         ins_r AS (
            INSERT INTO is_chunk_refs (container_type, container_id, chunk_id, sort_order)
            SELECT 'minutes', (SELECT id FROM ins_m), cmap.new_id, cmap.sort_order
            FROM cmap RETURNING chunk_id
         )
         SELECT sm.new_id FROM src_m sm CROSS JOIN ins_m`, [id]);

      if (!rows.length) return err('Protokoll nicht gefunden');
      const newId = rows[0].new_id;

      const newTitle = (await queryOne(`SELECT COALESCE(title,'') AS title FROM is_minutes WHERE id = $1`, [newId]))?.title ?? '';
      await upsertDocEntry({
         docpath: `minutes/${newId}`, doctype: 'minutes', id: newId,
         title: newTitle, ...withoutPublic(srcDoc ?? {}, session),
      });

      // Lock source: snapshot todos into frozen_todos, then set locked = true
      const srcMinutes = await queryOne(`SELECT locked FROM is_minutes WHERE id = $1`, [id]);
      if (!srcMinutes?.locked) {
         await query(`
            UPDATE is_chunks c
            SET data = jsonb_set(
               COALESCE(c.data, '{}'::jsonb),
               '{frozen_todos}',
               COALESCE((
                  SELECT jsonb_agg(
                     jsonb_build_object(
                        'uuid',         t.uuid,
                        'task',         t.text,
                        'personSymbol', COALESCE(t.responsible::text, ''),
                        'person',       COALESCE(tp.displayname,
                                           NULLIF(TRIM(COALESCE(tp.firstname,'')||' '||COALESCE(tp.name,'')), ''),
                                           t.responsible::text, ''),
                        'due',          COALESCE(t.duedate::text, ''),
                        'state',        t.state,
                        'priority',     t.priority,
                        'relorder',     COALESCE(t.relorder, 0)
                     ) ORDER BY t.relorder NULLS LAST, t.duedate NULLS LAST
                  )
                  FROM is_todo t
                  LEFT JOIN is_persons tp ON tp.pid = t.responsible
                  WHERE t.chunk_id = c.id
               ), '[]'::jsonb)
            )
            FROM is_chunk_refs r
            WHERE r.container_type = 'minutes'
              AND r.container_id   = $1
              AND c.id             = r.chunk_id`, [id]);
         await query(`UPDATE is_minutes SET locked = true, updated_at = NOW() WHERE id = $1`, [id]);
      }

      // Move open todos from source chunks to matching new chunks (by sort_order)
      await query(`
         UPDATE is_todo t
         SET chunk_id = new_r.chunk_id
         FROM is_chunk_refs old_r
         JOIN is_chunk_refs new_r
              ON  new_r.container_type = 'minutes'
              AND new_r.container_id   = $2
              AND new_r.sort_order     = old_r.sort_order
         WHERE old_r.container_type = 'minutes'
           AND old_r.container_id   = $1
           AND t.chunk_id           = old_r.chunk_id
           AND COALESCE(t.state, 1) NOT IN (8, 9)`, [id, newId]);

      return okMsg(newId);

   } else if (action === 'lock') {
      if (!id) return err('Fehlende Protokoll-ID');
      const perm = await recordPerms(`minutes/${id}`, session);
      if (!perm) return err('Keine Berechtigung für dieses Protokoll');
      if (!(perm & 14)) return err('Keine Schreibberechtigung');
      await query(`
         UPDATE is_chunks c
         SET data = jsonb_set(
            COALESCE(c.data, '{}'::jsonb),
            '{frozen_todos}',
            COALESCE((
               SELECT jsonb_agg(
                  jsonb_build_object(
                     'uuid',         t.uuid,
                     'task',         t.text,
                     'personSymbol', COALESCE(t.responsible::text, ''),
                     'person',       COALESCE(tp.displayname,
                                        NULLIF(TRIM(COALESCE(tp.firstname,'')||' '||COALESCE(tp.name,'')), ''),
                                        t.responsible::text, ''),
                     'due',          COALESCE(t.duedate::text, ''),
                     'state',        t.state,
                     'priority',     t.priority,
                     'relorder',     COALESCE(t.relorder, 0)
                  ) ORDER BY t.relorder NULLS LAST, t.duedate NULLS LAST
               )
               FROM is_todo t
               LEFT JOIN is_persons tp ON tp.pid = t.responsible
               WHERE t.chunk_id = c.id
            ), '[]'::jsonb)
         )
         FROM is_chunk_refs r
         WHERE r.container_type = 'minutes'
           AND r.container_id   = $1
           AND c.id             = r.chunk_id`, [id]);
      await query(`UPDATE is_minutes SET locked = true, updated_at = NOW() WHERE id = $1`, [id]);
      return okMsg('');

   } else {
      return err(`Unbekannte Aktion: ${action}`);
   }
}


// ── PATCH /ajax/v1.0/minutes/minutes/:uuid  (todo update) ────────────────────

export async function patch(uuid, body, session) {
   if (!uuid) return err('Fehlende ToDo-UUID');
   if (!body)  return err('Ungültiger oder leerer Request-Body');

   const link = await queryOne(`
      SELECT cr.container_id
      FROM   is_todo t
      JOIN   is_chunk_refs cr ON cr.chunk_id = t.chunk_id AND cr.container_type = 'minutes'
      WHERE  t.uuid = $1 LIMIT 1`, [uuid]);
   if (!link) return err('ToDo nicht gefunden oder kein zugehöriges Protokoll');

   const perm = await recordPerms(`minutes/${link.container_id}`, session);
   if (!perm)      return err('Keine Berechtigung');
   if (!(perm & 14)) return err('Keine Schreibberechtigung');

   const locked = await queryOne(`SELECT locked FROM is_minutes WHERE id = $1`, [link.container_id]);
   if (locked?.locked) return err('Protokoll ist festgeschrieben');

   await query(`
      UPDATE is_todo
      SET  state       = CASE WHEN b ? 'state'       THEN (b->>'state')::bigint      ELSE state END,
           text        = CASE WHEN b ? 'task' AND (b->>'task') != '' THEN b->>'task' ELSE text END,
           responsible = CASE WHEN b ? 'personSymbol' THEN NULLIF(b->>'personSymbol','')::bigint ELSE responsible END,
           duedate     = CASE WHEN b ? 'due'          THEN NULLIF(b->>'due','')::date            ELSE duedate END,
           priority    = CASE WHEN b ? 'priority'     THEN NULLIF(b->>'priority','')::bigint     ELSE priority END,
           relorder    = CASE WHEN b ? 'relorder'     THEN NULLIF(b->>'relorder','')::bigint     ELSE relorder END
      FROM (SELECT $1::jsonb AS b) t
      WHERE uuid = $2`, [JSON.stringify(body), uuid]);

   return okMsg('');
}


// ── DELETE /ajax/v1.0/minutes/minutes/:id ────────────────────────────────────

export async function del(id, params, session) {
   if (!id) return err('Fehlende ID');
   const perm = await recordPerms(`minutes/${id}`, session);
   if (!perm)       return err('Keine Berechtigung für dieses Protokoll');
   if (!(perm & 24)) return err('Keine Löschberechtigung');

   const deleteChunks = params?.chunks === '1';

   const chunkRows = deleteChunks
      ? await query(`SELECT chunk_id FROM is_chunk_refs WHERE container_type = 'minutes' AND container_id = $1`, [id])
      : [];

   const tx = await beginTransaction();
   try {
      if (deleteChunks) {
         await query(`
            DELETE FROM is_chunks WHERE id IN (
               SELECT chunk_id FROM is_chunk_refs
               WHERE container_type = 'minutes' AND container_id = $1)`, [id]);
      }
      await query(`DELETE FROM is_chunk_refs WHERE container_type = 'minutes' AND container_id = $1`, [id]);
      await query(`DELETE FROM is_minutes WHERE id = $1`, [id]);
      await query(`DELETE FROM is_docs WHERE path = 'minutes/' || $1`, [id]);
      await tx.commit();
   } catch (e) {
      await tx.rollback();
      return err(String(e.message));
   }

   // Anhänge gelöschter Tagesordnungspunkte mit aufräumen (best effort, außerhalb der Transaktion)
   for (const r of chunkRows) {
      await fsRm(chunkFilesDir(r.chunk_id), { recursive: true, force: true }).catch(() => {});
   }

   return okMsg('');
}


// Anhänge hängen am einzelnen Tagesordnungspunkt (is_chunks-Zeile), nicht am
// ganzen Protokoll. Berechtigung richtet sich trotzdem nach dem Protokoll,
// das den Punkt referenziert — is_chunks selbst hat kein eigenes
// Rechtemodell. minutesId kommt vom Aufrufer direkt (nicht über
// is_chunk_refs aufgelöst), damit Anhänge schon beim Komponieren eines
// neuen, noch nicht gespeicherten Punkts hochgeladen werden können.
export function chunkFilesDir(chunkId) {
   return path.join(config.workbase, 'de', `minutes_chunk.${chunkId}`);
}


// ── GET /ajax/v1.0/minutes/files/:minutesId/:chunkId  (list files) ──────────

export async function getFiles(minutesId, chunkId, session) {
   const perm = await recordPerms(`minutes/${minutesId}`, session);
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


// ── DELETE /ajax/v1.0/minutes/files/:minutesId/:chunkId/:filename ───────────

export async function deleteFile(minutesId, chunkId, filename, session) {
   const perm = await recordPerms(`minutes/${minutesId}`, session);
   if (typeof perm !== 'number' || !(perm & 6)) return err('Keine Schreibberechtigung');

   const safe = filename.replace(/[/\\:*?"<>|]/g, '_').replace(/^\.+/, '').trim();
   if (!safe) return err('Ungültiger Dateiname');

   const dir      = chunkFilesDir(chunkId);
   const filePath = path.resolve(path.join(dir, safe));
   if (!filePath.startsWith(path.resolve(dir))) return err('Ungültiger Pfad');

   await fsUnlink(filePath).catch(() => {});
   return okMsg('');
}


// ── GET /ajax/v1.0/minutes/chunks (list) and /ajax/v1.0/minutes/chunks/:id ──

export async function getChunks(id, session, params) {
   const perm = await checkAccess('data/minutes', session);
   if (typeof perm !== 'number') return err('Keine Leseberechtigung');

   if (!id) {
      const glist     = groupList(session);
      const kind      = params.kind      ?? '';
      const group     = /^\d+$/.test(params.group ?? '') ? params.group : '';
      const date_from = params.date_from ?? '';
      const date_to   = params.date_to   ?? '';
      const container_id = /^\d+$/.test(params.container_id ?? '') ? params.container_id : '';

      const where = [];
      const vals  = [];
      if (kind && kind !== '*') { where.push(`m.kind = $${vals.length+1}`); vals.push(kind); }
      if (group)   { where.push(`d.audience = $${vals.length+1}`); vals.push(group); }
      if (container_id) { where.push(`m.id = $${vals.length+1}`); vals.push(container_id); }
      if (date_from) { where.push(`m.meeting_date >= $${vals.length+1}::date`); vals.push(date_from); }
      if (date_to)   { where.push(`m.meeting_date <= $${vals.length+1}::date`); vals.push(date_to); }

      const rows = await query(`
         SELECT c.id, c.title, c.text,
                COALESCE(array_to_json(c.tags)::text, '[]')        AS tags,
                COALESCE(c.data->'persons','[]'::jsonb)::text       AS persons,
                COALESCE(c.data->'groups', '[]'::jsonb)::text       AS groups,
                COALESCE(c.data->'orgs',   '[]'::jsonb)::text       AS orgs,
                COALESCE(c.data->'topics', '[]'::jsonb)::text       AS topics,
                COALESCE((SELECT jsonb_agg(jsonb_build_object(
                   'uuid',t.uuid,'task',t.text,
                   'person',COALESCE(t.responsible::text,''),
                   'due',COALESCE(t.duedate::text,''),
                   'state',t.state,'priority',t.priority
                ) ORDER BY t.duedate NULLS LAST)
                FROM is_todo t WHERE t.chunk_id = c.id), '[]'::jsonb)::text AS todos,
                COALESCE((SELECT jsonb_agg(jsonb_build_object(
                   'uuid',a.id,'title',a.title,'relation',a.relation,
                   'datetime',COALESCE(CASE WHEN (EXTRACT(EPOCH FROM a.appt_dt)::bigint) % 86400 = 0 THEN to_char(a.appt_dt AT TIME ZONE 'UTC', 'YYYY-MM-DD') ELSE to_char(a.appt_dt AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD"T"HH24:MI') END,'')
                ) ORDER BY a.appt_dt NULLS LAST)
                FROM is_appointments a WHERE a.chunk_id = c.id), '[]'::jsonb)::text AS appointments,
                m.id::text AS minutes_id, m.title AS minutes_title,
                COALESCE(m.meeting_date::text,'') AS minutes_date,
                COALESCE(m.kind,'') AS minutes_kind, r.sort_order
         FROM   is_chunks c
         JOIN   is_chunk_refs r ON r.chunk_id = c.id AND r.container_type = 'minutes'
         JOIN   is_minutes m ON m.id = r.container_id
         JOIN   is_docs d ON d.path = 'minutes/' || m.id
         WHERE  (d.audience IN (${glist}) OR d.contribute IN (${glist})
              OR d.owner IN (${glist}) OR d.publisher IN (${glist})
              OR d.observer IN (${glist}))
         ${where.length ? `AND ${where.join(' AND ')}` : ''}
         ORDER BY m.meeting_date DESC NULLS LAST, r.sort_order`, vals);

      return ok(rows.map(r => ({
         id: String(r.id), title: r.title, text: r.text,
         tags: JSON.parse(r.tags), persons: JSON.parse(r.persons),
         groups: JSON.parse(r.groups), orgs: JSON.parse(r.orgs),
         topics: JSON.parse(r.topics), todos: JSON.parse(r.todos),
         appointments: JSON.parse(r.appointments),
         minutes: { id: r.minutes_id, title: r.minutes_title, date: r.minutes_date, kind: r.minutes_kind },
      })));
   }

   // single chunk
   const rows = await query(`
      SELECT c.id, c.title, c.text,
             COALESCE(array_to_json(c.tags)::text, '[]')        AS tags,
             COALESCE(array_to_json(c.searchterms)::text, '[]') AS searchterms,
             COALESCE(c.data->'persons','[]'::jsonb)::text       AS persons,
             COALESCE(c.data->'groups', '[]'::jsonb)::text       AS groups,
             COALESCE(c.data->'orgs',   '[]'::jsonb)::text       AS orgs,
             COALESCE(c.data->'topics', '[]'::jsonb)::text       AS topics,
             COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'uuid',t.uuid,'task',t.text,
                'person',COALESCE(t.responsible::text,''),
                'due',COALESCE(t.duedate::text,''),
                'relorder',COALESCE(t.relorder,0)
             ) ORDER BY t.relorder NULLS LAST, t.duedate NULLS LAST)
             FROM is_todo t WHERE t.chunk_id = c.id), '[]'::jsonb)::text AS todos,
             COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'uuid',a.id,'title',a.title,'relation',a.relation,
                'datetime',COALESCE(a.appt_dt::text,'')
             ) ORDER BY a.appt_dt NULLS LAST)
             FROM is_appointments a WHERE a.chunk_id = c.id), '[]'::jsonb)::text AS appointments,
             m.id::text AS minutes_id, m.title AS minutes_title,
             COALESCE(m.meeting_date::text,'') AS minutes_date,
             COALESCE(m.kind,'') AS minutes_kind
      FROM   is_chunks c
      JOIN   is_chunk_refs r ON r.chunk_id = c.id AND r.container_type = 'minutes'
      JOIN   is_minutes m ON m.id = r.container_id
      WHERE  c.id = $1 LIMIT 1`, [id]);

   if (!rows.length) return ok([]);
   const r = rows[0];
   return ok([{
      id: String(r.id), title: r.title, text: r.text,
      tags: JSON.parse(r.tags), searchterms: JSON.parse(r.searchterms),
      persons: JSON.parse(r.persons), groups: JSON.parse(r.groups),
      orgs: JSON.parse(r.orgs), topics: JSON.parse(r.topics),
      todos: JSON.parse(r.todos), appointments: JSON.parse(r.appointments),
      minutes: { id: r.minutes_id, title: r.minutes_title, date: r.minutes_date, kind: r.minutes_kind },
   }]);
}


// ── PUT /ajax/v1.0/minutes/chunks/:id  (single chunk update) ─────────────────

export async function putChunk(id, body, session) {
   if (!id)   return err('Fehlende Chunk-ID');
   if (!body)  return err('Ungültiger oder leerer Request-Body');

   // Find any containing minutes and check permission
   const refs = await query(`
      SELECT container_id FROM is_chunk_refs
      WHERE chunk_id = $1 AND container_type = 'minutes'`, [id]);
   let maxPerm = 0;
   for (const ref of refs) {
      const p = await recordPerms(`minutes/${ref.container_id}`, session);
      if (p > maxPerm) maxPerm = p;
   }
   if (!maxPerm) return err('Keine Leseberechtigung für diesen Chunk');
   if (!(maxPerm & 14)) return err('Keine Schreibberechtigung für diesen Chunk');

   await query(`
      UPDATE is_chunks SET
         title       = COALESCE(NULLIF(b->>'title',''), title),
         text        = COALESCE(b->>'text', text),
         tags        = ARRAY(SELECT jsonb_array_elements_text(COALESCE(b->'tags', to_jsonb(tags)))),
         searchterms = ARRAY(SELECT jsonb_array_elements_text(COALESCE(b->'searchterms', to_jsonb(searchterms)))),
         data        = jsonb_build_object(
                          'persons',      COALESCE(b->'persons',      COALESCE(data->'persons',      '[]'::jsonb)),
                          'groups',       COALESCE(b->'groups',       COALESCE(data->'groups',       '[]'::jsonb)),
                          'orgs',         COALESCE(b->'orgs',         COALESCE(data->'orgs',         '[]'::jsonb)),
                          'topics',       COALESCE(b->'topics',       COALESCE(data->'topics',       '[]'::jsonb)),
                          'todos',        COALESCE(b->'todos',        COALESCE(data->'todos',        '[]'::jsonb)),
                          'appointments', COALESCE(b->'appointments', COALESCE(data->'appointments', '[]'::jsonb))
                       ),
         updated_at  = NOW()
      FROM (SELECT $1::jsonb AS b) t
      WHERE id = $2`, [JSON.stringify(body), id]);

   return okMsg('');
}
