/**
 * @desc  Overview of all MultiShows (docs multishow.*) the user can see, with links to show and editor,
 *        plus "Neue Show" (empty or as copy of a show) for users with Contribute on this page.
 * @args  –
 * @example  #[MultiShowIndex]#
 */
import { query }          from '../lib/db.js';
import { esc }            from '../lib/formHelper.js';
import { t }              from '../lib/texts.js';
import { checkAccess }    from '../lib/session.js';
import { readConfig, configVersion, DOC_PREFIX, LAYOUTS } from '../lib/multishow.js';

const CONTRIBUTE = 4;

export default async function MultiShowIndex(ctx) {
   const lang = ctx.lang ?? 'de';
   const canCreate = ((ctx.permissions ?? 0) & CONTRIBUTE) !== 0;

   const rows = await query(
      `SELECT path, title FROM is_docs WHERE path LIKE $1 ORDER BY title, path`,
      [`works/${lang}/${DOC_PREFIX}%`]).catch(() => []);

   const shows = [];
   for (const r of rows) {
      const access = await checkAccess(r.path, ctx.session);
      if (typeof access !== 'number') continue;
      const docdir = r.path.split('/')[2];
      const cfg    = await readConfig(lang, docdir);
      const ver    = await configVersion(lang, docdir);
      shows.push({ docdir, title: r.title || docdir, canEdit: (access & CONTRIBUTE) !== 0, cfg, ver });
   }

   const base = `/coop/works/${esc(lang)}/wikipage`;
   let out = `<h2>${esc(t('ms_index_title', lang, 'Bildershows (MultiShow)'))}</h2>\n`;
   if (!shows.length) out += `<p>${esc(t('ms_index_none', lang, 'Es gibt noch keine Show.'))}</p>\n`;
   else {
      out += `<table class="table_fine"><tr><th>Show</th><th>Layout</th><th>Bilder</th><th>Geändert</th><th></th></tr>\n`;
      for (const s of shows) {
         const n = s.cfg ? s.cfg.series.reduce((a, x) => a + x.images.length, 0) : 0;
         const layout = s.cfg ? (LAYOUTS[s.cfg.layout]?.label ?? s.cfg.layout) : '–';
         const when = s.ver ? new Date(s.ver).toLocaleDateString('de-DE') : '–';
         out += `<tr><td><a href="${base}/${esc(s.docdir)}/_wiki.html" target="_blank">${esc(s.title)}</a>`
              + `<br><small>${esc(s.docdir)}</small></td><td>${esc(layout)}</td><td>${n}</td><td>${esc(when)}</td>`
              + `<td>${s.canEdit ? `<a class="btn" href="${base}/${esc(s.docdir)}/_wiki.html?edit=1">${esc(t('ms_edit', lang, 'Bearbeiten'))}</a>` : ''}</td></tr>\n`;
      }
      out += `</table>\n`;
   }

   if (!canCreate) return out;

   const copyOpts = shows.map(s => `<option value="${esc(s.docdir)}">${esc(s.title)}</option>`).join('');
   out += `<h3>${esc(t('ms_new', lang, 'Neue Show'))}</h3>
<form id="ms_new" class="ms_new" onsubmit="return false">
  <p><label>${esc(t('ms_new_title', lang, 'Titel'))}<br><input name="title" required maxlength="200" style="width:100%;max-width:30em"></label></p>
  <p><label>${esc(t('ms_new_name', lang, 'Kurzname (für die Adresse)'))}<br>
     <span>${DOC_PREFIX}</span><input name="name" required pattern="[A-Za-z0-9][A-Za-z0-9._-]*" maxlength="60" placeholder="z. B. foyer.2027"></label>
     <br><small>${esc(t('ms_new_name_hint', lang, 'Buchstaben, Ziffern, Punkt, Bindestrich, Unterstrich.'))}</small></p>
  <p><label>${esc(t('ms_new_from', lang, 'Vorlage'))}<br><select name="copyFrom">
     <option value="">${esc(t('ms_new_empty', lang, 'Leere Show'))}</option>${copyOpts}</select></label>
     <br><small>${esc(t('ms_new_from_hint', lang, 'Bei einer Kopie werden Einstellungen, Serien und Bilder übernommen.'))}</small></p>
  <p><button type="submit" class="btn btn-primary">${esc(t('ms_new_create', lang, 'Show anlegen'))}</button>
     <span class="ms_new_msg" style="color:#c62828"></span></p>
</form>
<script>
(function(){
  var f = document.getElementById('ms_new'), msg = f.querySelector('.ms_new_msg');
  var title = f.elements['title'], name = f.elements['name'], copyFrom = f.elements['copyFrom'];
  // suggest the short name from the title until it is typed by hand
  title.addEventListener('input', function(){
    if (name.dataset.touched) return;
    name.value = title.value.toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss')
      .replace(/[^a-z0-9.]+/g,'-').replace(/^[^a-z0-9]+|[^a-z0-9]+$/g,'').slice(0,60);
  });
  name.addEventListener('input', function(){ name.dataset.touched = '1'; });
  f.addEventListener('submit', function(){
    if (!f.reportValidity()) return;
    msg.textContent = '';
    fetch('/node/ajax/multishow/create', { method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ lang: ${JSON.stringify(lang)}, title: title.value, name: name.value, copyFrom: copyFrom.value }) })
      .then(function(r){ return r.json(); })
      .then(function(d){ if (d.Result === 'OK') location.href = d.Records.editUrl; else msg.textContent = d.Message || 'Fehler'; })
      .catch(function(e){ msg.textContent = String(e); });
  });
})();
</script>
`;
   return out;
}
