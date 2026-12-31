/**
 * @desc  AI-powered admin assistant (Claude) that can read and write project files via a tool-calling loop.
 * @args  –
 * @example  #[AdminAssistant]#
 */
import { Anthropic }         from '@anthropic-ai/sdk';
import { query, queryOne }  from '../lib/db.js';
import { esc }              from '../lib/formHelper.js';
import { config }           from '../lib/config.js';
import { sessionMemoryGet, sessionMemorySet, sessionMemoryDelete } from '../lib/session.js';
import { readFile, writeFile, readdir, realpath } from 'node:fs/promises';
import { execFile }         from 'node:child_process';
import { promisify }        from 'node:util';
import path                 from 'node:path';
import { ensureLocalForPath } from '../lib/localDoc.js';

const execFileP  = promisify(execFile);
const MODEL      = 'claude-sonnet-4-6';
const MAX_TOKENS = 4096;
const MAX_ITER   = 20;

const INSTANCE_DIR = config.instanceDir;                                   // /home/portal/<instanz>
const BASE_DIR     = path.join(path.dirname(INSTANCE_DIR), 'infoserver-base');
const ALLOWED_DIRS = [INSTANCE_DIR, BASE_DIR];

// Never readable or writable for the assistant (contents go to the API):
// server.ini and other secrets, tmp/superpass, tmp/noauth, logs, git data.
const DENIED_DIRS  = ['siteadmin/config', 'tmp', 'log'].map(d => path.join(INSTANCE_DIR, d));
const DENIED_SEGS  = new Set(['.git', '.claude', '.ssh', 'node_modules']);
const DENIED_NAME  = /^\.env|^\.pgpass$|\.(ini|pem|key|crt|p12)$/i;

async function getApiKey() {
   const row = await queryOne(`SELECT value FROM is_config WHERE symbol = 'anthropic_api_key'`);
   return row?.value ?? '';
}

const inside = (p, d) => p === d || p.startsWith(d + path.sep);

// Path with all symlinks resolved; for a path that does not exist yet, that of
// its nearest existing parent plus the rest.
async function resolveReal(p) {
   const rest = [];
   for (let cur = p; ; ) {
      try { return path.join(await realpath(cur), ...rest); }
      catch (e) { if (e.code !== 'ENOENT') throw e; }
      const parent = path.dirname(cur);
      if (parent === cur) return p;
      rest.unshift(path.basename(cur));
      cur = parent;
   }
}

let realDirs = null;   // ALLOWED_DIRS / DENIED_DIRS with symlinks resolved
async function getRealDirs() {
   realDirs ??= {
      allowed: await Promise.all(ALLOWED_DIRS.map(resolveReal)),
      denied:  await Promise.all(DENIED_DIRS.map(resolveReal)),
   };
   return realDirs;
}

function checkPath(p, allowed, denied) {
   return allowed.some(d => inside(p, d))
       && !denied.some(d => inside(p, d))
       && !p.split(path.sep).some(s => DENIED_SEGS.has(s))
       && !DENIED_NAME.test(path.basename(p));
}

// Resolve and validate a path; throws if outside the allowed dirs or denied.
// Checked as given and with symlinks resolved, so a link cannot lead out
// (e.g. to another instance's server.ini). Returns the path as given, so
// writes into a doc shared from infoserver-base still get a local copy.
async function safePath(p) {
   const given = path.isAbsolute(String(p ?? '')) ? path.normalize(p) : path.resolve(INSTANCE_DIR, String(p ?? ''));
   const real  = await resolveReal(given);
   const dirs  = await getRealDirs();
   if (!checkPath(given, ALLOWED_DIRS, DENIED_DIRS) || !checkPath(real, dirs.allowed, dirs.denied)) {
      throw new Error(`Zugriff verweigert: ${p}`);
   }
   return given;
}

// ── Tool definitions ──────────────────────────────────────────────────────────

const READ_TOOLS = [
   {
      name: 'read_file',
      description: 'Liest den Inhalt einer Datei (max. 20 KB)',
      input_schema: { type: 'object', required: ['path'],
         properties: { path: { type: 'string', description: 'Pfad (absolut oder relativ zum Instanz-Verzeichnis); siteadmin/config, tmp, log und .git sind gesperrt' } } }
   },
   {
      name: 'list_dir',
      description: 'Listet den Inhalt eines Verzeichnisses',
      input_schema: { type: 'object', required: ['path'],
         properties: { path: { type: 'string', description: 'Verzeichnispfad' } } }
   },
   {
      name: 'git_status',
      description: 'Zeigt git status beider Projektebenen (Instanz und infoserver-base)',
      input_schema: { type: 'object', properties: {}, required: [] }
   },
];

const WRITE_TOOLS = [
   ...READ_TOOLS,
   {
      name: 'write_file',
      description: 'Schreibt oder überschreibt eine Datei vollständig',
      input_schema: { type: 'object', required: ['path', 'content'],
         properties: {
            path:    { type: 'string', description: 'Pfad der Datei' },
            content: { type: 'string', description: 'Vollständiger neuer Inhalt' }
         }
      }
   },
];

// ── Tool executor ─────────────────────────────────────────────────────────────

async function executeTool(name, input, phase) {
   try {
      switch (name) {

         case 'read_file': {
            const fp = await safePath(input.path);
            const content = await readFile(fp, 'utf8');
            return content.length > 20000 ? content.slice(0, 20000) + '\n…(gekürzt)' : content;
         }

         case 'list_dir': {
            const dp = await safePath(input.path ?? INSTANCE_DIR);
            const entries = await readdir(dp, { withFileTypes: true });
            return entries.map(e => e.isDirectory() ? `${e.name}/` : e.name).join('\n') || '(leer)';
         }

         case 'write_file': {
            if (phase !== 'execute') return 'FEHLER: Schreibzugriff nur im Ausführungsmodus.';
            const fp = await safePath(input.path);
            await ensureLocalForPath(fp);
            await writeFile(fp, input.content, 'utf8');
            try { await execFileP('chown', ['portal:www-data', fp]); } catch {}
            return `OK – ${fp} geschrieben.`;
         }

         case 'git_status': {
            const results = [];
            for (const dir of ALLOWED_DIRS) {
               try {
                  const { stdout } = await execFileP('git', ['status', '--short'], { cwd: dir });
                  results.push(`[${path.basename(dir)}]\n${stdout || '(clean)'}`);
               } catch {}
            }
            return results.join('\n\n') || '(kein git)';
         }

         default:
            return `Unbekanntes Tool: ${name}`;
      }
   } catch (e) {
      return `FEHLER: ${e.message}`;
   }
}

// ── Agentic loop ──────────────────────────────────────────────────────────────

async function runAgent(apiKey, systemPrompt, tools, userMessage, phase) {
   const client   = new Anthropic({ apiKey });
   const messages = [{ role: 'user', content: userMessage }];
   const steps    = [];   // collected for display

   for (let i = 0; i < MAX_ITER; i++) {
      const response = await client.messages.create({
         model: MODEL, max_tokens: MAX_TOKENS, system: systemPrompt, tools, messages,
      });

      messages.push({ role: 'assistant', content: response.content });

      const textBlocks = response.content.filter(b => b.type === 'text');
      const toolUses   = response.content.filter(b => b.type === 'tool_use');

      if (textBlocks.length) {
         steps.push({ type: 'text', text: textBlocks.map(b => b.text).join('') });
      }

      if (response.stop_reason === 'end_turn' || !toolUses.length) break;

      const toolResults = [];
      for (const tu of toolUses) {
         steps.push({ type: 'tool', name: tu.name, input: tu.input });
         const result = await executeTool(tu.name, tu.input, phase);
         steps.push({ type: 'tool_result', name: tu.name, result });
         toolResults.push({ type: 'tool_result', tool_use_id: tu.id, content: result });
      }
      messages.push({ role: 'user', content: toolResults });
   }

   const finalText = steps.filter(s => s.type === 'text').map(s => s.text).join('\n\n');
   return { finalText, steps };
}

// ── Git diff for display ──────────────────────────────────────────────────────

async function getGitDiff() {
   const parts = [];
   for (const dir of ALLOWED_DIRS) {
      try {
         const { stdout } = await execFileP('git', ['diff', 'HEAD'], { cwd: dir });
         if (stdout.trim()) parts.push(`=== ${path.basename(dir)} ===\n${stdout}`);
      } catch {}
   }
   return parts.join('\n');
}

// ── Render helpers ────────────────────────────────────────────────────────────

function renderSteps(steps) {
   let out = '';
   for (const s of steps) {
      if (s.type === 'text') {
         const html = esc(s.text).replace(/\n/g, '<br>');
         out += `<div style="margin:0.4em 0;">${html}</div>`;
      } else if (s.type === 'tool') {
         const arg = s.name === 'write_file'
            ? esc(s.input.path)
            : esc(JSON.stringify(s.input).slice(0, 120));
         out += `<div style="font-family:monospace;font-size:0.85em;color:#555;margin:0.2em 0;">▶ ${esc(s.name)}(${arg})</div>`;
      }
   }
   return out;
}

// ── Main processor ────────────────────────────────────────────────────────────

export default async function AdminAssistant(ctx, argsStr) {
   const sid    = ctx.sid;
   const urlP   = ctx.params ?? {};
   const action = urlP.action ?? '';

   // Permission check: requires may_use_admin_ai privilege
   if (!ctx.session?.privileges?.includes('may_use_admin_ai')) {
      return `<div class="error">Zugriff verweigert. Diese Funktion erfordert das Privileg <code>may_use_admin_ai</code>.</div>`;
   }

   const apiKey = await getApiKey();
   if (!apiKey) {
      return `<div class="error">Kein API-Key konfiguriert. Bitte <code>anthropic_api_key</code> in <em>is_config</em> eintragen.</div>`;
   }

   const pageUrl = (ctx.url ?? '').split('?')[0];

   // ── Cancel ────────────────────────────────────────────────────────────────
   if (action === 'cancel') {
      if (sid) {
         await sessionMemoryDelete(sid, 'admin_task');
         await sessionMemoryDelete(sid, 'admin_analysis');
      }
      ctx.redirect = pageUrl;
      return '';
   }

   // ── Analyze ───────────────────────────────────────────────────────────────
   if (action === 'analyze') {
      const task = (typeof urlP.task === 'string' ? urlP.task : '').trim().slice(0, 4000);
      if (!task) return renderInputForm('', pageUrl, 'Bitte eine Aufgabe eingeben.');

      const systemPrompt = `Du bist ein Entwicklungsassistent für das Infoserver-Projekt.

ANALYSEMODUS: Du darfst Dateien lesen und Verzeichnisse auflisten, aber KEINE Dateien schreiben oder ändern.

Analysiere die Aufgabe und erstelle einen konkreten Plan:
- Welche Dateien müssen geändert werden?
- Was genau ändert sich (kurze Beschreibung der Änderungen)?
- Gibt es Abhängigkeiten oder Risiken?

Antworte auf Deutsch. Sei präzise.`;

      let result;
      try {
         result = await runAgent(apiKey, systemPrompt, READ_TOOLS, task, 'analyze');
      } catch (e) {
         return renderInputForm(task, pageUrl, `Fehler: ${e.message}`);
      }

      if (sid) {
         await sessionMemorySet(sid, 'admin_task',     task);
         await sessionMemorySet(sid, 'admin_analysis', result.finalText);
      }

      let out = `<h4>Aufgabe</h4><blockquote>${esc(task)}</blockquote>`;
      out += `<h4>Analyse</h4><div class="info">${renderSteps(result.steps)}</div>`;
      out += `<p>Soll Claude diese Änderungen jetzt durchführen?</p>`;
      out += `<form method="post" action="${esc(pageUrl)}" style="display:inline;">
  <input type="hidden" name="action" value="execute">
  <button type="submit" class="action_button">Änderungen durchführen</button>
</form>
&nbsp;
<form method="post" action="${esc(pageUrl)}" style="display:inline;">
  <input type="hidden" name="action" value="cancel">
  <button type="submit" class="btn">Abbrechen</button>
</form>`;
      return out;
   }

   // ── Execute ───────────────────────────────────────────────────────────────
   if (action === 'execute') {
      const task     = String(await sessionMemoryGet(sid, 'admin_task',     '') ?? '');
      const analysis = String(await sessionMemoryGet(sid, 'admin_analysis', '') ?? '');

      if (!task) {
         return renderInputForm('', pageUrl, 'Keine Aufgabe in der Sitzung gefunden. Bitte neu eingeben.');
      }

      if (sid) {
         await sessionMemoryDelete(sid, 'admin_task');
         await sessionMemoryDelete(sid, 'admin_analysis');
      }

      const systemPrompt = `Du bist ein Entwicklungsassistent für das Infoserver-Projekt.

AUSFÜHRUNGSMODUS: Führe die Aufgabe jetzt durch. Du hast Schreibzugriff auf die Dateien.

Wichtig:
- Lies Dateien bevor du sie änderst
- Schreibe immer den vollständigen Dateiinhalt (kein Diff-Format)
- Prüfe mit git_status was sich geändert hat
- Fasse am Ende kurz zusammen was du geändert hast

Antworte auf Deutsch.`;

      const userMessage = analysis
         ? `Aufgabe: ${task}\n\nAnalyse (zur Information):\n${analysis}`
         : `Aufgabe: ${task}`;

      let result;
      try {
         result = await runAgent(apiKey, systemPrompt, WRITE_TOOLS, userMessage, 'execute');
      } catch (e) {
         return `<div class="error">Fehler bei der Ausführung: ${esc(e.message)}</div>`;
      }

      let out = `<h4>Aufgabe</h4><blockquote>${esc(task)}</blockquote>`;
      out += `<h4>Ausführung</h4><div>${renderSteps(result.steps)}</div>`;

      // Git diff
      const diff = await getGitDiff();
      if (diff) {
         out += `<h4>Geänderte Dateien (git diff HEAD)</h4>`;
         out += `<pre style="font-size:0.8em;overflow-x:auto;background:#f8f8f8;padding:0.75em;border:1px solid #ddd;">${esc(diff)}</pre>`;
      } else {
         out += `<p class="info">Keine uncommitteten Dateiänderungen.</p>`;
      }

      out += `<p><a href="${esc(pageUrl)}" class="btn">Neue Aufgabe</a></p>`;
      return out;
   }

   // ── Default: input form ───────────────────────────────────────────────────
   return renderInputForm('', pageUrl, '');
}

function renderInputForm(task = '', pageUrl, errorMsg = '') {
   let out = '';
   if (errorMsg) out += `<div class="error" style="margin-bottom:0.75em;">${esc(errorMsg)}</div>`;
   out += `<form method="post" action="${esc(pageUrl)}">
  <input type="hidden" name="action" value="analyze">
  <p>Beschreibe die gewünschte Änderung:</p>
  <textarea name="task" rows="6" style="width:100%;font-family:monospace;">${esc(task)}</textarea>
  <p><button type="submit" class="action_button">Analysieren →</button></p>
</form>`;
   return out;
}
