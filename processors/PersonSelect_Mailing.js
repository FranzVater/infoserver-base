/**
 * @desc  Renders person-selection result blocks for mailing composition, grouped by name initial.
 * @args  –
 * @example  #[PersonSelect_Mailing]#
 */
import { query }            from '../lib/db.js';
import { parseArgs }         from '../lib/parseArgs.js';
import { sessionMemoryGet }  from '../lib/session.js';
import { t }                from '../lib/texts.js';

const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

const STYLES = `<style>
.psm-container { margin-top: 1em; }
.psm-hint { color: var(--text-2, #555); font-style: italic; }
.psm-summary { margin-bottom: 0.8em; }
.psm-block { margin-bottom: 1em; }
.psm-block-head { display: flex; align-items: baseline; gap: 0.7em; margin-bottom: 3px; }
.psm-block-label { font-weight: bold; }
.psm-block-range { font-weight: normal; color: var(--text-2, #666); font-size: 0.9em; }
.psm-copy-btn { font-size: 0.85em; padding: 1px 8px; cursor: pointer; }
.psm-block-text { width: 100%; box-sizing: border-box; font-family: var(--code-font-family, monospace); font-size: 0.85em; resize: vertical; cursor: text; }
</style>
`;

export default async function PersonSelect_Mailing(ctx, argsStr) {
   const opts = parseArgs(argsStr ?? '', ctx.params);
   const sid  = ctx.sid ?? '';
   const lang = ctx.lang ?? 'de';

   const sessionKey = opts.session_key ?? 'PersonSelection';
   let   blocksize  = parseInt(opts.blocksize ?? '30', 10);
   const sep        = opts.separator ?? '; ';
   if (isNaN(blocksize) || blocksize < 1) blocksize = 30;

   // CSS nur einmal pro Seite
   const stylesKey = '__psmStylesDone';
   const stylesHtml = ctx.fragments?.[stylesKey] ? '' : STYLES;
   if (ctx.fragments && !ctx.fragments[stylesKey]) ctx.fragments[stylesKey] = '1';

   let out = '<div class="psm-container">\n' + stylesHtml;

   // PIDs aus Sitzung lesen
   let storedPids = '';
   if (sid) {
      storedPids = await sessionMemoryGet(sid, sessionKey, '').catch(() => '');
   }
   const pids = String(storedPids ?? '').split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s) && parseInt(s) > 0);

   if (!pids.length) {
      out += `<p class="psm-hint">${t('psm_no_selection', lang, 'Keine Personen ausgewählt. Bitte zuerst im Personen-Filter eine Auswahl treffen und »Auswählen« klicken.')}</p>\n`;
      return out + '</div>\n';
   }

   // E-Mail-Adressen abfragen
   let emails = [];
   try {
      const pidIn = pids.join(',');
      const rows = await query(`
         SELECT COALESCE(email1, '') AS email
         FROM   is_persons
         WHERE  pid IN (${pidIn})
           AND  email1 IS NOT NULL
           AND  email1 <> ''
         ORDER  BY name, firstname
      `);
      const seen = new Set();
      for (const row of (rows ?? [])) {
         const email = String(row.email ?? '').trim();
         const key   = email.toLowerCase();
         if (email && !seen.has(key)) {
            emails.push(email);
            seen.add(key);
         }
      }
   } catch (e) {
      out += `<p class="psm-hint">${t('psm_error_load', lang, 'Fehler beim Laden der E-Mail-Adressen.')}</p>\n`;
      return out + '</div>\n';
   }

   const total    = emails.length;
   const totalSel = pids.length;
   const noEmail  = totalSel - total;

   if (total === 0) {
      out += `<p class="psm-hint">${t('psm_no_emails_from', lang, 'Von')} ${totalSel} ${t('psm_no_emails_full', lang, 'ausgewählten Person(en) hat keine eine E-Mail-Adresse eingetragen.')}</p>\n`;
      return out + '</div>\n';
   }

   out += `<p class="psm-summary"><strong>${total}</strong> E-Mail-Adresse(n) aus <strong>${totalSel}</strong> ausgewählten Person(en)`;
   if (noEmail > 0) out += ` &mdash; ${noEmail} ohne E-Mail-Adresse`;
   out += '.</p>\n';

   const numBlocks = Math.ceil(total / blocksize);
   for (let b = 0; b < numBlocks; b++) {
      const slice    = emails.slice(b * blocksize, (b + 1) * blocksize);
      const blockNum = b + 1;
      const fromNum  = b * blocksize + 1;
      const toNum    = Math.min((b + 1) * blocksize, total);
      const blockTxt = slice.join(sep);
      const bid      = `psm-block-${blockNum}`;

      out += '<div class="psm-block">\n';
      out += '  <div class="psm-block-head">\n';
      out += `    <span class="psm-block-label">${t('psm_block_label', lang, 'Block')} ${blockNum}`;
      if (numBlocks > 1) out += ` <span class="psm-block-range">(${fromNum}–${toNum} von ${total})</span>`;
      out += '</span>\n';
      out += `    <button type="button" class="btn btn-sm psm-copy-btn" onclick="_psmCopy('${bid}',this)">${t('psm_but_copy', lang, 'Kopieren')}</button>\n`;
      out += '  </div>\n';
      out += `  <textarea id="${bid}" class="psm-block-text" readonly rows="3" onclick="this.select()">${esc(blockTxt)}</textarea>\n`;
      out += '</div>\n';
   }

   const copiedText = t('psm_but_copied', lang, '✓ Kopiert');
   out += `<script>
function _psmCopy(id,btn){
  var ta=document.getElementById(id);
  if(!ta)return;
  if(navigator.clipboard){
    navigator.clipboard.writeText(ta.value).then(function(){
      var orig=btn.textContent;
      btn.textContent=${JSON.stringify(copiedText)};
      setTimeout(function(){btn.textContent=orig;},1800);
    });
  } else {
    ta.select();
    document.execCommand('copy');
  }
}
</script>\n`;

   return out + '</div>\n';
}
