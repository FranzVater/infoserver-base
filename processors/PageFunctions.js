/**
 * @desc  Renders the page-function toolbar (edit, admin, info links) appropriate for the current doc and user.
 * @args  –
 * @example  #[PageFunctions]#
 */
import { esc, ICON_PENCIL, icon } from '../lib/formHelper.js';
import { t }   from '../lib/texts.js';
import { query } from '../lib/db.js';

export default async function PageFunctions(ctx) {
   const lang   = ctx.lang ?? 'de';
   const url    = ctx.url  ?? '';
   const suffix = ctx.suffix ?? '';
   const uuid   = ctx.docInfo?.uuid ?? '';
   const urlP   = ctx.params ?? {};
   const canEditTemplates = ctx.session?.privileges?.includes('admin_page_templates') ?? false;
   const isContentAdmin = ctx.session?.privileges?.includes('content_admin') ?? false;
   const isOwner        = !!(ctx.permissions & 16);
   const currentDoctype   = ctx.docInfo?.doctype ?? 'info';
   const canShare         = !!(ctx.permissions & 2) && !!ctx.session?.privileges?.includes('may_share');

   const urlBase   = url.split('?')[0];
   const backtoUrl = urlP.backto || url;
   const backtoParam = `&backto=${encodeURIComponent(backtoUrl)}`;

   // Parse suffix: {branch}/{lang}/{processing}/{docdir}/{docfile}
   const suffixParts = suffix.replace(/^\//, '').split('/');
   let nlpUid = '', nlpJsSrc = '', nlpJsLng = '', nlpJsBranch = '';
   if (suffixParts.length >= 5) {
      const docdir = suffixParts.slice(3, -1).join('/');
      nlpJsSrc    = docdir;
      nlpJsLng    = lang;
      nlpJsBranch = suffixParts[0] === 'public' ? 'public' : 'works';
      nlpUid      = 'pfnlp_' + docdir.replace(/[.\-]/g, '_');
   }
   const shUid = (nlpJsSrc && canShare)
      ? 'pfsh_' + nlpJsSrc.replace(/[.\-]/g, '_')
      : '';

   const propsHref = `/coop/works/${lang}/wikipage/portal.admin.pages/properties.html?action=editPage${backtoParam}&uuid=${encodeURIComponent(uuid)}`;

   const skinName   = ctx.skin         ?? 'skin.site';
   const ptName     = ctx.pagetemplate ?? 'pt_wiki_1';
   const ptEditHref = `/coop/works/${lang}/wikipage/portal.admin.pagetemplates/edit.html`
                    + `?skin=${encodeURIComponent(skinName)}&pt=${encodeURIComponent(ptName)}`
                    + `&backto=${encodeURIComponent(backtoUrl)}`;

   // Nur anbieten, was auch erlaubt ist: Speichern im Editor (ct/wikipage.js) braucht 2 oder 4,
   // eine neue Seite (routes/pages.js) das Recht 4 an dieser Seite
   const canEdit = ctx.canEdit ?? !!(ctx.permissions & 6);
   if (!(ctx.permissions & 4)) nlpUid = '';

   let out = '';
   if (canEdit) {
      out += `    <li><a target="edit0" href="${esc(urlBase)}?editor=ace${backtoParam}">${t('pf_menu_source', lang)}</a></li>\n`
           + `    <li><a target="edit1" href="${esc(urlBase)}?editor=tinymce${backtoParam}">${t('pf_menu_visual', lang)}</a></li>\n`;
   }
   if (canEditTemplates) {
      out += `    <li><a target="edit0" href="${esc(ptEditHref)}">${t('pf_menu_pagetemplate', lang)}</a></li>\n`;
   }
   // Verwaltung: portal.admin.pages (DocAdminForm); Besitzer: das kleinere portal.page.properties
   if (uuid && (isContentAdmin || isOwner)) {
      const href = isContentAdmin ? propsHref
         : propsHref.replace('portal.admin.pages/properties.html', 'portal.page.properties/_wiki.html');
      out += `    <li><a href="${esc(href)}">${t('pf_menu_properties', lang)}</a></li>\n`;
   }

   if (nlpUid) {
      out += `    <li><a href="#" onclick="document.getElementById('${esc(nlpUid)}').showModal();return false;">${t('pf_menu_newpage', lang)}</a></li>\n`;
   }
   if (shUid) {
      out += `    <li><a href="#" id="${esc(shUid)}-open">${t('pf_menu_share', lang)}</a></li>\n`;
   }

   if (!out) return '';
   out = `<div class="pagemenu-container">\n`
       + `  <div class="pagemenu-icon">⚙</div>\n`
       + `  <ul class="pagemenu-dropdown">\n`
       + out
       + `  </ul>\n</div>\n`;

   if (nlpUid) {
      let doctypeRows = [], docpathRows = [];
      try {
         [doctypeRows, docpathRows] = await Promise.all([
            query('SELECT doctype, doctypecmt FROM is_doctypes WHERE active = true AND in_menu = true ORDER BY doctype'),
            query('SELECT doctype, p1, p2, p3, p4, p5 FROM is_docpaths ORDER BY doctype')
         ]);
      } catch { /* use empty arrays as fallback */ }

      const docpathHints = {};
      for (const r of docpathRows) {
         const parts = [r.p1, r.p2, r.p3, r.p4, r.p5]
            .filter(Boolean)
            .map(s => s.includes(',') ? `{${s.replace(/,/g, '|')}}` : s);
         docpathHints[r.doctype] = parts.join('.');
      }

      const doctypeOptions = doctypeRows.length
         ? doctypeRows.map(r =>
            `<option value="${esc(r.doctype)}"${r.doctype === currentDoctype ? ' selected' : ''}>${esc(r.doctype)}${r.doctypecmt ? ' — ' + esc(r.doctypecmt) : ''}</option>`
            ).join('\n      ')
         : `<option value="info" selected>info</option>`;

      const jsSrc    = nlpJsSrc.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const jsLng    = nlpJsLng.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const jsBranch = nlpJsBranch.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      out += `<dialog id="${esc(nlpUid)}" class="nlp-dialog">
  <form id="${esc(nlpUid)}-form" method="dialog">
    <h3>${t('pf_dlg_title', lang)}</h3>
    <p>
      <label for="${esc(nlpUid)}-title">${t('pf_dlg_field_title', lang)}</label><br>
      <input id="${esc(nlpUid)}-title" name="title" type="text" size="50" required autofocus>
    </p>
    <p>
      <label for="${esc(nlpUid)}-doctype">${t('pf_dlg_field_doctype', lang)}</label><br>
      <select id="${esc(nlpUid)}-doctype" name="doctype">
      ${doctypeOptions}
      </select>
      <br><small id="${esc(nlpUid)}-dphint" style="color:#888;"></small>
    </p>
    <p>
      <label for="${esc(nlpUid)}-docname">${t('pf_dlg_field_docname', lang)}</label><br>
      <input id="${esc(nlpUid)}-docname" name="docname" type="text" size="50"
             required pattern="[a-zA-Z][a-zA-Z0-9._-]*"
             title="${esc(t('pf_docname_chars', lang))}">
      <br><small>${t('pf_example', lang)} <em>${esc(jsSrc)}.${esc(t('pf_example_page', lang))}</em></small>
    </p>
    <p>
      <label><input type="checkbox" id="${esc(nlpUid)}-link" name="insertlink" checked> ${t('pf_dlg_insertlink', lang)}</label>
    </p>
    <p class="nlp-actions">
      <button type="submit" class="btn btn-primary" id="${esc(nlpUid)}-submit">${t('pf_dlg_but_create', lang)}</button>
      <button type="button" class="btn" onclick="document.getElementById('${esc(nlpUid)}').close()">${t('pf_dlg_but_cancel', lang)}</button>
    </p>
    <p id="${esc(nlpUid)}-msg" class="nlp-msg" style="display:none;color:red"></p>
  </form>
</dialog>
<script>
(function() {
  var srcDoc   = "${jsSrc}";
  var lang     = "${jsLng}";
  var branch   = "${jsBranch}";
  var dlg      = document.getElementById("${nlpUid}");
  var form     = document.getElementById("${nlpUid}-form");
  var fTitle   = document.getElementById("${nlpUid}-title");
  var fDoc     = document.getElementById("${nlpUid}-docname");
  var fDoctype = document.getElementById("${nlpUid}-doctype");
  var fLink    = document.getElementById("${nlpUid}-link");
  var dpHint   = document.getElementById("${nlpUid}-dphint");
  var btn      = document.getElementById("${nlpUid}-submit");
  var msgEl    = document.getElementById("${nlpUid}-msg");
  var docpathMap = ${JSON.stringify(docpathHints)};

  function updateDpHint() {
    var h = docpathMap[fDoctype.value] || '';
    dpHint.textContent = h ? 'Muster: ' + h : '';
  }
  fDoctype.addEventListener('change', updateDpHint);
  updateDpHint();

  function slugify(s) {
    return s.toLowerCase()
      .replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue')
      .replace(/ß/g,'ss')
      .replace(/[^a-z0-9]+/g,'.')
      .replace(/^\\.+|\\.+$/g,'');
  }

  fTitle.addEventListener('input', function() {
    if (!fDoc._userEdited) {
      var t = fTitle.value.trim();
      // Sieht der Titel schon wie ein vollständiger Seitenname aus (mit Punkt, ohne Leerzeichen),
      // wird er unverändert übernommen; sonst Quellseite + '.' + Slug des Titels.
      fDoc.value = /^[a-zA-Z][a-zA-Z0-9_-]*(\\.[a-zA-Z0-9_-]+)+$/.test(t) ? t : srcDoc + '.' + slugify(t);
    }
  });
  fDoc.addEventListener('input', function() { fDoc._userEdited = true; });

  dlg.addEventListener('close', function() {
    form.reset(); fDoc._userEdited = false; msgEl.style.display = 'none';
    updateDpHint();
  });

  form.addEventListener('submit', function(e) {
    e.preventDefault();
    var title   = fTitle.value.trim();
    var docname = fDoc.value.trim();
    if (!title || !docname) return;
    btn.disabled = true;
    msgEl.style.display = 'none';
    fetch('/node/ajax/pages', {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({title: title, docname: docname, sourcedoc: srcDoc, sourcebranch: branch, lang: lang, doctype: fDoctype.value, insertlink: fLink.checked})
    })
    .then(function(r) { return r.json(); })
    .then(function(d) {
      if (d.Result === 'OK') {
        window.location.href = d.Records.propsUrl;
      } else {
        msgEl.textContent = d.Message || d.message || ${JSON.stringify(t('pf_dlg_error', lang))};
        msgEl.style.display = 'block';
        btn.disabled = false;
      }
    })
    .catch(function(err) {
      msgEl.textContent = ${JSON.stringify(t('pf_dlg_net_error', lang))} + ' ' + err;
      msgEl.style.display = 'block';
      btn.disabled = false;
    });
  });
})();
</script>
`;
   }

   if (shUid) {
      const jsDocPath = `${nlpJsBranch}/${nlpJsLng}/${nlpJsSrc}`.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      out += `<dialog id="${esc(shUid)}" class="pfsh-dialog">
  <form method="dialog">
    <h3>${t('pf_sh_title', lang)}</h3>
    <div id="${esc(shUid)}-list" style="min-height:2em"><em>${t('pf_sh_loading', lang)}</em></div>
    <hr style="margin:0.75em 0">
    <p style="margin:0.5em 0">
      <label>${t('pf_sh_label', lang)}</label>
      <input id="${esc(shUid)}-label" type="text" maxlength="200" style="width:100%;box-sizing:border-box;padding:0.3em 0.4em;">
    </p>
    <p style="margin:0.5em 0">
      <label>${t('pf_sh_days', lang)}</label>
      <input id="${esc(shUid)}-days" type="number" min="1" size="6" placeholder="∞" style="width:5em;margin:0 0.5em">
    </p>
    <p style="margin:0.3em 0 0.6em">
      <label><input type="checkbox" id="${esc(shUid)}-writable" style="margin-right:0.4em">${t('pf_sh_writable', lang)}</label>
    </p>
    <p style="margin:0.5em 0">
      <label>${t('pf_sh_password', lang)}</label>
      <input id="${esc(shUid)}-pw" type="text" size="20" autocomplete="off" style="width:100%;box-sizing:border-box;padding:0.3em 0.4em;">
    </p>
    <p style="margin:0.5em 0">
      <button type="button" id="${esc(shUid)}-create" class="btn btn-primary">${t('pf_sh_create', lang)}</button>
    </p>
    <div id="${esc(shUid)}-result" style="display:none;margin:0.5em 0">
    </div>
    <p id="${esc(shUid)}-err" style="display:none;color:red;margin:0.5em 0"></p>
    <p style="margin-top:0.75em">
      <button type="button" class="btn" onclick="document.getElementById('${esc(shUid)}').close()">${t('pf_dlg_but_cancel', lang)}</button>
    </p>
  </form>
</dialog>
<script>
(function() {
  var docPath  = "${jsDocPath}";
  var dlg        = document.getElementById("${shUid}");
  var listEl     = document.getElementById("${shUid}-list");
  var daysEl     = document.getElementById("${shUid}-days");
  var writableEl = document.getElementById("${shUid}-writable");
  var pwEl       = document.getElementById("${shUid}-pw");
  var btnCreate  = document.getElementById("${shUid}-create");
  var resultEl   = document.getElementById("${shUid}-result");
  var labelEl    = document.getElementById("${shUid}-label");
  var errEl      = document.getElementById("${shUid}-err");
  var txtCopy    = '${t('pf_sh_copy', lang)}';
  var txtLabel   = '${t('pf_sh_label', lang)}';

  function escHtml(v) {
    return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  }

  // Link (and password) with copy buttons into el
  function showSecret(el, url, pw) {
    if (!url) { el.textContent = '${t('pf_sh_nourl', lang)}'; return; }
    var row = function(label, v) {
      return '<div style="display:flex;gap:0.4em;align-items:center;margin:0.2em 0"><span style="min-width:5.5em">' + label + '</span>'
        + '<input type="text" readonly value="' + escHtml(v) + '" style="flex:1;font-size:0.85em">'
        + '<button type="button" class="btn pfsh-copy" style="font-size:0.85em">' + txtCopy + '</button></div>';
    };
    el.innerHTML = row('${t('pf_sh_link', lang)}', url) + (pw ? row('${t('pf_sh_pwlabel', lang)}', pw) : '');
  }

  function fmtDate(d) {
    return d ? new Date(d).toLocaleDateString('de-DE') : '∞';
  }

  function loadShares() {
    listEl.innerHTML = '<em>${t('pf_sh_loading', lang)}</em>';
    fetch('/node/ajax/page-share?docPath=' + encodeURIComponent(docPath))
      .then(function(r) { return r.json(); })
      .then(function(d) {
        if (d.Result !== 'OK') { listEl.textContent = d.Message || ${JSON.stringify(t('pf_dlg_error', lang))}; return; }
        if (!d.Records.length) { listEl.textContent = '${t('pf_sh_empty', lang)}'; return; }
        var tbl = '<table style="width:100%;border-collapse:collapse;font-size:0.9em">'
          + '<tr><th style="text-align:left;padding:0.2em 0.4em">${t('pf_sh_col_label', lang)}</th>'
          + '<th style="text-align:left;padding:0.2em 0.4em">${t('pf_sh_col_created', lang)}</th>'
          + '<th style="text-align:left;padding:0.2em 0.4em">${t('pf_sh_col_expires', lang)}</th>'
          + '<th style="padding:0.2em 0.4em">${t('pf_sh_col_count', lang)}</th>'
          + '<th style="padding:0.2em 0.4em">${t('pf_sh_col_access', lang)}</th>'
          + '<th style="text-align:left;padding:0.2em 0.4em">${t('pf_sh_col_scope', lang)}</th><th></th><th></th><th></th><th></th></tr>';
        d.Records.forEach(function(r) {
          tbl += '<tr>'
            + '<td style="padding:0.2em 0.4em">' + (r.label ? escHtml(r.label) : '<em style="color:#888">${t('pf_sh_nolabel', lang)}</em>') + '</td>'
            + '<td style="padding:0.2em 0.4em">' + fmtDate(r.created_at) + '</td>'
            + '<td style="padding:0.2em 0.4em">' + fmtDate(r.expires_at) + '</td>'
            + '<td style="text-align:center;padding:0.2em 0.4em">' + (r.access_count || 0) + '</td>'
            + '<td style="padding:0.2em 0.4em">' + (r.writable ? '${t('pf_sh_access_rw', lang)}' : '${t('pf_sh_access_ro', lang)}') + '</td>'
            + '<td style="padding:0.2em 0.4em">' + (r.subpath
                 ? '${icon('folder')} ' + String(r.subpath).replace(/&/g, '&amp;').replace(/</g, '&lt;')
                 : '${t('pf_sh_scope_page', lang)}') + '</td>'
            + '<td style="padding:0.2em 0.4em;text-align:center">' + (r.has_password ? '<span title="${esc(t('pf_with_password', lang))}">${icon('lock')}</span>' : '') + '</td>'
            + '<td style="padding:0.2em 0.4em"><button type="button" class="btn pfsh-show" data-id="' + r.id + '" style="font-size:0.85em">${t('pf_sh_show', lang)}</button></td>'
            + '<td style="padding:0.2em 0.4em"><button type="button" class="btn pfsh-label" data-id="' + r.id + '" data-label="' + escHtml(r.label || '') + '" style="font-size:0.85em">${ICON_PENCIL}</button></td>'
            + '<td style="padding:0.2em 0.4em"><button type="button" class="btn pfsh-revoke" data-id="' + r.id + '" style="color:#c33;font-size:0.85em">${t('pf_sh_revoke', lang)}</button></td>'
            + '</tr><tr class="pfsh-secret" data-id="' + r.id + '" style="display:none"><td colspan="10" style="padding:0.2em 0.4em 0.5em"></td></tr>';
        });
        listEl.innerHTML = tbl + '</table>';
      })
      .catch(function() { listEl.textContent = '${t('pf_dlg_net_error', lang)}'; });
  }

  // Copy buttons in the list and in the result of a new link
  dlg.addEventListener('click', function(e) {
    var btn = e.target.closest('.pfsh-copy');
    if (!btn) return;
    var inp = btn.previousElementSibling;
    inp.select();
    if (navigator.clipboard) navigator.clipboard.writeText(inp.value).catch(function() { document.execCommand('copy'); });
    else document.execCommand('copy');
    btn.textContent = '✓';
    setTimeout(function() { btn.textContent = txtCopy; }, 1500);
  });

  listEl.addEventListener('click', function(e) {
    var show = e.target.closest('.pfsh-show');
    if (show) {
      var sec = listEl.querySelector('tr.pfsh-secret[data-id="' + show.dataset.id + '"]');
      if (sec.style.display !== 'none') { sec.style.display = 'none'; return; }
      fetch('/node/ajax/page-share/' + parseInt(show.dataset.id, 10) + '/secret')
        .then(function(r) { return r.json(); })
        .then(function(d) {
          if (d.Result !== 'OK') { alert(d.Message || ${JSON.stringify(t('pf_dlg_error', lang))}); return; }
          showSecret(sec.firstElementChild, d.Records.url, d.Records.password);
          sec.style.display = '';
        });
      return;
    }
    var lbl = e.target.closest('.pfsh-label');
    if (lbl) {
      var n = prompt(txtLabel, lbl.dataset.label);
      if (n === null) return;
      fetch('/node/ajax/page-share/' + parseInt(lbl.dataset.id, 10), {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: n })
      })
        .then(function(r) { return r.json(); })
        .then(function(d) { if (d.Result === 'OK') loadShares(); else alert(d.Message || ${JSON.stringify(t('pf_dlg_error', lang))}); });
      return;
    }
    var btn = e.target.closest('.pfsh-revoke');
    if (!btn) return;
    if (!confirm('${t('pf_sh_confirm_revoke', lang)}')) return;
    var id = parseInt(btn.dataset.id, 10);
    fetch('/node/ajax/page-share/' + id, { method: 'DELETE' })
      .then(function(r) { return r.json(); })
      .then(function(d) { if (d.Result === 'OK') loadShares(); else alert(d.Message || ${JSON.stringify(t('pf_dlg_error', lang))}); });
  });

  btnCreate.addEventListener('click', function() {
    errEl.style.display = 'none';
    resultEl.style.display = 'none';
    var days = daysEl.value.trim();
    btnCreate.disabled = true;
    fetch('/node/ajax/page-share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ docPath: docPath, label: labelEl.value, expiresInDays: days ? parseInt(days, 10) : null, writable: writableEl.checked, password: pwEl.value || null })
    })
    .then(function(r) { return r.json(); })
    .then(function(d) {
      btnCreate.disabled = false;
      if (d.Result === 'OK') {
        showSecret(resultEl, d.Records.shareUrl, pwEl.value);
        resultEl.style.display = 'block';
        labelEl.value = '';
        daysEl.value = '';
        writableEl.checked = false;
        pwEl.value = '';
        loadShares();
      } else {
        errEl.textContent = d.Message || ${JSON.stringify(t('pf_dlg_error', lang))};
        errEl.style.display = 'block';
      }
    })
    .catch(function(err) {
      btnCreate.disabled = false;
      errEl.textContent = '${t('pf_dlg_net_error', lang)} ' + err;
      errEl.style.display = 'block';
    });
  });

  dlg.addEventListener('close', function() {
    resultEl.style.display = 'none';
    errEl.style.display = 'none';
  });

  document.getElementById("${shUid}-open").addEventListener('click', function(e) {
    e.preventDefault();
    loadShares();
    dlg.showModal();
  });
})();
</script>
`;
   }

   return out;
}
