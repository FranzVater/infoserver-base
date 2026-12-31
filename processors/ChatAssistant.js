/**
 * @desc  Embeds an AI chat widget (Claude) with conversation history stored in the session.
 * @args  –
 * @example  #[ChatAssistant]#
 */
import { Anthropic }         from '@anthropic-ai/sdk';
import { query, queryOne }  from '../lib/db.js';
import { esc }              from '../lib/formHelper.js';
import { sessionMemoryGet, sessionMemorySet } from '../lib/session.js';

const MODEL      = 'claude-sonnet-4-6';
const MAX_TOKENS = 1024;
const MAX_HIST   = 20;   // max messages kept (10 exchanges)

async function getApiKey() {
   const row = await queryOne(`SELECT value FROM is_config WHERE symbol = 'anthropic_api_key'`);
   return row?.value ?? '';
}

async function getAccessiblePages(groups) {
   if (!groups?.length) return [];
   const nums = [...new Set(groups.map(g => parseInt(g, 10)).filter(n => n > 0))];
   if (!nums.length) return [];
   const rows = await query(
      `SELECT path, title FROM is_docs WHERE audience = ANY($1::bigint[]) AND title IS NOT NULL ORDER BY path`,
      [nums]
   );
   return rows ?? [];
}

function pathToUrl(docPath) {
   const parts = docPath.split('/');
   if (parts.length < 3) return null;
   return `/coop/works/${parts[1]}/wikipage/${parts[2]}/_wiki.html`;
}

function buildSystemPrompt(pages) {
   const lines = pages
      .filter(p => p.title)
      .map(p => {
         const url = pathToUrl(p.path);
         return url ? `- ${p.title}: ${url}` : null;
      })
      .filter(Boolean)
      .join('\n');

   return `Du bist ein hilfreicher Assistent für dieses Portal.\
 Du beantwortest Fragen der Benutzer zu Inhalten und Funktionen.

VERLINKUNGSREGELN (strikt einhalten):
Verlinke ausschließlich auf Seiten aus der folgenden Liste.\
 Verlinke oder erwähne KEINE anderen Seiten.\
 Formatiere Links als Markdown: [Seitenname](URL)

Zugängliche Seiten für diesen Benutzer:
${lines || '(keine Seiten verfügbar)'}

Antworte auf Deutsch. Sei präzise und hilfreich.`;
}

// Render assistant response: escape HTML, validate links, convert newlines.
function renderResponse(raw, accessibleUrls) {
   let h = raw
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
   // Markdown links [text](url) → <a> only if URL is in the allowed set
   h = h.replace(/\[([^\]\n]{1,200})\]\((\/[^)\s]{1,500})\)/g, (_, text, url) => {
      const base = url.split('?')[0].split('#')[0];
      return accessibleUrls.has(base) ? `<a href="${url}">${text}</a>` : text;
   });
   // Paragraphs
   h = h.replace(/\n\n+/g, '</p><p>').replace(/\n/g, '<br>');
   return `<p>${h}</p>`;
}

function loadHistory(raw) {
   if (!raw) return [];
   try {
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Array.isArray(parsed) ? parsed : [];
   } catch { return []; }
}

export default async function ChatAssistant(ctx, argsStr) {
   const lang = ctx.lang ?? 'de';
   const sid  = ctx.sid;
   const urlP = ctx.params ?? {};
   const pageUrl = (ctx.url ?? '').split('?')[0];

   // Permission check: requires may_use_user_ai privilege
   if (!ctx.session?.privileges?.includes('may_use_user_ai')) {
      return `<div class="info">Der KI-Assistent steht Ihnen nicht zur Verfügung.</div>`;
   }

   const apiKey = await getApiKey();
   if (!apiKey) {
      return `<div class="error">KI-Assistent nicht konfiguriert.\
 Bitte <code>anthropic_api_key</code> in der Tabelle <em>is_config</em> eintragen.</div>`;
   }

   const groups        = ctx.session?.groups ?? ['1'];
   const pages         = await getAccessiblePages(groups);
   const accessibleUrls = new Set(pages.filter(p => p.title).map(p => pathToUrl(p.path)).filter(Boolean));

   // Load history
   let history = loadHistory(await sessionMemoryGet(sid, 'chat_history', null));

   // Clear conversation
   if (urlP.chat_clear === '1') {
      if (sid) await sessionMemorySet(sid, 'chat_history', JSON.stringify([]));
      ctx.redirect = pageUrl;
      return '';
   }

   let errorMsg = '';

   // Process incoming message
   const userMsg = typeof urlP.chat_message === 'string' ? urlP.chat_message.trim().slice(0, 2000) : '';
   if (userMsg) {
      history = [...history, { role: 'user', content: userMsg }];
      if (history.length > MAX_HIST) history = history.slice(-MAX_HIST);

      try {
         const client = new Anthropic({ apiKey });
         const result = await client.messages.create({
            model:      MODEL,
            max_tokens: MAX_TOKENS,
            system:     buildSystemPrompt(pages),
            messages:   history,
         });
         const reply = result.content[0]?.text ?? '';
         history = [...history, { role: 'assistant', content: reply }];
         if (sid) await sessionMemorySet(sid, 'chat_history', JSON.stringify(history));
      } catch (e) {
         history.pop(); // remove unanswered user message
         errorMsg = e.message;
      }
   }

   // ── Render ────────────────────────────────────────────────────────────────
   let out = `<div class="chat-assistant">`;

   if (history.length > 0) {
      out += `<div class="chat-history" style="margin-bottom:1em;">`;
      for (const msg of history) {
         const isUser = msg.role === 'user';
         const bg     = isUser ? '#e8f0fe' : '#f5f5f5';
         out += `<div style="margin:0.5em 0;padding:0.6em 0.8em;border-radius:4px;background:${bg};">`;
         out += `<strong>${isUser ? 'Sie' : 'Assistent'}:</strong> `;
         out += isUser ? esc(msg.content) : renderResponse(msg.content, accessibleUrls);
         out += `</div>`;
      }
      out += `</div>`;
   }

   if (errorMsg) {
      out += `<div class="error" style="margin-bottom:0.5em;">Fehler: ${esc(errorMsg)}</div>`;
   }

   out += `<form method="post" action="${esc(pageUrl)}">
  <div style="display:flex;gap:0.5em;align-items:flex-end;">
    <textarea name="chat_message" rows="3" style="flex:1;resize:vertical;"
      placeholder="Ihre Frage..."></textarea>
    <button type="submit" class="action_button">Senden</button>
  </div>
</form>`;

   if (history.length > 0) {
      out += `<form method="post" action="${esc(pageUrl)}" style="margin-top:0.5em;">
  <input type="hidden" name="chat_clear" value="1">
  <button type="submit" class="btn">Gespräch löschen</button>
</form>`;
   }

   out += `</div>`;
   return out;
}
