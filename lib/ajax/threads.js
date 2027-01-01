// AJAX handlers for /ajax/v1.0/threads/*
// Mirrors siteadmin/ajax/threads.tcl

import { query, queryOne, beginTransaction } from '../db.js';
import { checkAccess }     from '../session.js';
import { config }          from '../config.js';
import path                from 'node:path';
import { readdir, stat as fsStat, unlink } from 'node:fs/promises';
import { publicDenied } from '../docRights.js';

const PUBLIC_MSG = '„Öffentlich“ darf nur mit dem Recht may_openfor_public vergeben werden';

const ok    = (records) => ({ Result: 'OK', Records: records });
const okMsg = (msg = '') => ({ Result: 'OK', Message: msg });
const err   = (msg)     => ({ Result: 'ERROR', Message: msg });

function groupList(session) {
   const groups = (session?.groups ?? []).filter(g => /^\d+$/.test(g) && BigInt(g) > 0n);
   return groups.length ? groups.join(',') : '0';
}

async function recordPerms(threadid, session) {
   const p = await checkAccess(`thread/${threadid}`, session);
   if (typeof p !== 'number') return 0;
   return p;
}

async function upsertDocEntry({ docpath, id, title, audience, contribute, publisher }) {
   const ownerAccount = config.ownerAccount ? String(config.ownerAccount) : null;
   const exists = await queryOne('SELECT 1 FROM is_docs WHERE path = $1', [docpath]);
   if (!exists) {
      await query(
         `INSERT INTO is_docs (path, doctype, uuid, title, audience, contribute, publisher, owner)
          VALUES ($1, 'thread', $2, $3, $4, $5, $6, $7)`,
         [docpath, id, title || null,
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

function threadFilesDir(threadid, lang = 'de') {
   return path.join(config.workbase, lang, `thread.${threadid}`, 'files');
}


// ── GET /ajax/v1.0/threads/threads  (list) ───────────────────────────────────

export async function getList(session) {
   const glist = groupList(session);

   const rows = await query(`
      SELECT t.threadid,
             COALESCE(d.title, '')                    AS title,
             COALESCE(d.path, '')                     AS path,
             COALESCE(t.status, 'open')               AS status,
             COALESCE(t.deadline::text, '')            AS deadline,
             COALESCE(t.kind, '')                      AS kind,
             COALESCE(t.priority, 'normal')            AS priority,
             COUNT(p.id)::int                          AS post_count,
             COALESCE(MAX(p.timestamp)::text, '')      AS last_post
      FROM   is_threads t
      JOIN   is_docs d ON d.uuid = t.threadid
      LEFT   JOIN is_posts p ON p.threadid = t.threadid
      WHERE  (   d.audience   IN (${glist})
              OR d.contribute IN (${glist})
              OR d.publisher  IN (${glist})
              OR d.owner      IN (${glist})
              OR d.observer   IN (${glist}))
      GROUP  BY t.threadid, d.title, d.path, t.status,
                t.deadline, t.kind, t.priority, t.created
      ORDER  BY t.created DESC NULLS LAST`, []);

   return ok(rows.map(r => ({
      id:        String(r.threadid),
      title:     r.title     ?? '',
      path:      r.path      ?? '',
      status:    r.status    ?? 'open',
      deadline:  r.deadline  ?? '',
      kind:      r.kind      ?? '',
      priority:  r.priority  ?? 'normal',
      postCount: Number(r.post_count ?? 0),
      lastPost:  r.last_post ?? '',
      hasNew:    false, // access log not ported — always false
   })));
}


// ── GET /ajax/v1.0/threads/threads/:id  (single) ─────────────────────────────

export async function getSingle(id, session) {
   const perm = await recordPerms(id, session);
   if (!perm) return err('Keine Leseberechtigung für diesen Thread');

   const meta = await queryOne(`
      SELECT t.threadid,
             COALESCE(d.title, '')               AS title,
             COALESCE(t.status,   'open')         AS status,
             COALESCE(t.deadline::text, '')        AS deadline,
             COALESCE(t.kind, '')                  AS kind,
             COALESCE(t.priority, 'normal')         AS priority,
             COALESCE(d.audience::text,   '0')     AS audience,
             COALESCE(d.contribute::text, '0')     AS contribute,
             COALESCE(d.publisher::text,  '0')     AS publisher,
             COALESCE(d.owner::text,      '0')     AS owner
      FROM   is_threads t
      JOIN   is_docs d ON d.uuid = t.threadid
      WHERE  t.threadid = $1`, [id]);
   if (!meta) return ok([]);

   const publisher   = meta.publisher ?? '0';
   const sessionGroups = session?.groups ?? [];
   const isPublisher   = publisher !== '0' && sessionGroups.includes(publisher);

   const posts = await query(`
      SELECT p.postid,
             COALESCE(p.referencepostid, '0')              AS referencepostid,
             COALESCE(p.timestamp::text, '')                AS timestamp,
             COALESCE(p.headline, '')                       AS headline,
             COALESCE(p.text, '')                           AS text,
             COALESCE(p.author::text, '')                   AS author,
             COALESCE(per.displayname,
                NULLIF(TRIM(COALESCE(per.firstname,'')||' '||per.name),''),
                p.author::text, '')                         AS author_name,
             COALESCE(p.publisher_editable,   false)        AS publisher_editable,
             COALESCE(p.contributor_editable, false)        AS contributor_editable,
             COALESCE(p.change, false)                      AS change
      FROM   is_posts p
      LEFT   JOIN is_persons per ON per.pid = p.author
      WHERE  p.threadid = $1
      ORDER  BY p.timestamp ASC`, [id]);

   return ok([{
      id:          String(meta.threadid),
      title:       meta.title    ?? '',
      status:      meta.status   ?? 'open',
      deadline:    meta.deadline ?? '',
      kind:        meta.kind     ?? '',
      priority:    meta.priority ?? 'normal',
      audience:    meta.audience  ?? '0',
      contribute:  meta.contribute ?? '0',
      publisher:   publisher,
      owner:       meta.owner    ?? '0',
      isPublisher,
      posts: posts.map(p => ({
         postid:               String(p.postid),
         referencepostid:      p.referencepostid ?? '0',
         timestamp:            p.timestamp  ?? '',
         headline:             p.headline   ?? '',
         text:                 p.text       ?? '',
         author:               p.author     ?? '',
         authorName:           p.author_name ?? '',
         publisherEditable:    Boolean(p.publisher_editable),
         contributorEditable:  Boolean(p.contributor_editable),
         change:               Boolean(p.change),
      })),
   }]);
}


// ── GET /ajax/v1.0/threads/files?threadid=  (file list) ──────────────────────

export async function getFiles(threadid, session, lang = 'de') {
   const perm = await recordPerms(threadid, session);
   if (!perm) return err('Keine Berechtigung');

   const filesDir = threadFilesDir(threadid, lang);
   const files = [];
   try {
      const entries = await readdir(filesDir, { withFileTypes: true });
      for (const entry of entries) {
         if (!entry.isFile()) continue;
         const name = entry.name;
         if (/\.bak$|~$|^\.|^_/.test(name)) continue;
         const info  = await fsStat(path.join(filesDir, name));
         const mtime = info.mtime.toISOString().slice(0, 16).replace('T', ' ');
         const dlUrl = `/node/files/fetch?lang=${lang}&docdir=${encodeURIComponent('thread.' + threadid)}&subdir=files&file=${encodeURIComponent(name)}`;
         files.push({ name, size: info.size, date: mtime, url: dlUrl });
      }
   } catch { /* directory absent */ }

   return ok(files);
}


// ── PUT /ajax/v1.0/threads/threads/:id  (create or update) ───────────────────

export async function putThread(id, body, session, globalPerm) {
   if (!id)   return err('Fehlende Thread-ID');
   if (!body) return err('Ungültiger oder leerer Request-Body');

   const docExists = !!(await queryOne('SELECT 1 FROM is_docs WHERE path = $1', [`thread/${id}`]));
   if (docExists) {
      const perm = await recordPerms(id, session);
      if (!(perm & 8)) return err('Keine Adminberechtigung für diesen Thread');
   } else {
      if (!(globalPerm & 6)) return err('Keine Berechtigung zum Erstellen');
   }

   // Extract is_docs fields
   const meta = await queryOne(
      `SELECT COALESCE(b->>'title','')      AS title,
              NULLIF(b->>'audience','')      AS audience,
              NULLIF(b->>'contribute','')    AS contribute,
              NULLIF(b->>'publisher','')     AS publisher
       FROM (SELECT $1::jsonb AS b) t`, [JSON.stringify(body)]);

   let audience   = meta.audience;
   let contribute = meta.contribute;
   let publisher  = meta.publisher;

   // For new threads: the user's first real group, else all logged-in users may
   // read and write and the author manages the thread. Never a pseudo group 1–3.
   if (!docExists) {
      const group = (session?.groups ?? []).find(g => Number(g) >= 2005000);
      publisher  ||= group ?? String(session.userid);
      contribute ||= group ?? '2';
      audience   ||= group ?? '2';
   }

   const current = await queryOne(
      `SELECT audience::text, contribute::text, publisher::text FROM is_docs WHERE path = $1`, [`thread/${id}`]);
   if (publicDenied({ audience, contribute, publisher }, current, session)) return err(PUBLIC_MSG);

   await upsertDocEntry({
      docpath: `thread/${id}`, id,
      title: meta.title, audience, contribute, publisher,
   });

   // Upsert is_threads (created only on INSERT)
   await query(`
      INSERT INTO is_threads (threadid, created, deadline, kind, priority, status)
      SELECT $1, NOW(),
             NULLIF(b->>'deadline','')::date,
             COALESCE(NULLIF(b->>'kind',''), ''),
             COALESCE(NULLIF(b->>'priority',''), 'normal'),
             COALESCE(NULLIF(b->>'status',''), 'open')
      FROM (SELECT $2::jsonb AS b) t
      ON CONFLICT (threadid) DO UPDATE SET
         deadline = EXCLUDED.deadline, kind = EXCLUDED.kind,
         priority = EXCLUDED.priority, status = EXCLUDED.status`, [id, JSON.stringify(body)]);

   return okMsg('');
}


// ── PUT /ajax/v1.0/threads/posts/:postid  (create post) ──────────────────────

export async function putPost(postid, body, session) {
   if (!postid) return err('Fehlende Post-ID');
   if (!body)   return err('Ungültiger oder leerer Request-Body');

   const meta = await queryOne(
      `SELECT NULLIF(b->>'threadid','')                          AS threadid,
              COALESCE(b->>'referencepostid','0')                AS referencepostid,
              COALESCE(b->>'headline','')                        AS headline,
              COALESCE(b->>'text','')                            AS text,
              COALESCE((b->>'publisherEditable')::boolean,false) AS publisher_editable,
              COALESCE((b->>'contributorEditable')::boolean,false) AS contributor_editable,
              COALESCE((b->>'change')::boolean,false)            AS is_change
       FROM (SELECT $1::jsonb AS b) t`, [JSON.stringify(body)]);

   const threadid = meta?.threadid;
   if (!threadid) return err('Fehlende threadid im Body');

   const perm = await recordPerms(threadid, session);
   if (!perm)      return err('Keine Berechtigung für diesen Thread');
   if (!(perm & 14)) return err('Keine Schreibberechtigung für diesen Thread');

   // Idempotency
   const existing = await queryOne('SELECT 1 FROM is_posts WHERE postid = $1', [postid]);
   if (existing) return okMsg('');

   let pubEditable  = Boolean(meta.publisher_editable);
   let contEditable = Boolean(meta.contributor_editable);
   const isChange   = Boolean(meta.is_change);
   const refpostid  = meta.referencepostid || '0';

   // Inherit editability flags from superseded post
   if (isChange && refpostid && refpostid !== '0') {
      const orig = await queryOne(
         `SELECT publisher_editable, contributor_editable FROM is_posts WHERE postid = $1`, [refpostid]);
      if (orig) {
         pubEditable  = Boolean(orig.publisher_editable);
         contEditable = Boolean(orig.contributor_editable);
      }
   }

   const userid = session?.userid ? String(session.userid) : null;
   const ts     = new Date().toISOString().slice(0, 19).replace('T', ' ');

   await query(`
      INSERT INTO is_posts
         (threadid, referencepostid, postid, emoticon, timestamp,
          text, headline, author, kind, attachments,
          likes, dislikes, agree, disagree,
          change, publisher_editable, contributor_editable)
      VALUES ($1, $2, $3, '', $4, $5, $6, $7, '', '', '', '', '', '',
              $8, $9, $10)`,
      [threadid, refpostid, postid, ts,
       meta.text ?? '', meta.headline ?? '', userid,
       isChange, pubEditable, contEditable]);

   // Ensure is_threads row exists
   await query(`
      INSERT INTO is_threads (threadid, created, status, priority)
      VALUES ($1, $2, 'open', 'normal')
      ON CONFLICT (threadid) DO NOTHING`, [threadid, ts]);

   return okMsg('');
}


// ── DELETE /ajax/v1.0/threads/threads/:id ────────────────────────────────────

export async function delThread(id, session) {
   if (!id) return err('Fehlende ID');
   const perm = await recordPerms(id, session);
   if (!perm)     return err('Keine Berechtigung');
   if (!(perm & 8)) return err('Keine Löschberechtigung');

   const tx = await beginTransaction();
   try {
      await query(`DELETE FROM is_posts   WHERE threadid  = $1`, [id]);
      await query(`DELETE FROM is_threads WHERE threadid  = $1`, [id]);
      await query(`DELETE FROM is_docs    WHERE path = 'thread/' || $1`, [id]);
      await tx.commit();
   } catch (e) {
      await tx.rollback();
      return err(String(e.message));
   }

   return okMsg('');
}


// ── DELETE /ajax/v1.0/threads/posts/:postid ──────────────────────────────────

export async function delPost(postid, session) {
   if (!postid) return err('Fehlende ID');

   const postRow = await queryOne('SELECT threadid FROM is_posts WHERE postid = $1', [postid]);
   if (!postRow) return err('Post nicht gefunden');

   const perm = await recordPerms(postRow.threadid, session);
   if (!(perm & 2)) return err('Nur Publisher dürfen Beiträge löschen');

   // Simple delete — version chain logic is complex; just delete the post
   await query('DELETE FROM is_posts WHERE postid = $1', [postid]);
   return okMsg('');
}


// ── DELETE /ajax/v1.0/threads/files?threadid=&file=  (delete file) ───────────

export async function delFile(threadid, filename, session, lang = 'de') {
   if (!threadid) return err('Fehlende threadid');
   const perm = await recordPerms(threadid, session);
   if (!(perm & 8)) return err('Keine Berechtigung zum Löschen');

   const filesDir  = threadFilesDir(threadid, lang);
   const filePath  = path.join(filesDir, path.basename(filename));
   if (!filePath.startsWith(filesDir)) return err('Ungültiger Dateiname');

   try { await unlink(filePath); } catch { return err('Datei nicht gefunden'); }
   return okMsg('');
}
