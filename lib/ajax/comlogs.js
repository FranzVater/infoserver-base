// AJAX handlers for /ajax/v1.0/comlogs/*
// Mirrors infoserver-base/siteadmin/ajax/comlogs.tcl

import { readdir, unlink as fsUnlink,
         stat  as fsStat, rm as fsRm }          from 'node:fs/promises';
import path                                    from 'node:path';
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

async function upsertDocEntry({ docpath, id, audience, contribute, publisher }) {
   const ownerAccount = config.ownerAccount ? String(config.ownerAccount) : null;
   const exists = await queryOne('SELECT 1 FROM is_docs WHERE path = $1', [docpath]);
   if (!exists) {
      await query(
         `INSERT INTO is_docs (path, doctype, uuid, audience, contribute, publisher, owner)
          VALUES ($1, 'comlogs', $2, $3, $4, $5, $6)`,
         [docpath, id,
          audience || null, contribute || null, publisher || null, ownerAccount]);
   } else {
      const sets = ['uuid = $1'];
      const vals = [id];
      let i = 2;
      if (audience)     { sets.push(`audience   = $${i++}`); vals.push(audience);     }
      if (contribute)   { sets.push(`contribute = $${i++}`); vals.push(contribute);   }
      if (publisher)    { sets.push(`publisher  = $${i++}`); vals.push(publisher);    }
      if (ownerAccount) { sets.push(`owner      = $${i++}`); vals.push(ownerAccount); }
      vals.push(docpath);
      await query(`UPDATE is_docs SET ${sets.join(', ')} WHERE path = $${i}`, vals);
   }
}

const SUBJECT_NAME_SQL = `
   CASE cl.subject_type
      WHEN 'person'    THEN (SELECT displayname FROM is_persons    WHERE pid   = cl.subject_id)
      WHEN 'ou'        THEN (SELECT name        FROM is_ou         WHERE ouid  = cl.subject_id)
      WHEN 'usergroup' THEN (SELECT nickname    FROM is_usergroups WHERE ugid  = cl.subject_id)
      WHEN 'peergroup' THEN (SELECT nickname    FROM is_peergroups WHERE pgid  = cl.subject_id)
      ELSE cl.subject_id::text
   END`;


// ── GET /ajax/v1.0/comlogs/contexts ──────────────────────────────────────────

export async function getContexts(session) {
   const userId = session?.userid ? String(session.userid) : null;
   if (!userId) return ok([]);

   const results = [];
   const personRow = await queryOne(
      `SELECT COALESCE(displayname,
                 NULLIF(TRIM(COALESCE(firstname,'')||' '||COALESCE(name,'')), ''),
                 login, '') AS name
       FROM is_persons p
       LEFT JOIN is_users u ON u.pid = p.pid
       WHERE p.pid = $1`, [Number(userId)]).catch(() => null);
   if (personRow) results.push({ type: 'person', id: userId, name: personRow.name ?? '' });

   const intGroups = (session?.groups ?? []).filter(g => /^\d+$/.test(String(g)));
   if (intGroups.length) {
      const ugRows = await query(
         `SELECT ugid::text AS id, nickname AS name FROM is_usergroups
          WHERE ugid = ANY($1::bigint[]) ORDER BY nickname`, [intGroups]).catch(() => []);
      for (const r of ugRows) results.push({ type: 'usergroup', id: r.id, name: r.name ?? '' });

      const pgRows = await query(
         `SELECT pgid::text AS id, nickname AS name FROM is_peergroups
          WHERE pgid = ANY($1::bigint[]) ORDER BY nickname`, [intGroups]).catch(() => []);
      for (const r of pgRows) results.push({ type: 'peergroup', id: r.id, name: r.name ?? '' });
   }
   return ok(results);
}


// ── GET /ajax/v1.0/comlogs/partners ──────────────────────────────────────────

export async function getPartners(session, params) {
   const glist     = groupList(session);
   const publisher = /^\d+$/.test(params.publisher ?? '') ? params.publisher : '';
   const validTypes = ['person', 'ou', 'usergroup', 'peergroup'];
   const type      = validTypes.includes(params.type) ? params.type : '';
   const q         = (params.q ?? '').trim();

   const nameExpr = `CASE cl.subject_type
      WHEN 'person'    THEN (SELECT displayname FROM is_persons    WHERE pid   = cl.subject_id)
      WHEN 'ou'        THEN (SELECT name        FROM is_ou         WHERE ouid  = cl.subject_id)
      WHEN 'usergroup' THEN (SELECT nickname    FROM is_usergroups WHERE ugid  = cl.subject_id)
      WHEN 'peergroup' THEN (SELECT nickname    FROM is_peergroups WHERE pgid  = cl.subject_id)
      ELSE cl.subject_id::text END`;

   const where = [`(d.audience IN (${glist}) OR d.contribute IN (${glist})
                    OR d.owner IN (${glist}) OR d.publisher IN (${glist}) OR d.observer IN (${glist}))`];
   const vals  = [];
   if (publisher) { where.push(`d.publisher = $${vals.length+1}`); vals.push(publisher); }
   if (type)      { where.push(`cl.subject_type = $${vals.length+1}`); vals.push(type); }

   const havingClause = q ? `HAVING (${nameExpr}) ILIKE $${vals.length+1}` : '';
   if (q) vals.push(`%${q}%`);

   const rows = await query(`
      SELECT cl.subject_type, cl.subject_id::text AS subject_id,
             (${nameExpr}) AS name,
             COUNT(cl.id)::int AS count
      FROM   is_comlogs cl
      JOIN   is_docs d ON d.path = 'comlogs/' || cl.id
      WHERE  ${where.join(' AND ')}
      GROUP  BY cl.subject_type, cl.subject_id
      ${havingClause}
      ORDER  BY name`, vals).catch(() => []);

   return ok(rows.map(r => ({
      type:  r.subject_type,
      id:    r.subject_id ?? '',
      name:  r.name ?? '',
      count: Number(r.count ?? 0),
   })));
}


// ── GET /ajax/v1.0/comlogs/subjects ──────────────────────────────────────────

export async function getSubjects(session, params) {
   const validTypes = ['person', 'ou', 'usergroup', 'peergroup'];
   const type = validTypes.includes(params.type) ? params.type : '';
   if (!type) return ok([]);
   const like = (params.q ?? '').trim() ? `%${params.q.trim()}%` : '%';

   let rows = [];
   if (type === 'person') {
      rows = await query(
         `SELECT pid::text AS id, 'person' AS type, displayname AS name
          FROM   is_persons
          WHERE  displayname ILIKE $1
          ORDER  BY displayname LIMIT 80`, [like]).catch(() => []);
   } else if (type === 'ou') {
      rows = await query(
         `SELECT ouid::text AS id, 'ou' AS type, name
          FROM   is_ou WHERE name ILIKE $1 ORDER BY name LIMIT 80`, [like]).catch(() => []);
   } else if (type === 'usergroup') {
      rows = await query(
         `SELECT ugid::text AS id, 'usergroup' AS type, nickname AS name
          FROM   is_usergroups WHERE nickname ILIKE $1 ORDER BY name LIMIT 80`, [like]).catch(() => []);
   } else if (type === 'peergroup') {
      rows = await query(
         `SELECT pgid::text AS id, 'peergroup' AS type, nickname AS name
          FROM   is_peergroups WHERE nickname ILIKE $1 ORDER BY name LIMIT 80`, [like]).catch(() => []);
   }
   return ok(rows.map(r => ({ type: r.type, id: r.id ?? '', name: r.name ?? '' })));
}


// ── GET /ajax/v1.0/comlogs/comlogs  (list) ───────────────────────────────────

export async function getList(session, params) {
   const glist      = groupList(session);
   const group      = /^\d+$/.test(params.group ?? '') ? params.group : '';
   const publisher  = /^\d+$/.test(params.publisher ?? '') ? params.publisher : '';
   const subject_id = /^\d+$/.test(params.subject_id ?? '') ? params.subject_id : '';
   const validTypes = ['person', 'ou', 'usergroup', 'peergroup'];
   const subject_type = validTypes.includes(params.subject_type) ? params.subject_type : '';
   let limit  = parseInt(params.limit  ?? '100', 10);
   let offset = parseInt(params.offset ?? '0',   10);
   if (isNaN(limit)  || limit  < 1) limit  = 100;
   if (isNaN(offset) || offset < 0) offset = 0;
   if (limit > 500) limit = 500;

   const where = [];
   const vals  = [];
   if (subject_type) { where.push(`cl.subject_type = $${vals.length+1}`); vals.push(subject_type); }
   if (subject_id)   { where.push(`cl.subject_id   = $${vals.length+1}`); vals.push(subject_id);   }
   if (group)        { where.push(`d.audience      = $${vals.length+1}`); vals.push(group);         }
   if (publisher)    { where.push(`d.publisher     = $${vals.length+1}`); vals.push(publisher);     }

   const rows = await query(`
      SELECT cl.id, cl.subject_type, cl.subject_id::text,
             (${SUBJECT_NAME_SQL}) AS subject_name,
             COUNT(DISTINCT r.chunk_id)::int AS chunk_count,
             cl.updated_at::text             AS updated_at
      FROM   is_comlogs cl
      JOIN   is_docs d ON d.path = 'comlogs/' || cl.id
      LEFT JOIN is_chunk_refs r
             ON  r.container_type = 'comlogs'
             AND r.container_id   = cl.id
      WHERE  (   d.audience   IN (${glist})
              OR d.contribute IN (${glist})
              OR d.owner      IN (${glist})
              OR d.publisher  IN (${glist})
              OR d.observer   IN (${glist}))
      ${where.length ? `AND ${where.join(' AND ')}` : ''}
      GROUP  BY cl.id, cl.subject_type, cl.subject_id, cl.updated_at
      ORDER  BY cl.updated_at DESC NULLS LAST
      LIMIT  ${limit} OFFSET ${offset}`, vals);

   return ok(rows.map(r => ({
      id:          String(r.id),
      subjectType: r.subject_type  ?? '',
      subjectId:   r.subject_id    ?? '',
      subjectName: r.subject_name  ?? '',
      chunkCount:  Number(r.chunk_count ?? 0),
      updatedAt:   r.updated_at    ?? '',
   })));
}


// ── GET /ajax/v1.0/comlogs/comlogs/:id  (single) ─────────────────────────────

export async function getSingle(id, session) {
   const perm = await recordPerms(`comlogs/${id}`, session);
   if (!perm) return err('Keine Leseberechtigung für dieses Comlog');

   const rows = await query(`
      SELECT cl.id, cl.subject_type, cl.subject_id::text,
             (${SUBJECT_NAME_SQL}) AS subject_name,
             COALESCE(d.audience::text,   '0') AS audience,
             COALESCE(d.contribute::text, '0') AS contribute,
             COALESCE(d.publisher::text,  '0') AS publisher,
             COALESCE(
                jsonb_agg(
                   jsonb_build_object(
                      'id',          c.id,
                      'title',       c.title,
                      'text',        c.text,
                      'contactType', COALESCE(c.data->>'contact_type', ''),
                      'createdBy',   COALESCE((c.data->>'created_by')::text, ''),
                      'tags',        to_jsonb(c.tags),
                      'searchterms', to_jsonb(c.searchterms),
                      'persons',     COALESCE(c.data->'persons', '[]'::jsonb),
                      'groups',      COALESCE(c.data->'groups',  '[]'::jsonb),
                      'orgs',        COALESCE(c.data->'orgs',    '[]'::jsonb),
                      'topics',      COALESCE(c.data->'topics',  '[]'::jsonb),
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
      FROM   is_comlogs cl
      LEFT   JOIN is_docs d ON d.path = 'comlogs/' || cl.id
      LEFT   JOIN is_chunk_refs r ON r.container_type = 'comlogs' AND r.container_id = cl.id
      LEFT   JOIN is_chunks c ON c.id = r.chunk_id
      WHERE  cl.id = $1
      GROUP  BY cl.id, cl.subject_type, cl.subject_id,
                d.audience, d.contribute, d.publisher`, [id]);

   if (!rows.length) return ok([]);
   const r = rows[0];
   const ver = await queryOne(`SELECT updated_at::text AS v FROM is_comlogs WHERE id = $1`, [id]);
   return ok([{
      version:          ver?.v ?? '',
      id:          String(r.id),
      subjectType: r.subject_type ?? '',
      subjectId:   r.subject_id   ?? '',
      subjectName: r.subject_name ?? '',
      audience:    r.audience     ?? '0',
      contribute:  r.contribute   ?? '0',
      publisher:   r.publisher    ?? '0',
      chunks:      JSON.parse(r.chunks ?? '[]'),
   }]);
}


// ── PUT /ajax/v1.0/comlogs/comlogs/:id  (save) ───────────────────────────────

export async function put(id, body, session, globalPerm) {
   if (!id)   return err('Fehlende ID');
   if (!body) return err('Ungültiger oder leerer Request-Body');

   const docExists = !!(await queryOne('SELECT 1 FROM is_docs WHERE path = $1', [`comlogs/${id}`]));
   if (docExists) {
      const perm = await recordPerms(`comlogs/${id}`, session);
      if (!(perm & 14)) return err('Keine Schreibberechtigung für dieses Comlog');
   } else {
      if (!(globalPerm & 6)) return err('Keine Schreibberechtigung');
   }

   const meta = await queryOne(
      `SELECT NULLIF(b->>'audience','')   AS audience,
              NULLIF(b->>'contribute','')  AS contribute,
              NULLIF(b->>'publisher','')   AS publisher,
              NULLIF(b->>'subjectType','') AS subject_type,
              NULLIF(b->>'subjectId','')   AS subject_id
       FROM (SELECT $1::jsonb AS b) t`, [JSON.stringify(body)]);

   const current = await queryOne(
      `SELECT audience::text, contribute::text, publisher::text FROM is_docs WHERE path = $1`, [`comlogs/${id}`]);
   if (publicDenied(meta, current, session)) return err(PUBLIC_MSG);

   await upsertDocEntry({
      docpath: `comlogs/${id}`, id,
      audience: meta.audience, contribute: meta.contribute, publisher: meta.publisher,
   });

   const docOwnerRow = await queryOne(
      `SELECT COALESCE(owner::text,'') AS owner FROM is_docs WHERE path = $1`, [`comlogs/${id}`]);
   const docowner = docOwnerRow?.owner || null;
   const userid   = session?.userid ? String(session.userid) : null;
   const bodyJson = JSON.stringify(body);

   let deletedChunks = [];
   const tx = await beginTransaction();
   try {
      // Gleichzeitiges Bearbeiten: version = updated_at beim Laden (getSingle). Hat
      // inzwischen jemand anderes gespeichert, nicht überschreiben (Seite bietet Neuladen an).
      if (body.version) {
         const cur = await queryOne(`SELECT updated_at::text AS v FROM is_comlogs WHERE id = $1 FOR UPDATE`, [id]);
         if (cur && cur.v !== String(body.version)) {
            await tx.rollback();
            return { ...err('Das Comlog wurde inzwischen von jemand anderem gespeichert.'), Conflict: true };
         }
      }
      // 1. Upsert comlog header
      await query(`
         INSERT INTO is_comlogs (id, subject_type, subject_id, created_by, created_at, updated_at)
         SELECT $1,
                COALESCE(NULLIF(b->>'subjectType',''), 'person'),
                COALESCE(NULLIF(b->>'subjectId',''), '0')::bigint,
                $2::bigint, NOW(), NOW()
         FROM (SELECT $3::jsonb AS b) t
         ON CONFLICT (id) DO UPDATE SET
            subject_type = EXCLUDED.subject_type,
            subject_id   = EXCLUDED.subject_id,
            updated_at   = NOW()`, [id, userid, bodyJson]);

      // 2. Upsert chunks (contact_type + created_by in data JSONB)
      await query(`
         INSERT INTO is_chunks (id, title, text, tags, searchterms, data, created_at, updated_at)
         SELECT elem->>'id', COALESCE(elem->>'title',''), COALESCE(elem->>'text',''),
                ARRAY(SELECT jsonb_array_elements_text(COALESCE(elem->'tags','[]'::jsonb))),
                ARRAY(SELECT jsonb_array_elements_text(COALESCE(elem->'searchterms','[]'::jsonb))),
                jsonb_build_object(
                   'contact_type', COALESCE(elem->>'contactType',''),
                   'created_by',   $2::bigint,
                   'persons',      COALESCE(elem->'persons','[]'::jsonb),
                   'groups',       COALESCE(elem->'groups', '[]'::jsonb),
                   'orgs',         COALESCE(elem->'orgs',   '[]'::jsonb),
                   'topics',       COALESCE(elem->'topics', '[]'::jsonb)
                ),
                NOW(), NOW()
         FROM (SELECT $1::jsonb AS b) t,
              jsonb_array_elements(COALESCE(b->'chunks','[]'::jsonb)) WITH ORDINALITY AS arr(elem, ordinality)
         WHERE COALESCE(elem->>'id','') != ''
         ON CONFLICT (id) DO UPDATE SET
            title = EXCLUDED.title, text = EXCLUDED.text,
            tags = EXCLUDED.tags, searchterms = EXCLUDED.searchterms,
            data = is_chunks.data || jsonb_build_object(
               'contact_type', EXCLUDED.data->>'contact_type',
               'persons',      EXCLUDED.data->'persons',
               'groups',       EXCLUDED.data->'groups',
               'orgs',         EXCLUDED.data->'orgs',
               'topics',       EXCLUDED.data->'topics'
            ),
            updated_at = NOW()`, [bodyJson, userid]);

      // 3. Replace chunk refs; Einträge, die aus dem Comlog entfernt wurden, merken
      const prevRefs = await query(
         `SELECT chunk_id FROM is_chunk_refs WHERE container_type = 'comlogs' AND container_id = $1`, [id]);
      const keepIds  = new Set((body.chunks ?? []).map(c => String(c?.id ?? '')).filter(Boolean));
      const removed  = prevRefs.map(r => r.chunk_id).filter(c => !keepIds.has(c));
      await query(`DELETE FROM is_chunk_refs WHERE container_type = 'comlogs' AND container_id = $1`, [id]);
      await query(`
         INSERT INTO is_chunk_refs (container_type, container_id, chunk_id, sort_order)
         SELECT 'comlogs', $1, elem->>'id', (ordinality - 1)::int
         FROM (SELECT $2::jsonb AS b) t,
              jsonb_array_elements(COALESCE(b->'chunks','[]'::jsonb)) WITH ORDINALITY AS arr(elem, ordinality)
         WHERE COALESCE(elem->>'id','') != ''`, [id, bodyJson]);

      // 4. Delete removed todos
      await query(`
         DELETE FROM is_todo
         WHERE chunk_id IN (
            SELECT chunk_id FROM is_chunk_refs WHERE container_type = 'comlogs' AND container_id = $1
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
            SELECT chunk_id FROM is_chunk_refs WHERE container_type = 'comlogs' AND container_id = $1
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

      // 8. Entfernte Einträge ganz löschen (samt ToDos und Terminen), sofern kein anderer
      //    Container (z.B. Protokoll) sie noch verwendet
      if (removed.length) {
         const orphans = await query(
            `SELECT c FROM unnest($1::text[]) AS c
             WHERE NOT EXISTS (SELECT 1 FROM is_chunk_refs r WHERE r.chunk_id = c)`, [removed]);
         deletedChunks = orphans.map(r => r.c);
         if (deletedChunks.length) {
            await query(`DELETE FROM is_todo         WHERE chunk_id = ANY($1::text[])`, [deletedChunks]);
            await query(`DELETE FROM is_appointments WHERE chunk_id = ANY($1::text[])`, [deletedChunks]);
            await query(`DELETE FROM is_chunks       WHERE id       = ANY($1::text[])`, [deletedChunks]);
         }
      }

      await tx.commit();
   } catch (e) {
      await tx.rollback();
      return err(String(e.message));
   }

   // Anhänge gelöschter Einträge (best effort, außerhalb der Transaktion)
   for (const c of deletedChunks) {
      await fsRm(chunkFilesDir(c), { recursive: true, force: true }).catch(() => {});
   }

   const ver = await queryOne(`SELECT updated_at::text AS v FROM is_comlogs WHERE id = $1`, [id]);
   return { ...okMsg(''), version: ver?.v ?? '' };
}


// ── PATCH /ajax/v1.0/comlogs/comlogs/:uuid  (todo update) ────────────────────

export async function patch(uuid, body, session) {
   if (!uuid) return err('Fehlende ToDo-UUID');
   if (!body)  return err('Ungültiger oder leerer Request-Body');

   const link = await queryOne(`
      SELECT cr.container_id
      FROM   is_todo t
      JOIN   is_chunk_refs cr ON cr.chunk_id = t.chunk_id AND cr.container_type = 'comlogs'
      WHERE  t.uuid = $1 LIMIT 1`, [uuid]);
   if (!link) return err('ToDo nicht gefunden oder kein zugehöriges Comlog');

   const perm = await recordPerms(`comlogs/${link.container_id}`, session);
   if (!perm)      return err('Keine Berechtigung für dieses Comlog');
   if (!(perm & 14)) return err('Keine Schreibberechtigung');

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


// ── DELETE /ajax/v1.0/comlogs/comlogs/:id ────────────────────────────────────

export async function del(id, params, session) {
   if (!id) return err('Fehlende ID');
   const perm = await recordPerms(`comlogs/${id}`, session);
   if (!perm)        return err('Keine Berechtigung für dieses Comlog');
   if (!(perm & 24)) return err('Keine Löschberechtigung');

   const deleteChunks = params?.chunks === '1';

   const chunkRows = deleteChunks
      ? await query(`SELECT chunk_id FROM is_chunk_refs WHERE container_type = 'comlogs' AND container_id = $1`, [id])
      : [];

   const tx = await beginTransaction();
   try {
      if (deleteChunks) {
         await query(`
            DELETE FROM is_chunks WHERE id IN (
               SELECT chunk_id FROM is_chunk_refs
               WHERE container_type = 'comlogs' AND container_id = $1)`, [id]);
      }
      await query(`DELETE FROM is_chunk_refs WHERE container_type = 'comlogs' AND container_id = $1`, [id]);
      await query(`DELETE FROM is_comlogs WHERE id = $1`, [id]);
      await query(`DELETE FROM is_docs WHERE path = 'comlogs/' || $1`, [id]);
      await tx.commit();
   } catch (e) {
      await tx.rollback();
      return err(String(e.message));
   }

   // Anhänge gelöschter Kontakt-Einträge mit aufräumen (best effort, außerhalb der Transaktion)
   for (const r of chunkRows) {
      await fsRm(chunkFilesDir(r.chunk_id), { recursive: true, force: true }).catch(() => {});
   }

   return okMsg('');
}


// Anhänge hängen am einzelnen Kontakt-Eintrag (is_chunks-Zeile), nicht am
// ganzen Comlog. Berechtigung richtet sich trotzdem nach dem Comlog, das den
// Eintrag referenziert — is_chunks selbst hat kein eigenes Rechtemodell.
// comlogId kommt vom Aufrufer direkt (nicht über is_chunk_refs aufgelöst),
// damit Anhänge schon beim Komponieren eines neuen, noch nicht gespeicherten
// Eintrags hochgeladen werden können.
export function chunkFilesDir(chunkId) {
   return path.join(config.workbase, 'de', `comlog_chunk.${chunkId}`);
}


// ── GET /ajax/v1.0/comlogs/files/:comlogId/:chunkId  (list files) ────────────

export async function getFiles(comlogId, chunkId, session) {
   const perm = await recordPerms(`comlogs/${comlogId}`, session);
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


// ── DELETE /ajax/v1.0/comlogs/files/:comlogId/:chunkId/:filename ────────────

export async function deleteFile(comlogId, chunkId, filename, session) {
   const perm = await recordPerms(`comlogs/${comlogId}`, session);
   if (typeof perm !== 'number' || !(perm & 6)) return err('Keine Schreibberechtigung');

   const safe = filename.replace(/[/\\:*?"<>|]/g, '_').replace(/^\.+/, '').trim();
   if (!safe) return err('Ungültiger Dateiname');

   const dir      = chunkFilesDir(chunkId);
   const filePath = path.resolve(path.join(dir, safe));
   if (!filePath.startsWith(path.resolve(dir))) return err('Ungültiger Pfad');

   await fsUnlink(filePath).catch(() => {});
   return okMsg('');
}
