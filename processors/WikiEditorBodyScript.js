/**
 * @desc  Emits the inline body script that initialises the ace or TinyMCE editor after the page loads.
 * @args  –
 * @example  #[WikiEditorBodyScript]#
 */
import { esc } from '../lib/formHelper.js';
import { queryOne } from '../lib/db.js';
import { taskGroups } from '../lib/taskGroups.js';
import path from 'path';
import { t }               from '../lib/texts.js';

// "Einfügen" dropdown (see WikiEditorBegin): insert a standard processor call at the cursor.
// Documents are picked from a searchable list (GET /node/docs/list), the task group from the
// user's groups (TASK_GROUPS, preselected: audience group of the page), the rest via prompt().
// "newpage" creates the page right away (PUT /node/ajax/pages, as PageFunctions; rights of SRC_DOC).
// Texte des Browser-Skripts (is_texts wedit_<key>), als TXT an den Browser
const JS_TEXTS = ['doclist_failed', 'insert', 'cancel', 'doc_search', 'no_group', 'group', 'newpage_title', 'title', 'docname', 'newpage_hint', 'create_insert', 'bad_docname', 'error', 'network_error', 'doclink_title', 'linktext', 'navtile_title', 'navtile_text', 'album_prompt', 'tasks_title'];

const ACE_INSERT = `  var ins = document.getElementById("aceInsert");
  var docList = null;
  function loadDocs(cb) {
    if (docList) return cb(docList);
    fetch("/node/docs/list?lang=de", { credentials: "same-origin" })
      .then(function(r) { return r.json(); })
      .then(function(d) { docList = d.docs || []; cb(docList); })
      .catch(function() { alert(TXT.doclist_failed); });
  }
  // dialog: searchable doc select + text field (prefilled with the doc title) -> cb(docName, text)
  function pickDoc(heading, label, cb) {
    loadDocs(function(docs) {
      var dlg = document.createElement("dialog");
      dlg.style.cssText = "min-width:420px;max-width:90vw;padding:1em 1.2em";
      var h = document.createElement("h3"); h.textContent = heading; h.style.margin = "0 0 .6em";
      var sel = document.createElement("select"); sel.style.width = "100%";
      sel.appendChild(new Option("", ""));
      docs.forEach(function(d) { var o = new Option(d.name + (d.title && d.title !== d.name ? "  –  " + d.title : ""), d.name); o.setAttribute("data-title", d.title || d.name); sel.appendChild(o); });
      var lab = document.createElement("div"); lab.textContent = label; lab.style.margin = ".8em 0 .2em";
      var txt = document.createElement("input"); txt.type = "text"; txt.style.cssText = "width:100%;box-sizing:border-box";
      var row = document.createElement("div"); row.style.cssText = "margin-top:1em;text-align:right";
      var ok = document.createElement("button"); ok.type = "button"; ok.textContent = TXT.insert;
      var no = document.createElement("button"); no.type = "button"; no.textContent = TXT.cancel; no.style.marginLeft = ".5em";
      row.appendChild(ok); row.appendChild(no);
      [h, sel, lab, txt, row].forEach(function(e) { dlg.appendChild(e); });
      document.body.appendChild(dlg);
      var close = function() { dlg.close(); dlg.remove(); editor.focus(); };
      no.onclick = close;
      dlg.addEventListener("cancel", function() { setTimeout(close, 0); });
      sel.onchange = function() { var o = sel.options[sel.selectedIndex]; txt.value = o ? (o.getAttribute("data-title") || "") : ""; };
      ok.onclick = function() {
        if (!sel.value) { sel.focus(); return; }
        var name = sel.value, text = txt.value.trim() || name;
        close(); cb(name, text);
      };
      dlg.showModal();
      if (window.jQuery && jQuery.fn.chosen) jQuery(sel).chosen({ width: "100%", search_contains: true, placeholder_text_single: TXT.doc_search });
    });
  }
  // dialog: group select (TASK_GROUPS, preselected TASK_GROUP) -> cb(gid)
  function pickGroup(heading, cb) {
    if (!TASK_GROUPS.length) { alert(TXT.no_group); return; }
    var dlg = document.createElement("dialog");
    dlg.style.cssText = "min-width:420px;max-width:90vw;padding:1em 1.2em";
    var h = document.createElement("h3"); h.textContent = heading; h.style.margin = "0 0 .6em";
    var lab = document.createElement("div"); lab.textContent = TXT.group; lab.style.margin = "0 0 .2em";
    var sel = document.createElement("select"); sel.style.width = "100%";
    TASK_GROUPS.forEach(function(g) { sel.appendChild(new Option(g.label, g.gid)); });
    sel.value = TASK_GROUP;
    if (!sel.value) sel.selectedIndex = 0;
    var row = document.createElement("div"); row.style.cssText = "margin-top:1em;text-align:right";
    var ok = document.createElement("button"); ok.type = "button"; ok.textContent = TXT.insert;
    var no = document.createElement("button"); no.type = "button"; no.textContent = TXT.cancel; no.style.marginLeft = ".5em";
    row.appendChild(ok); row.appendChild(no);
    [h, lab, sel, row].forEach(function(e) { dlg.appendChild(e); });
    document.body.appendChild(dlg);
    var close = function() { dlg.close(); dlg.remove(); editor.focus(); };
    no.onclick = close;
    dlg.addEventListener("cancel", function() { setTimeout(close, 0); });
    ok.onclick = function() { var gid = sel.value; close(); cb(gid); };
    dlg.showModal();
  }
  // dialog: title + page name (default: SRC_DOC + "." + slug of the title), creates the page -> cb(name, title)
  function newPage(cb) {
    var dlg = document.createElement("dialog");
    dlg.style.cssText = "min-width:420px;max-width:90vw;padding:1em 1.2em";
    var h = document.createElement("h3"); h.textContent = TXT.newpage_title; h.style.margin = "0 0 .6em";
    var l1 = document.createElement("div"); l1.textContent = TXT.title; l1.style.margin = "0 0 .2em";
    var title = document.createElement("input"); title.type = "text"; title.style.cssText = "width:100%;box-sizing:border-box";
    var l2 = document.createElement("div"); l2.textContent = TXT.docname; l2.style.margin = ".8em 0 .2em";
    var name = document.createElement("input"); name.type = "text"; name.style.cssText = "width:100%;box-sizing:border-box";
    var hint = document.createElement("small"); hint.textContent = TXT.newpage_hint;
    var msg = document.createElement("div"); msg.style.cssText = "color:#c33;margin-top:.6em;display:none";
    var row = document.createElement("div"); row.style.cssText = "margin-top:1em;text-align:right";
    var ok = document.createElement("button"); ok.type = "button"; ok.textContent = TXT.create_insert;
    var no = document.createElement("button"); no.type = "button"; no.textContent = TXT.cancel; no.style.marginLeft = ".5em";
    row.appendChild(ok); row.appendChild(no);
    [h, l1, title, l2, name, hint, msg, row].forEach(function(e) { dlg.appendChild(e); });
    document.body.appendChild(dlg);
    var close = function() { dlg.close(); dlg.remove(); editor.focus(); };
    no.onclick = close;
    dlg.addEventListener("cancel", function() { setTimeout(close, 0); });
    var edited = false;
    name.addEventListener("input", function() { edited = true; });
    title.addEventListener("input", function() {
      if (edited) return;
      var s = title.value.trim().toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
        .replace(/[^a-z0-9]+/g, ".").replace(/^\\.+|\\.+$/g, "");
      name.value = s ? SRC_DOC + "." + s : "";
    });
    function fail(t) { msg.textContent = t; msg.style.display = "block"; ok.disabled = false; }
    ok.onclick = function() {
      var t = title.value.trim(), n = name.value.trim();
      if (!t) { title.focus(); return; }
      if (!/^[a-zA-Z][a-zA-Z0-9._-]*$/.test(n)) { fail(TXT.bad_docname); name.focus(); return; }
      ok.disabled = true; msg.style.display = "none";
      fetch("/node/ajax/pages", { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: t, docname: n, sourcedoc: SRC_DOC, sourcebranch: "works", lang: location.pathname.split("/")[3], insertlink: false }) })
        .then(function(r) { return r.json(); })
        .then(function(d) {
          if (d.Result !== "OK") return fail(d.Message || TXT.error);
          docList = null;
          close(); cb(n, t);
        })
        .catch(function(e) { fail(TXT.network_error + e); });
    };
    dlg.showModal();
    title.focus();
  }
  function put(t) { editor.insert(t + "\\n"); editor.focus(); }
  if (ins) ins.addEventListener("change", function() {
    var k = ins.value, a;
    ins.value = "";
    if (k === "doclink") {
      pickDoc(TXT.doclink_title, TXT.linktext, function(name, text) {
        put('#[DocLink -class doclink -href "../' + name + '/_wiki.html" -title "' + text.replace(/"/g, "'") + '"]#');
      });
    } else if (k === "newpage") {
      newPage(function(name, text) {
        put('#[DocLink -class doclink -href "../' + name + '/_wiki.html" -title "' + text.replace(/"/g, "'") + '"]#');
      });
    } else if (k === "navtile") {
      pickDoc(TXT.navtile_title, TXT.navtile_text, function(name, text) {
        put('#[NavTile -href "../' + name + '/_wiki.html" -text "' + text.replace(/"/g, "'") + '" -color cyan]#');
      });
    } else if (k === "cloud") {
      put('#[CloudDocTree -subdir "cloud" -viewer "_wiki.html"]#');
    } else if (k === "photos") {
      put('#[PhotostockDirtree -storage photos -layout levels]#');
    } else if (k === "album") {
      a = prompt(TXT.album_prompt, "");
      if (a) put('#[PhotostockAlbum -album ' + a.trim() + ']#');
    } else if (k === "title") {
      put('#[DocTitle]#');
    } else if (k === "tasks") {
      pickGroup(TXT.tasks_title, function(gid) {
        put('#[TaskList -groups ' + gid + ' -backto "./_wiki.html"]#');
      });
    }
  });
`;

export default async function WikiEditorBodyScript(ctx) {
   const lang   = ctx.lang ?? 'de';
   const editID = ctx.editID ?? '';
   const ext    = path.extname(ctx.docfile ?? '_wiki.html').replace('.', '').toLowerCase() || 'html';

   switch (ctx.editor ?? '') {
      case 'ace': {
         // Aufgabenplan: eigene Gruppen, vorgewählt die audience-Gruppe der Seite
         const groups = await taskGroups(ctx.session);
         const doc    = ctx.docdir ? await queryOne('SELECT audience FROM is_docs WHERE path = $1',
            [`works/${ctx.lang ?? 'de'}/${ctx.docdir}`]) : null;
         const json   = v => JSON.stringify(v).replace(/</g, '\\u003c');
         return `<script>\n`
              + `$(function() {\n`
              + `  var textarea = document.getElementById("editorInput");\n`
              + `  var editor   = ace.edit("editor");\n`
              + `  document.getElementById("submitbutton").disabled = true;\n`
              + `  editor.setTheme("ace/theme/eclipse");\n`
              + `  editor.getSession().setMode("ace/mode/${esc(ext)}");\n`
              + `  editor.setValue(textarea.value, -1);\n`
              + `  editor.resize();\n`
              + `  var TASK_GROUPS = ${json(groups)}, TASK_GROUP = ${json(String(doc?.audience ?? ''))};\n`
              + `  var SRC_DOC = ${json(ctx.docdir ?? '')};\n`
              + `  var TXT = ${json(Object.fromEntries(JS_TEXTS.map(k => [k, t(`wedit_${k}`, lang)])))};\n`
              + ACE_INSERT
              + `  document.getElementById("editor").addEventListener("touchend", function() {\n`
              + `    editor.textInput.getElement().focus();\n`
              + `  }, { passive: true });\n`
              + `  editor.getSession().on("change", function() {\n`
              + `    textarea.value = editor.getSession().getValue();\n`
              + `    document.getElementById("submitbutton").disabled = false;\n`
              + `  });\n`
              + `});\n`
              + `</script>\n`;
      }
      case 'tinymce':
         return `<script>\n`
              + `tinymce.init({\n`
              + `  selector: '#edit_${esc(editID)}',\n`
              + `  base_url: '/public/js/tinymce',\n`
              + `  suffix: '.min',\n`
              + `  license_key: 'gpl',\n`
              + `  promotion: false,\n`
              + `  menubar: false,\n`
              + `  statusbar: false,\n`
              + `  plugins: 'lists link table image code searchreplace',\n`
              + `  toolbar: 'undo redo | bold italic underline strikethrough | bullist numlist | blocks styles | link | table | image | code | searchreplace | removeformat',\n`
              + `  block_formats: ${JSON.stringify(`${t('wedit_fmt_p', lang)}=p; ${t('wedit_fmt_h1', lang)}=h1; ${t('wedit_fmt_h2', lang)}=h2; ${t('wedit_fmt_h3', lang)}=h3; ${t('wedit_fmt_pre', lang)}=pre`)},\n`
              + `  style_formats: [{ title: ${JSON.stringify(t('wedit_fmt_chars', lang))}, items: [\n`
              + `    { title: 'Code',         inline: 'code' },\n`
              + `    { title: ${JSON.stringify(t('wedit_fmt_kbd', lang))}, inline: 'kbd' },\n`
              + `    { title: ${JSON.stringify(t('wedit_fmt_mark', lang))}, inline: 'mark' },\n`
              + `    { title: ${JSON.stringify(t('wedit_fmt_sup', lang))}, inline: 'sup' },\n`
              + `    { title: ${JSON.stringify(t('wedit_fmt_sub', lang))}, inline: 'sub' }\n`
              + `  ]}],\n`
              + `  height: 600,\n`
              + `  skin: 'oxide',\n`
              + `  content_css: ['/public/js/tinymce/skins/content/default/content.min.css']\n`
              + `});\n`
              + `</script>\n`;
      default:
         return '';
   }
}
