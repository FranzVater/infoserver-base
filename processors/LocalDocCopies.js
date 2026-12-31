/**
 * @desc  Lists docs of this instance that were shared from infoserver-base and became a local copy on first write (lib/localDoc.js): what differs from the base, base changes since the copy, and reset to the shared base version.
 * @args  –
 * @example  #[LocalDocCopies]#
 */
import { esc } from '../lib/formHelper.js';
import { listLocalCopies, readOrigin, compareWithBase, baseChangesSince, diffFile, resetToBase }
   from '../lib/localDoc.js';

const STATUS = { changed: 'geändert', local: 'nur lokal', base: 'nur in der Basis' };
const fmtDate = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }); };
const validDoc = d => typeof d === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(d);

function baseInfo(changes) {
   if (changes === null) return '<span title="Herkunfts-Commit unbekannt">unbekannt</span>';
   return changes.length ? `<strong>${changes.length} Änderung${changes.length > 1 ? 'en' : ''}</strong>` : 'nein';
}

async function overview(lang, page) {
   const copies = await listLocalCopies(lang);
   let out = '<p>Seiten, die aus der gemeinsamen Basis (infoserver-base) stammen und beim ersten Speichern '
      + 'in dieser Instanz lokal kopiert wurden. Änderungen an der Basis wirken auf sie nicht mehr, '
      + 'bis sie auf die Basis zurückgesetzt werden.</p>\n';
   if (!copies.length) return out + '<p><em>Keine lokalen Kopien vorhanden.</em></p>\n';
   out += '<table class="table_fine">\n<tr><th>Seite</th><th>Kopiert am</th><th>Lokal abweichend</th>'
        + '<th>Basis seitdem geändert</th><th></th></tr>\n';
   for (const { docdir, origin } of copies) {
      const diff    = await compareWithBase(lang, docdir, origin);
      const changes = await baseChangesSince(origin);
      out += `<tr><td><a href="../${esc(docdir)}/_wiki.html">${esc(docdir)}</a></td>`
           + `<td>${esc(fmtDate(origin.copied))}</td>`
           + `<td>${diff.length ? `${diff.length} Datei${diff.length > 1 ? 'en' : ''}` : 'keine'}</td>`
           + `<td>${baseInfo(changes)}</td>`
           + `<td><a href="${esc(page)}?doc=${encodeURIComponent(docdir)}">Details</a></td></tr>\n`;
   }
   return out + '</table>\n';
}

async function details(ctx, lang, page, docdir, origin) {
   const p       = ctx.params ?? {};
   const diff    = await compareWithBase(lang, docdir, origin);
   const changes = await baseChangesSince(origin);
   const self    = `${page}?doc=${encodeURIComponent(docdir)}`;
   let out = `<p><a href="${esc(page)}">← alle lokalen Kopien</a></p>\n`
      + `<h3>${esc(docdir)}</h3>\n<table class="table_fine">\n`
      + `<tr><th>Seite</th><td><a href="../${esc(docdir)}/_wiki.html">${esc(docdir)}</a></td></tr>\n`
      + `<tr><th>Kopiert am</th><td>${esc(fmtDate(origin.copied))}</td></tr>\n`
      + `<tr><th>Basis-Ordner</th><td><span class="filename">${esc(origin.source)}</span></td></tr>\n`
      + `<tr><th>Stand der Basis bei der Kopie</th><td>${esc(origin.commit?.slice(0, 10) ?? 'unbekannt')}</td></tr>\n`
      + '</table>\n';

   out += '<h4>Änderungen an der Basis seit der Kopie</h4>\n';
   if (changes === null) out += '<p><em>Nicht feststellbar (Herkunfts-Commit unbekannt).</em></p>\n';
   else if (!changes.length) out += '<p>Keine.</p>\n';
   else out += '<ul>\n' + changes.map(c => `<li>${esc(c.date)} <span class="code">${esc(c.hash)}</span> ${esc(c.subject)}</li>`).join('\n') + '\n</ul>\n';

   out += '<h4>Unterschiede lokal ↔ Basis</h4>\n';
   if (!diff.length) out += '<p>Keine – die lokale Kopie entspricht der Basis.</p>\n';
   else {
      out += '<table class="table_fine">\n<tr><th>Datei</th><th>Status</th><th></th></tr>\n';
      for (const d of diff) {
         const link = d.status === 'changed'
            ? `<a href="${esc(self)}&amp;file=${encodeURIComponent(d.file)}#diff">Unterschied</a>` : '';
         out += `<tr><td><span class="filename">${esc(d.file)}</span></td><td>${STATUS[d.status]}</td><td>${link}</td></tr>\n`;
      }
      out += '</table>\n';
   }

   const file = typeof p.file === 'string' ? p.file : '';
   if (file && diff.some(d => d.file === file && d.status === 'changed')) {
      out += `<h4 id="diff">${esc(file)}</h4>\n<div class="code"><pre>${esc(await diffFile(lang, docdir, origin, file))}</pre></div>\n`;
   }

   if (ctx.permissions & 6) {
      out += '<h4>Auf die Basis zurücksetzen</h4>\n'
         + '<div class="warning">Die Seite zeigt danach wieder die gemeinsame Fassung aus infoserver-base. '
         + `Die lokale Kopie wird nicht gelöscht, sondern als <span class="filename">${esc(docdir)}._deleted_…</span> beiseitegelegt.</div>\n`
         + `<form method="post" action="${esc(self)}">\n`
         + '  <input type="hidden" name="ldc_action" value="reset">\n'
         + `  <input type="hidden" name="doc" value="${esc(docdir)}">\n`
         + '  <label><input type="checkbox" name="confirm" value="1"> Lokale Änderungen verwerfen</label>\n'
         + '  <button type="submit" class="action_button">Zurücksetzen</button>\n'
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
      if (!validDoc(docdir) || !(await readOrigin(lang, docdir))) return '<div class="error">Keine lokale Kopie.</div>';
      if (body.confirm !== '1')
         return `<div class="error">Bitte „Lokale Änderungen verwerfen“ ankreuzen.</div>\n`
              + await details(ctx, lang, page, docdir, await readOrigin(lang, docdir));
      try {
         const backup = await resetToBase(lang, docdir);
         ctx.redirect = `${page}?reset=${encodeURIComponent(docdir)}&backup=${encodeURIComponent(backup)}`;
         return '';
      } catch (e) {
         return `<div class="error">Zurücksetzen fehlgeschlagen: ${esc(e.message)}</div>`;
      }
   }

   let out = '';
   if (validDoc(p.reset) && typeof p.backup === 'string')
      out += `<div class="success"><strong>${esc(p.reset)}</strong> zeigt wieder die Fassung der Basis. `
           + `Die lokale Kopie liegt als <span class="filename">${esc(p.backup)}</span> bereit.</div>\n`;

   if (validDoc(p.doc)) {
      const origin = await readOrigin(lang, p.doc);
      if (origin) return out + await details(ctx, lang, page, p.doc, origin);
      out += `<div class="warning">${esc(p.doc)} ist keine lokale Kopie (mehr).</div>\n`;
   }
   return out + await overview(lang, page);
}
