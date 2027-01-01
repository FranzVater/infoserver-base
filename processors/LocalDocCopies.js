/**
 * @desc  Lists docs of this instance that were shared from infoserver-base and became a local copy on first write (lib/localDoc.js): what differs from the base, base changes since the copy, and reset to the shared base version.
 * @args  –
 * @example  #[LocalDocCopies]#
 */
import { esc } from '../lib/formHelper.js';
import { listLocalCopies, readOrigin, compareWithBase, baseChangesSince, diffFile, resetToBase }
   from '../lib/localDoc.js';
import { t, tf }               from '../lib/texts.js';

// Status einer Datei: is_texts ldc_status_<changed|local|base>
const fmtDate = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }); };
const validDoc = d => typeof d === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(d);

function baseInfo(changes, lang) {
   if (changes === null) return `<span title="${esc(t('ldc_origin_unknown', lang))}">${t('ldc_unknown', lang)}</span>`;
   return changes.length ? `<strong>${tf(changes.length > 1 ? 'ldc_changes' : 'ldc_change_one', lang, { n: changes.length })}</strong>` : t('ui_no', lang).toLowerCase();
}

async function overview(lang, page) {
   const copies = await listLocalCopies(lang);
   let out = `<p>${t('ldc_intro', lang)}</p>\n`;
   if (!copies.length) return out + `<p><em>${t('ldc_none', lang)}</em></p>\n`;
   out += `<table class="table_fine">\n<tr><th>${t('docadmin_page', lang)}</th><th>${t('ldc_copied', lang)}</th><th>${t('ldc_local_diff', lang)}</th>`
        + `<th>${t('ldc_base_changed', lang)}</th><th></th></tr>\n`;
   for (const { docdir, origin } of copies) {
      const diff    = await compareWithBase(lang, docdir, origin);
      const changes = await baseChangesSince(origin);
      out += `<tr><td><a href="../${esc(docdir)}/_wiki.html">${esc(docdir)}</a></td>`
           + `<td>${esc(fmtDate(origin.copied))}</td>`
           + `<td>${diff.length ? tf(diff.length > 1 ? 'ldc_files' : 'ldc_file_one', lang, { n: diff.length }) : t('ldc_none_lc', lang)}</td>`
           + `<td>${baseInfo(changes, lang)}</td>`
           + `<td><a href="${esc(page)}?doc=${encodeURIComponent(docdir)}">${t('ldc_details', lang)}</a></td></tr>\n`;
   }
   return out + '</table>\n';
}

async function details(ctx, lang, page, docdir, origin) {
   const p       = ctx.params ?? {};
   const diff    = await compareWithBase(lang, docdir, origin);
   const changes = await baseChangesSince(origin);
   const self    = `${page}?doc=${encodeURIComponent(docdir)}`;
   let out = `<p><a href="${esc(page)}">← ${t('ldc_all', lang)}</a></p>\n`
      + `<h3>${esc(docdir)}</h3>\n<table class="table_fine">\n`
      + `<tr><th>${t('docadmin_page', lang)}</th><td><a href="../${esc(docdir)}/_wiki.html">${esc(docdir)}</a></td></tr>\n`
      + `<tr><th>${t('ldc_copied', lang)}</th><td>${esc(fmtDate(origin.copied))}</td></tr>\n`
      + `<tr><th>${t('ldc_base_folder', lang)}</th><td><span class="filename">${esc(origin.source)}</span></td></tr>\n`
      + `<tr><th>${t('ldc_base_commit', lang)}</th><td>${esc(origin.commit?.slice(0, 10) ?? t('ldc_unknown', lang))}</td></tr>\n`
      + '</table>\n';

   out += `<h4>${t('ldc_base_changes_title', lang)}</h4>\n`;
   if (changes === null) out += `<p><em>${t('ldc_undeterminable', lang)}</em></p>\n`;
   else if (!changes.length) out += `<p>${t('ldc_none_dot', lang)}</p>\n`;
   else out += '<ul>\n' + changes.map(c => `<li>${esc(c.date)} <span class="code">${esc(c.hash)}</span> ${esc(c.subject)}</li>`).join('\n') + '\n</ul>\n';

   out += `<h4>${t('ldc_diff_title', lang)}</h4>\n`;
   if (!diff.length) out += `<p>${t('ldc_no_diff', lang)}</p>\n`;
   else {
      out += `<table class="table_fine">\n<tr><th>${t('bookitems_col_file', lang)}</th><th>${t('todo_col_status', lang)}</th><th></th></tr>\n`;
      for (const d of diff) {
         const link = d.status === 'changed'
            ? `<a href="${esc(self)}&amp;file=${encodeURIComponent(d.file)}#diff">${t('ldc_diff', lang)}</a>` : '';
         out += `<tr><td><span class="filename">${esc(d.file)}</span></td><td>${t(`ldc_status_${d.status}`, lang)}</td><td>${link}</td></tr>\n`;
      }
      out += '</table>\n';
   }

   const file = typeof p.file === 'string' ? p.file : '';
   if (file && diff.some(d => d.file === file && d.status === 'changed')) {
      out += `<h4 id="diff">${esc(file)}</h4>\n<div class="code"><pre>${esc(await diffFile(lang, docdir, origin, file))}</pre></div>\n`;
   }

   if (ctx.permissions & 6) {
      out += `<h4>${t('ldc_reset_title', lang)}</h4>\n`
         + `<div class="warning">${tf('ldc_reset_warning', lang, { backup: `<span class="filename">${esc(docdir)}._deleted_…</span>` })}</div>\n`
         + `<form method="post" action="${esc(self)}">\n`
         + '  <input type="hidden" name="ldc_action" value="reset">\n'
         + `  <input type="hidden" name="doc" value="${esc(docdir)}">\n`
         + `  <label><input type="checkbox" name="confirm" value="1"> ${t('ldc_discard', lang)}</label>\n`
         + `  <button type="submit" class="action_button">${t('but_reset', lang)}</button>\n`
         + '</form>\n';
   }
   return out;
}

export default async function LocalDocCopies(ctx) {
   const lang = ctx.lang ?? 'de';
   const page = (ctx.url ?? '').split('?')[0];
   const p    = ctx.params ?? {};
   const body = ctx.body ?? {};

   // POST: zurücksetzen (nur mit Bestätigung und Contribute-Recht auf die Verwaltungsseite)
   if (body.ldc_action === 'reset' && (ctx.permissions & 6)) {
      const docdir = String(body.doc ?? '');
      if (!validDoc(docdir) || !(await readOrigin(lang, docdir))) return `<div class="error">${t('ldc_not_local', lang)}</div>`;
      if (body.confirm !== '1')
         return `<div class="error">${tf('ldc_please_tick', lang, { label: t('ldc_discard', lang) })}</div>\n`
              + await details(ctx, lang, page, docdir, await readOrigin(lang, docdir));
      try {
         const backup = await resetToBase(lang, docdir);
         ctx.redirect = `${page}?reset=${encodeURIComponent(docdir)}&backup=${encodeURIComponent(backup)}`;
         return '';
      } catch (e) {
         return `<div class="error">${t('ldc_reset_failed', lang)}: ${esc(e.message)}</div>`;
      }
   }

   let out = '';
   if (validDoc(p.reset) && typeof p.backup === 'string')
      out += `<div class="success">${tf('ldc_reset_done', lang, { doc: `<strong>${esc(p.reset)}</strong>`, backup: `<span class="filename">${esc(p.backup)}</span>` })}</div>\n`;

   if (validDoc(p.doc)) {
      const origin = await readOrigin(lang, p.doc);
      if (origin) return out + await details(ctx, lang, page, p.doc, origin);
      out += `<div class="warning">${esc(tf('ldc_not_local_doc', lang, { doc: p.doc }))}</div>\n`;
   }
   return out + await overview(lang, page);
}
