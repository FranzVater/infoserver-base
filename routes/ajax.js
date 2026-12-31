// Routes: ajax (registered on import, see infoserver-node/server.js)
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { checkAccess } from '../lib/session.js';
import { config } from '../lib/config.js';
import * as minutesAjax from '../lib/ajax/minutes.js';
import * as issuesAjax from '../lib/ajax/issues.js';
import * as threadsAjax from '../lib/ajax/threads.js';
import * as comlogsAjax from '../lib/ajax/comlogs.js';
import { chownAsync, getSession, ajaxGate, MIME, serveFile } from '../lib/http.js';
import { sanitizeFilename } from '../lib/fileAccess.js';
import { app } from '../lib/app.js';

// ── Minutes ──────────────────────────────────────────────────────────────────

app.get('/ajax/v1.0/minutes/minutes', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/minutes');
   if (!ctx) return;
   return reply.send(await minutesAjax.getList(ctx.session, req.query ?? {}));
});

app.get('/ajax/v1.0/minutes/minutes/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/minutes');
   if (!ctx) return;
   return reply.send(await minutesAjax.getSingle(req.params.id, ctx.session));
});

app.put('/ajax/v1.0/minutes/minutes/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/minutes');
   if (!ctx) return;
   return reply.send(await minutesAjax.put(req.params.id, req.body, ctx.session, ctx.perm));
});

app.post('/ajax/v1.0/minutes/minutes/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/minutes');
   if (!ctx) return;
   const action = req.query?.action ?? '';
   return reply.send(await minutesAjax.post(req.params.id, action, ctx.session, ctx.perm));
});

app.patch('/ajax/v1.0/minutes/minutes/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/minutes');
   if (!ctx) return;
   return reply.send(await minutesAjax.patch(req.params.id, req.body, ctx.session));
});

app.delete('/ajax/v1.0/minutes/minutes/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/minutes');
   if (!ctx) return;
   return reply.send(await minutesAjax.del(req.params.id, req.query ?? {}, ctx.session));
});

app.get('/ajax/v1.0/minutes/chunks', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/minutes');
   if (!ctx) return;
   return reply.send(await minutesAjax.getChunks('', ctx.session, req.query ?? {}));
});

app.get('/ajax/v1.0/minutes/chunks/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/minutes');
   if (!ctx) return;
   return reply.send(await minutesAjax.getChunks(req.params.id, ctx.session, req.query ?? {}));
});

app.put('/ajax/v1.0/minutes/chunks/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/minutes');
   if (!ctx) return;
   return reply.send(await minutesAjax.putChunk(req.params.id, req.body, ctx.session));
});

// Datei-Anhänge pro Tagesordnungspunkt (chunk). Berechtigung hängt am
// Protokoll, das den Punkt referenziert (is_chunks hat kein eigenes
// Rechtemodell). minutesId kommt explizit von der Route (nicht über
// is_chunk_refs aufgelöst), damit Anhänge schon beim Komponieren eines
// neuen, noch ungespeicherten Punkts hochgeladen werden können.
app.get('/ajax/v1.0/minutes/files/:minutesId/:chunkId', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/minutes');
   if (!ctx) return;
   return reply.send(await minutesAjax.getFiles(req.params.minutesId, req.params.chunkId, ctx.session));
});

app.post('/ajax/v1.0/minutes/files/:minutesId/:chunkId', async (req, reply) => {
   const session = await getSession(req);
   if (!session) return reply.send({ Result: 'ERROR', Message: 'Nicht angemeldet' });
   const { minutesId, chunkId } = req.params;
   const perm = await checkAccess(`minutes/${minutesId}`, session);
   if (typeof perm !== 'number' || !(perm & 6))
      return reply.send({ Result: 'ERROR', Message: 'Keine Schreibberechtigung' });

   const dir = path.join(config.workbase, 'de', `minutes_chunk.${chunkId}`);
   await mkdir(dir, { recursive: true });
   const uploaded = [];
   for await (const part of req.parts()) {
      if (part.type !== 'file' || !part.filename) { await part.toBuffer().catch(() => {}); continue; }
      const safe = sanitizeFilename(part.filename);
      if (!safe) { await part.toBuffer().catch(() => {}); continue; }
      const chunks = [];
      for await (const c of part.file) chunks.push(c);
      const dest = path.join(dir, safe);
      await writeFile(dest, Buffer.concat(chunks));
      chownAsync(dest);
      uploaded.push(safe);
   }
   return reply.send({ Result: 'OK', Records: uploaded });
});

app.delete('/ajax/v1.0/minutes/files/:minutesId/:chunkId/:filename', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/minutes');
   if (!ctx) return;
   return reply.send(await minutesAjax.deleteFile(
      req.params.minutesId, req.params.chunkId, decodeURIComponent(req.params.filename), ctx.session));
});

app.get('/ajax/v1.0/minutes/dl/:minutesId/:chunkId/:filename', async (req, reply) => {
   const session = await getSession(req);
   if (!session) return reply.status(401).send('Unauthorized');
   const { minutesId, chunkId, filename } = req.params;
   const perm = await checkAccess(`minutes/${minutesId}`, session);
   if (typeof perm !== 'number' || !perm) return reply.status(403).send('Forbidden');
   const safe = sanitizeFilename(decodeURIComponent(filename));
   if (!safe) return reply.status(400).send('Bad filename');
   const dir      = path.join(config.workbase, 'de', `minutes_chunk.${chunkId}`);
   const filePath = path.resolve(path.join(dir, safe));
   if (!filePath.startsWith(path.resolve(dir))) return reply.status(403).send('Forbidden');
   try {
      const mime = MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
      const disp = /^(image|text|application\/pdf|video|audio)/.test(mime) ? 'inline' : 'attachment';
      reply.header('Content-Disposition', `${disp}; filename="${safe}"`);
      return serveFile(req, reply, filePath);
   } catch {
      return reply.status(404).send('Not found');
   }
});

// ── Issues ───────────────────────────────────────────────────────────────────

app.get('/ajax/v1.0/issues/issues', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/issues');
   if (!ctx) return;
   return reply.send(await issuesAjax.getList(ctx.session, req.query ?? {}));
});

app.get('/ajax/v1.0/issues/issues/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/issues');
   if (!ctx) return;
   return reply.send(await issuesAjax.getSingle(req.params.id, ctx.session));
});

app.put('/ajax/v1.0/issues/issues/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/issues');
   if (!ctx) return;
   return reply.send(await issuesAjax.put(req.params.id, req.body, ctx.session, ctx.perm));
});

app.patch('/ajax/v1.0/issues/issues/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/issues');
   if (!ctx) return;
   return reply.send(await issuesAjax.patch(req.params.id, req.body, ctx.session));
});

app.post('/ajax/v1.0/issues/issues/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/issues');
   if (!ctx) return;
   const action = req.query?.action ?? '';
   return reply.send(await issuesAjax.post(req.params.id, action, ctx.session));
});

app.delete('/ajax/v1.0/issues/issues/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/issues');
   if (!ctx) return;
   return reply.send(await issuesAjax.del(req.params.id, req.query ?? {}, ctx.session));
});

// Datei-Anhänge pro Sachstand (chunk). Berechtigung hängt am Issue, das den
// Sachstand referenziert (is_chunks hat kein eigenes Rechtemodell). issueId
// kommt explizit von der Route (nicht über is_chunk_refs aufgelöst), damit
// Anhänge schon beim Komponieren eines neuen, noch ungespeicherten Sachstands
// hochgeladen werden können.
app.get('/ajax/v1.0/issues/files/:issueId/:chunkId', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/issues');
   if (!ctx) return;
   return reply.send(await issuesAjax.getFiles(req.params.issueId, req.params.chunkId, ctx.session));
});

app.post('/ajax/v1.0/issues/files/:issueId/:chunkId', async (req, reply) => {
   const session = await getSession(req);
   if (!session) return reply.send({ Result: 'ERROR', Message: 'Nicht angemeldet' });
   const { issueId, chunkId } = req.params;
   const perm = await checkAccess(`issues/${issueId}`, session);
   if (typeof perm !== 'number' || !(perm & 6))
      return reply.send({ Result: 'ERROR', Message: 'Keine Schreibberechtigung' });

   const dir = path.join(config.workbase, 'de', `issue_chunk.${chunkId}`);
   await mkdir(dir, { recursive: true });
   const uploaded = [];
   for await (const part of req.parts()) {
      if (part.type !== 'file' || !part.filename) { await part.toBuffer().catch(() => {}); continue; }
      const safe = sanitizeFilename(part.filename);
      if (!safe) { await part.toBuffer().catch(() => {}); continue; }
      const chunks = [];
      for await (const c of part.file) chunks.push(c);
      const dest = path.join(dir, safe);
      await writeFile(dest, Buffer.concat(chunks));
      chownAsync(dest);
      uploaded.push(safe);
   }
   return reply.send({ Result: 'OK', Records: uploaded });
});

app.delete('/ajax/v1.0/issues/files/:issueId/:chunkId/:filename', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/issues');
   if (!ctx) return;
   return reply.send(await issuesAjax.deleteFile(
      req.params.issueId, req.params.chunkId, decodeURIComponent(req.params.filename), ctx.session));
});

app.get('/ajax/v1.0/issues/dl/:issueId/:chunkId/:filename', async (req, reply) => {
   const session = await getSession(req);
   if (!session) return reply.status(401).send('Unauthorized');
   const { issueId, chunkId, filename } = req.params;
   const perm = await checkAccess(`issues/${issueId}`, session);
   if (typeof perm !== 'number' || !perm) return reply.status(403).send('Forbidden');
   const safe = sanitizeFilename(decodeURIComponent(filename));
   if (!safe) return reply.status(400).send('Bad filename');
   const dir      = path.join(config.workbase, 'de', `issue_chunk.${chunkId}`);
   const filePath = path.resolve(path.join(dir, safe));
   if (!filePath.startsWith(path.resolve(dir))) return reply.status(403).send('Forbidden');
   try {
      const mime = MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
      const disp = /^(image|text|application\/pdf|video|audio)/.test(mime) ? 'inline' : 'attachment';
      reply.header('Content-Disposition', `${disp}; filename="${safe}"`);
      return serveFile(req, reply, filePath);
   } catch {
      return reply.status(404).send('Not found');
   }
});

// ── Threads ──────────────────────────────────────────────────────────────────

app.get('/ajax/v1.0/threads/threads', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/threads');
   if (!ctx) return;
   return reply.send(await threadsAjax.getList(ctx.session));
});

app.get('/ajax/v1.0/threads/threads/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/threads');
   if (!ctx) return;
   return reply.send(await threadsAjax.getSingle(req.params.id, ctx.session));
});

app.put('/ajax/v1.0/threads/threads/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/threads');
   if (!ctx) return;
   return reply.send(await threadsAjax.putThread(req.params.id, req.body, ctx.session, ctx.perm));
});

app.delete('/ajax/v1.0/threads/threads/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/threads');
   if (!ctx) return;
   return reply.send(await threadsAjax.delThread(req.params.id, ctx.session));
});

app.put('/ajax/v1.0/threads/posts/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/threads');
   if (!ctx) return;
   return reply.send(await threadsAjax.putPost(req.params.id, req.body, ctx.session));
});

app.delete('/ajax/v1.0/threads/posts/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/threads');
   if (!ctx) return;
   return reply.send(await threadsAjax.delPost(req.params.id, ctx.session));
});

app.get('/ajax/v1.0/threads/files', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/threads');
   if (!ctx) return;
   const { threadid = '', lang = 'de' } = req.query ?? {};
   return reply.send(await threadsAjax.getFiles(threadid, ctx.session, lang));
});

app.delete('/ajax/v1.0/threads/files', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/threads');
   if (!ctx) return;
   const { threadid = '', file = '', lang = 'de' } = req.query ?? {};
   return reply.send(await threadsAjax.delFile(threadid, file, ctx.session, lang));
});

// ── Comlogs ──────────────────────────────────────────────────────────────────

app.get('/ajax/v1.0/comlogs/contexts', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/comlogs');
   if (!ctx) return;
   return reply.send(await comlogsAjax.getContexts(ctx.session));
});

app.get('/ajax/v1.0/comlogs/partners', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/comlogs');
   if (!ctx) return;
   return reply.send(await comlogsAjax.getPartners(ctx.session, req.query ?? {}));
});

app.get('/ajax/v1.0/comlogs/subjects', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/comlogs');
   if (!ctx) return;
   return reply.send(await comlogsAjax.getSubjects(ctx.session, req.query ?? {}));
});

app.get('/ajax/v1.0/comlogs/comlogs', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/comlogs');
   if (!ctx) return;
   return reply.send(await comlogsAjax.getList(ctx.session, req.query ?? {}));
});

app.get('/ajax/v1.0/comlogs/comlogs/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/comlogs');
   if (!ctx) return;
   return reply.send(await comlogsAjax.getSingle(req.params.id, ctx.session));
});

app.put('/ajax/v1.0/comlogs/comlogs/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/comlogs');
   if (!ctx) return;
   return reply.send(await comlogsAjax.put(req.params.id, req.body, ctx.session, ctx.perm));
});

app.patch('/ajax/v1.0/comlogs/comlogs/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/comlogs');
   if (!ctx) return;
   return reply.send(await comlogsAjax.patch(req.params.id, req.body, ctx.session));
});

app.delete('/ajax/v1.0/comlogs/comlogs/:id', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/comlogs');
   if (!ctx) return;
   return reply.send(await comlogsAjax.del(req.params.id, req.query ?? {}, ctx.session));
});

// Datei-Anhänge pro Kontakt-Eintrag (chunk). Berechtigung hängt am Comlog,
// das den Eintrag referenziert (is_chunks hat kein eigenes Rechtemodell).
// comlogId kommt explizit von der Route (nicht über is_chunk_refs
// aufgelöst), damit Anhänge schon beim Komponieren eines neuen, noch
// ungespeicherten Eintrags hochgeladen werden können.
app.get('/ajax/v1.0/comlogs/files/:comlogId/:chunkId', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/comlogs');
   if (!ctx) return;
   return reply.send(await comlogsAjax.getFiles(req.params.comlogId, req.params.chunkId, ctx.session));
});

app.post('/ajax/v1.0/comlogs/files/:comlogId/:chunkId', async (req, reply) => {
   const session = await getSession(req);
   if (!session) return reply.send({ Result: 'ERROR', Message: 'Nicht angemeldet' });
   const { comlogId, chunkId } = req.params;
   const perm = await checkAccess(`comlogs/${comlogId}`, session);
   if (typeof perm !== 'number' || !(perm & 6))
      return reply.send({ Result: 'ERROR', Message: 'Keine Schreibberechtigung' });

   const dir = path.join(config.workbase, 'de', `comlog_chunk.${chunkId}`);
   await mkdir(dir, { recursive: true });
   const uploaded = [];
   for await (const part of req.parts()) {
      if (part.type !== 'file' || !part.filename) { await part.toBuffer().catch(() => {}); continue; }
      const safe = sanitizeFilename(part.filename);
      if (!safe) { await part.toBuffer().catch(() => {}); continue; }
      const chunks = [];
      for await (const c of part.file) chunks.push(c);
      const dest = path.join(dir, safe);
      await writeFile(dest, Buffer.concat(chunks));
      chownAsync(dest);
      uploaded.push(safe);
   }
   return reply.send({ Result: 'OK', Records: uploaded });
});

app.delete('/ajax/v1.0/comlogs/files/:comlogId/:chunkId/:filename', async (req, reply) => {
   const ctx = await ajaxGate(req, reply, 'data/comlogs');
   if (!ctx) return;
   return reply.send(await comlogsAjax.deleteFile(
      req.params.comlogId, req.params.chunkId, decodeURIComponent(req.params.filename), ctx.session));
});

app.get('/ajax/v1.0/comlogs/dl/:comlogId/:chunkId/:filename', async (req, reply) => {
   const session = await getSession(req);
   if (!session) return reply.status(401).send('Unauthorized');
   const { comlogId, chunkId, filename } = req.params;
   const perm = await checkAccess(`comlogs/${comlogId}`, session);
   if (typeof perm !== 'number' || !perm) return reply.status(403).send('Forbidden');
   const safe = sanitizeFilename(decodeURIComponent(filename));
   if (!safe) return reply.status(400).send('Bad filename');
   const dir      = path.join(config.workbase, 'de', `comlog_chunk.${chunkId}`);
   const filePath = path.resolve(path.join(dir, safe));
   if (!filePath.startsWith(path.resolve(dir))) return reply.status(403).send('Forbidden');
   try {
      const mime = MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
      const disp = /^(image|text|application\/pdf|video|audio)/.test(mime) ? 'inline' : 'attachment';
      reply.header('Content-Disposition', `${disp}; filename="${safe}"`);
      return serveFile(req, reply, filePath);
   } catch {
      return reply.status(404).send('Not found');
   }
});
