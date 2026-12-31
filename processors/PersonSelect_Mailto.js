/**
 * @desc  Renders the person-selection result as a checklist (individual
 *        persons can be deselected) with a "mailto:" link (BCC) per block
 *        that always reflects the currently checked persons.
 * @args  -session_key <key>  -blocksize <n>  -subject "<text>"
 * @example  #[PersonSelect_Mailto]#
 */
import { query }            from '../lib/db.js';
import { parseArgs }         from '../lib/parseArgs.js';
import { sessionMemoryGet }  from '../lib/session.js';
import { t }                from '../lib/texts.js';

const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

const STYLES = `<style>
.psml-container { margin-top: 1em; }
.psml-hint { color: var(--text-2, #555); font-style: italic; }
.psml-summary { margin-bottom: 0.8em; }
.psml-block { margin-bottom: 1.2em; border: 1px solid var(--border, #ccc); border-radius: 4px; padding: 10px 12px; }
.psml-block-head { display: flex; align-items: baseline; gap: 0.9em; margin-bottom: 6px; flex-wrap: wrap; }
.psml-block-label { font-weight: bold; }
.psml-block-range { font-weight: normal; color: var(--text-2, #666); font-size: 0.9em; }
.psml-toggle-btn { font-size: 0.85em; padding: 1px 8px; cursor: pointer; }
.psml-mailto-link { font-size: 0.9em; padding: 2px 10px; }
.psml-mailto-link.disabled { opacity: 0.5; pointer-events: none; }
.psml-count { font-size: 0.85em; color: var(--text-2, #666); }
.psml-list { list-style: none; margin: 0; padding: 0; columns: 2; column-gap: 1.5em; }
.psml-row { display: block; padding: 2px 0; white-space: nowrap; }
.psml-row input { margin-right: 0.4em; }
@media (max-width: 700px) { .psml-list { columns: 1; } }
</style>
`;

export default async function PersonSelect_Mailto(ctx, argsStr) {
   const opts = parseArgs(argsStr ?? '', ctx.params);
   const sid  = ctx.sid ?? '';
   const lang = ctx.lang ?? 'de';

   const sessionKey = opts.session_key ?? 'PersonSelection';
   let   blocksize  = parseInt(opts.blocksize ?? '30', 10);
   if (isNaN(blocksize) || blocksize < 1) blocksize = 30;
   const subject = opts.subject ?? '';

   const stylesKey = '__psmlStylesDone';
   const stylesHtml = ctx.fragments?.[stylesKey] ? '' : STYLES;
   if (ctx.fragments && !ctx.fragments[stylesKey]) ctx.fragments[stylesKey] = '1';

   let out = '<div class="psml-container">\n' + stylesHtml;

   let storedPids = '';
   if (sid) storedPids = await sessionMemoryGet(sid, sessionKey, '').catch(() => '');
   const pids = String(storedPids ?? '').split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s) && parseInt(s) > 0);

   if (!pids.length) {
      out += `<p class="psml-hint">${t('psml_no_selection', lang, 'Keine Personen ausgewählt. Bitte zuerst im Personen-Filter eine Auswahl treffen und »Auswählen« klicken.')}</p>\n`;
      return out + '</div>\n';
   }

   let persons = [];
   try {
      const pidIn = pids.join(',');
      const rows = await query(`
         SELECT pid, displayname, COALESCE(email1, '') AS email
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
            persons.push({ pid: row.pid, name: row.displayname || email, email });
            seen.add(key);
         }
      }
   } catch (e) {
      out += `<p class="psml-hint">${t('psml_error_load', lang, 'Fehler beim Laden der E-Mail-Adressen.')}</p>\n`;
      return out + '</div>\n';
   }

   const total    = persons.length;
   const totalSel = pids.length;
   const noEmail  = totalSel - total;

   if (total === 0) {
      out += `<p class="psml-hint">${t('psml_no_emails_from', lang, 'Von')} ${totalSel} ${t('psml_no_emails_full', lang, 'ausgewählten Person(en) hat keine eine E-Mail-Adresse eingetragen.')}</p>\n`;
      return out + '</div>\n';
   }

   out += `<p class="psml-summary"><strong>${total}</strong> E-Mail-Adresse(n) aus <strong>${totalSel}</strong> ausgewählten Person(en)`;
   if (noEmail > 0) out += ` &mdash; ${noEmail} ohne E-Mail-Adresse`;
   out += `. ${t('psml_hint_uncheck', lang, 'Einzelne Personen können unten abgewählt werden, bevor die E-Mail geöffnet wird.')}</p>\n`;

   const numBlocks = Math.ceil(total / blocksize);
   for (let b = 0; b < numBlocks; b++) {
      const slice    = persons.slice(b * blocksize, (b + 1) * blocksize);
      const blockNum = b + 1;
      const fromNum  = b * blocksize + 1;
      const toNum    = Math.min((b + 1) * blocksize, total);
      const bid      = `psml-${blockNum}`;

      out += '<div class="psml-block">\n';
      out += '  <div class="psml-block-head">\n';
      out += `    <span class="psml-block-label">${t('psml_block_label', lang, 'Block')} ${blockNum}`;
      if (numBlocks > 1) out += ` <span class="psml-block-range">(${fromNum}–${toNum} von ${total})</span>`;
      out += '</span>\n';
      out += `    <button type="button" class="btn btn-sm psml-toggle-btn" onclick="_psmlToggleAll('${bid}',true)">${t('psml_but_all', lang, 'Alle')}</button>\n`;
      out += `    <button type="button" class="btn btn-sm psml-toggle-btn" onclick="_psmlToggleAll('${bid}',false)">${t('psml_but_none', lang, 'Keine')}</button>\n`;
      out += `    <span class="psml-count"><span id="${bid}-count">${slice.length}</span> ${t('psml_count_selected', lang, 'ausgewählt')}</span>\n`;
      out += `    <a id="${bid}-mailto" class="btn btn-sm psml-mailto-link" href="#">${t('psml_but_mailto', lang, '✉ E-Mail schreiben')}</a>\n`;
      out += '  </div>\n';
      out += `  <ul class="psml-list" id="${bid}-list">\n`;
      for (const person of slice) {
         out += `    <li class="psml-row"><label><input type="checkbox" class="psml-cb" data-block="${bid}" data-email="${esc(person.email)}" checked onchange="_psmlUpdate('${bid}')"> ${esc(person.name)} &lt;${esc(person.email)}&gt;</label></li>\n`;
      }
      out += '  </ul>\n';
      out += '</div>\n';
   }

   out += `<script>
function _psmlUpdate(bid){
  var boxes = document.querySelectorAll('.psml-cb[data-block="'+bid+'"]');
  var emails = [];
  boxes.forEach(function(b){ if (b.checked) emails.push(b.dataset.email); });
  var countEl = document.getElementById(bid+'-count');
  if (countEl) countEl.textContent = emails.length;
  var link = document.getElementById(bid+'-mailto');
  if (link) {
    if (emails.length) {
      var href = 'mailto:?bcc=' + encodeURIComponent(emails.join(','));
      ${subject ? `href += '&subject=' + encodeURIComponent(${JSON.stringify(subject)});` : ''}
      link.href = href;
      link.classList.remove('disabled');
    } else {
      link.href = '#';
      link.classList.add('disabled');
    }
  }
}
document.querySelectorAll('.psml-block').forEach(function(block){
  var cb = block.querySelector('.psml-cb');
  if (cb) _psmlUpdate(cb.dataset.block);
});
function _psmlToggleAll(bid, state){
  document.querySelectorAll('.psml-cb[data-block="'+bid+'"]').forEach(function(b){ b.checked = state; });
  _psmlUpdate(bid);
}
</script>\n`;

   return out + '</div>\n';
}
