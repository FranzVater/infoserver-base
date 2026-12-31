/* minutes.bundle.js (reworked)
 * - Single bundled SPA for Infoserver Minutes
 * - Read-only is URL-based (server-delivered globals)
 * - Focus-safe editing (no rerender on every keystroke)
 * - Datepicker updates model via change/onSelect
 * - IDs are generated ONLY on save (clean UX)
 * - After delete: editor shows "no selection" (no auto-new-id)
 *
 * Requires:
 *  - jQuery
 *  - marked
 *  - jQuery UI (Datepicker)
 *  - chosen.jquery.js (+ css)
 *
 * Server-delivered globals:
 *  window.INFOSERVER_READ_ONLY = true|false
 *  window.INFOSERVER_API_BASE  = "/ajax/v1.0" or "/ajaxro/v1.0"
 */
(function () {
  "use strict";

  const READ_ONLY = !!window.INFOSERVER_READ_ONLY;
  const API_BASE = window.INFOSERVER_API_BASE || "/ajax/v1.0";

  const REL_OPTIONS = {
    person: ["zuständig", "informieren", "weitergeben"],
    group: ["zuständig", "informieren", "weitergeben"],
    organisation: ["Lieferant", "zuständig", "informieren", "weitergeben"],
    topic: ["Haustechnik", "Bau", "Recht", "Buchhaltung", "zuständig", "informieren", "weitergeben"]
  };

  // -------------------------
  // Helpers
  // -------------------------
  function uuid() {
    const b = new Uint8Array(6);
    crypto.getRandomValues(b);
    return Array.from(b).map(x => ('0' + x.toString(16)).slice(-2)).join('');
  }

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, m => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#039;"
    }[m]));
  }

  function renderMarkdown(text) {
    if (window.marked && typeof marked.parse === "function") return marked.parse(text || "");
    return `<pre>${esc(text || "")}</pre>`;
  }

  function apiUrl(datastub, doc, item, params) {
    let url = `${API_BASE}/${datastub}/${doc}`;
    if (item) url += `/${encodeURIComponent(item)}`;
    if (params) {
      const qs = $.param(params);
      if (qs) url += `?${qs}`;
    }
    return url;
  }

  function apiGet(datastub, doc, item, params) {
    return $.ajax({ url: apiUrl(datastub, doc, item, params), method: "GET", dataType: "json" });
  }

  function apiSend(datastub, doc, item, method, obj) {
    return $.ajax({
      url: apiUrl(datastub, doc, item),
      method,
      data: JSON.stringify(obj),
      contentType: "application/json; charset=utf-8",
      dataType: "json"
    });
  }

  function applyChosen(root) {
    const $root = root ? $(root) : $(document);
    $root.find("select.chosen").each(function () {
      const $s = $(this);
      if ($s.next(".chosen-container").length) {
        try { $s.chosen("destroy"); } catch (_) {}
      }
      $s.chosen({
        width: "100%",
        search_contains: true,
        allow_single_deselect: true
      });
    });
    $root.find("select.chosen").trigger("chosen:updated");
  }

  // IMPORTANT: Datepicker must trigger change so model listeners fire
  function applyDatepicker(root) {
    const $root = root ? $(root) : $(document);
    $root.find("input.date").each(function () {
      const $i = $(this);
      if ($i.hasClass("hasDatepicker")) return;

      $i.datepicker({
        dateFormat: "yy-mm-dd",
        onSelect: function () {
          $(this).trigger("change");
        }
      });
    });
  }

  function enforceReadOnly(root) {
    if (!READ_ONLY) return;
    const $r = root ? $(root) : $(document);
    $r.find("input, textarea, select").prop("disabled", true);
    $r.find(".edit-only").remove();
    $r.find("select.chosen").trigger("chosen:updated");
  }

  // -------------------------
  // UI State
  // -------------------------
  let mode = "chunks";
  let current = null; // currently opened record, or null

  // -------------------------
  // Default / Normalize (IDs are NOT generated here)
  // -------------------------
  function defaultChunk(idOrNull) {
    return {
      id: idOrNull || null, // generated on save
      title: "",
      text: "",
      tags: [],
      keywords: [],
      relations: [],
      todos: [],
      appointments: []
    };
  }

  function normalizeChunk(c) {
    c.id = c.id || null;
    c.title = c.title || "";
    c.text = c.text || "";
    c.tags = Array.isArray(c.tags) ? c.tags : [];
    c.keywords = Array.isArray(c.keywords) ? c.keywords : [];
    c.relations = Array.isArray(c.relations) ? c.relations : [];
    c.todos = Array.isArray(c.todos) ? c.todos : [];
    c.appointments = Array.isArray(c.appointments) ? c.appointments : [];
  }

  function defaultMinutes(idOrNull) {
    return {
      id: idOrNull || null, // generated on save
      date: new Date().toISOString().slice(0, 10),
      title: "",
      participants: [],
      intro_text: "",
      footer_title: "",
      footer_text: "",
      chunk_ids: []
    };
  }

  function normalizeMinutes(m) {
    m.id = m.id || null;
    m.date = m.date || new Date().toISOString().slice(0, 10);
    m.title = m.title || "";
    m.participants = Array.isArray(m.participants) ? m.participants : [];
    m.intro_text = m.intro_text || "";
    m.footer_title = m.footer_title || "";
    m.footer_text = m.footer_text || "";
    m.chunk_ids = Array.isArray(m.chunk_ids) ? m.chunk_ids : [];
  }

  // -------------------------
  // Empty editor state
  // -------------------------
  function showEmptyEditor(message) {
    const msg = message || (mode === "chunks"
      ? "Kein Chunk ausgewählt. Klicke links einen Eintrag oder erstelle einen neuen."
      : "Keine Minutes ausgewählt. Klicke links einen Eintrag oder erstelle neue Minutes.");

    $("#editor").html(`
      <div class="muted" style="padding:12px; border:1px dashed #ccc; border-radius:10px;">
        ${esc(msg)}
      </div>
      ${(!READ_ONLY) ? `
        <div class="row" style="margin-top:12px;">
          <button class="primary" id="createNewBtn">${mode === "chunks" ? "Neuer Chunk" : "Neue Minutes"}</button>
        </div>
      ` : ``}
    `);

    if (!READ_ONLY) {
      $("#createNewBtn").on("click", () => {
        if (mode === "chunks") newChunk();
        else newMinutes();
      });
    }
  }

  // -------------------------
  // List rendering
  // -------------------------
  function renderList(items) {
    const $list = $("#list").empty();
    if (!items || !items.length) {
      $list.append(`<div class="muted">Keine Einträge.</div>`);
      return;
    }
    items.forEach(it => {
      const title = it.title || "(ohne Titel)";
      const sub = mode === "chunks"
        ? (it.updated_at ? `aktualisiert: ${esc(it.updated_at)}` : "")
        : (it.date ? `Datum: ${esc(it.date)}` : "");
      const $el = $(`
        <div class="list-item">
          <div><b>${esc(title)}</b></div>
          <div class="muted">${sub}</div>
          <div class="muted">${esc(it.id)}</div>
        </div>
      `);
      $el.on("click", () => openItem(it.id));
      $list.append($el);
    });
  }

  function refreshList() {
    const q = $("#searchQ").val().trim();
    if (mode === "chunks") {
      apiGet("chunks", "chunk", null, q ? { q } : {}).done(r => renderList(r.Records || []));
    } else {
      apiGet("minutes", "minutes", null, {}).done(r => renderList(r.Records || []));
    }
  }

  function openItem(id) {
    if (!id) return;

    if (mode === "chunks") {
      apiGet("chunks", "chunk", id, {}).done(r => {
        current = r.Records || {};
        if (!current || !current.id) current = defaultChunk(id);
        normalizeChunk(current);
        renderChunkEditor();
      });
    } else {
      apiGet("minutes", "minutes", id, {}).done(r => {
        current = r.Records || {};
        if (!current || !current.id) current = defaultMinutes(id);
        normalizeMinutes(current);
        renderMinutesEditor();
      });
    }
  }

  // =========================================================
  // CHUNK EDITOR (focus-safe)
  // =========================================================
  function newChunk() {
    current = defaultChunk(null);
    normalizeChunk(current);
    renderChunkEditor();
  }

  function renderChunkEditor() {
    const c = current || defaultChunk(null);
    normalizeChunk(c);

    const idLabel = c.id ? `<code>${esc(c.id)}</code>` : `<span class="muted">(wird beim Speichern erzeugt)</span>`;

    $("#editor").html(`
      <div class="row">
        <button class="primary edit-only" id="newBtn">Neuer Chunk</button>
        <button class="primary edit-only" id="saveBtn">Speichern</button>
        <button class="danger edit-only" id="delBtn">Löschen</button>
        <span class="muted">ID: ${idLabel}</span>
      </div>

      <div class="editor-grid">
        <div class="editor-col">
          <div class="row">
            <input id="title" type="text" placeholder="Titel" value="${esc(c.title)}" />
          </div>

          <div class="muted">Text (Markdown erlaubt)</div>
          <textarea id="text" placeholder="Kurzer Text …">${esc(c.text)}</textarea>

          <div class="row">
            <input id="tags" type="text" placeholder="Tags (kommagetrennt)" value="${esc(c.tags.join(", "))}" />
          </div>

          <div class="row">
            <input id="keywords" type="text" placeholder="Suchbegriffe (kommagetrennt)" value="${esc(c.keywords.join(", "))}" />
          </div>

          <div class="muted">Vorschau</div>
          <div id="preview" style="border:1px solid #eee; border-radius:8px; padding:10px;"></div>
        </div>

        <div class="editor-col">
          <h3>Relationen</h3>
          <div id="relations"></div>
          <div class="row"><button class="edit-only" id="addRel">+ Relation</button></div>

          <h3>ToDos</h3>
          <div id="todos"></div>
          <div class="row"><button class="edit-only" id="addTodo">+ ToDo</button></div>

          <h3>Termine</h3>
          <div id="apps"></div>
          <div class="row"><button class="edit-only" id="addApp">+ Termin</button></div>
        </div>
      </div>

      <h3>Rohdaten (JSON)</h3>
      <pre id="raw"></pre>
    `);

    // ---- light updates (no rerender of RHS) ----
    function updateLeftFromUI() {
      c.title = $("#title").val().trim();
      c.text = $("#text").val();
      c.tags = $("#tags").val().split(",").map(s => s.trim()).filter(Boolean);
      c.keywords = $("#keywords").val().split(",").map(s => s.trim()).filter(Boolean);
    }

    function updateRawAndPreview() {
      $("#preview").html(renderMarkdown(c.text));
      $("#raw").text(JSON.stringify(c, null, 2));
    }

    // ---- RHS renderers (only on structural changes) ----
    function renderRelations() {
      const $r = $("#relations").empty();

      c.relations.forEach((rel, idx) => {
        rel.type = rel.type || "person";
        rel.ref = rel.ref || "";
        rel.rel = rel.rel || "";

        const opts = REL_OPTIONS[rel.type] || [];
        const optionsHtml = [
          `<option value=""></option>`,
          ...opts.map(v => `<option value="${esc(v)}">${esc(v)}</option>`),
          `<option value="__custom__">anderes…</option>`
        ].join("");

        const row = $(`
          <div class="list-item">
            <div class="row">
              <select class="r_type chosen">
                <option value="person">Person</option>
                <option value="group">Gruppe</option>
                <option value="organisation">Organisation</option>
                <option value="topic">Thema</option>
              </select>
              <input class="r_ref" type="text" placeholder="ID oder Name" value="${esc(rel.ref)}" />
            </div>
            <div class="row">
              <select class="r_rel_select chosen">${optionsHtml}</select>
              <input class="r_rel_custom" type="text" placeholder="eigene Relation" style="display:none" value="${esc(rel.rel)}" />
              <button class="r_del edit-only">Entfernen</button>
            </div>
          </div>
        `);

        row.find(".r_type").val(rel.type);

        const $sel = row.find(".r_rel_select");
        if (opts.includes(rel.rel)) {
          $sel.val(rel.rel);
          row.find(".r_rel_custom").hide();
        } else if (rel.rel) {
          $sel.val("__custom__");
          row.find(".r_rel_custom").show().val(rel.rel);
        } else {
          $sel.val("");
          row.find(".r_rel_custom").hide();
        }

        row.find(".r_type").on("change", e => {
          rel.type = e.target.value;
          const nopts = REL_OPTIONS[rel.type] || [];
          if (!nopts.includes(rel.rel)) rel.rel = "";
          rerenderRight();
        });

        row.find(".r_ref").on("input", e => { rel.ref = e.target.value; updateRawAndPreview(); });

        row.find(".r_rel_select").on("change", e => {
          const v = e.target.value;
          if (v === "__custom__") {
            row.find(".r_rel_custom").show().trigger("focus");
            rel.rel = row.find(".r_rel_custom").val() || "";
          } else {
            row.find(".r_rel_custom").hide();
            rel.rel = v || "";
          }
          updateRawAndPreview();
        });

        row.find(".r_rel_custom").on("input", e => {
          if (row.find(".r_rel_select").val() === "__custom__") {
            rel.rel = e.target.value;
            updateRawAndPreview();
          }
        });

        row.find(".r_del").on("click", () => {
          if (READ_ONLY) return;
          c.relations.splice(idx, 1);
          rerenderRight();
        });

        $r.append(row);
      });

      applyChosen("#relations");
    }

    function renderTodos() {
      const $t = $("#todos").empty();

      c.todos.forEach((t, idx) => {
        t.id = t.id || uuid(); // internal item id is fine (not top-level id)
        t.task = t.task || "";
        t.due = t.due || "";
        t.assignee_person = t.assignee_person || "";
        t.assignee_group = t.assignee_group || "";

        const row = $(`
          <div class="list-item">
            <div class="row">
              <input class="todo_task" type="text" placeholder="Aufgabe" value="${esc(t.task)}" />
              <input class="todo_due date" type="text" placeholder="Fällig (YYYY-MM-DD)" value="${esc(t.due)}" />
            </div>
            <div class="row">
              <input class="todo_person" type="text" placeholder="Zuständig Person" value="${esc(t.assignee_person)}" />
              <input class="todo_group" type="text" placeholder="oder Gruppe" value="${esc(t.assignee_group)}" />
              <button class="todo_del edit-only">Entfernen</button>
            </div>
          </div>
        `);

        row.find(".todo_task").on("input", e => { t.task = e.target.value; updateRawAndPreview(); });
        row.find(".todo_due").on("input change", e => { t.due = e.target.value; updateRawAndPreview(); });
        row.find(".todo_person").on("input", e => { t.assignee_person = e.target.value; updateRawAndPreview(); });
        row.find(".todo_group").on("input", e => { t.assignee_group = e.target.value; updateRawAndPreview(); });

        row.find(".todo_del").on("click", () => {
          if (READ_ONLY) return;
          c.todos.splice(idx, 1);
          rerenderRight();
        });

        $t.append(row);
      });

      applyDatepicker("#todos");
    }

    function renderApps() {
      const $a = $("#apps").empty();

      c.appointments.forEach((a, idx) => {
        a.id = a.id || uuid(); // internal item id ok
        a.title = a.title || "";
        a.date = a.date || "";
        a.rel = a.rel || "";

        const row = $(`
          <div class="list-item">
            <div class="row">
              <input class="app_title" type="text" placeholder="Titel" value="${esc(a.title)}" />
              <input class="app_date date" type="text" placeholder="Datum (YYYY-MM-DD)" value="${esc(a.date)}" />
            </div>
            <div class="row">
              <input class="app_rel" type="text" placeholder="Relation (z.B. Erledigen bis)" value="${esc(a.rel)}" />
              <button class="app_del edit-only">Entfernen</button>
            </div>
          </div>
        `);

        row.find(".app_title").on("input", e => { a.title = e.target.value; updateRawAndPreview(); });
        row.find(".app_date").on("input change", e => { a.date = e.target.value; updateRawAndPreview(); });
        row.find(".app_rel").on("input", e => { a.rel = e.target.value; updateRawAndPreview(); });

        row.find(".app_del").on("click", () => {
          if (READ_ONLY) return;
          c.appointments.splice(idx, 1);
          rerenderRight();
        });

        $a.append(row);
      });

      applyDatepicker("#apps");
    }

    function rerenderRight() {
      renderRelations();
      renderTodos();
      renderApps();
      applyChosen("#editor");
      applyDatepicker("#editor");
      enforceReadOnly("#editor");
      updateRawAndPreview();
    }

    // ---- bind left inputs (light updates) ----
    $("#title,#text,#tags,#keywords").on("input", () => {
      updateLeftFromUI();
      updateRawAndPreview();
    });

    // ---- buttons ----
    $("#newBtn").on("click", () => { if (!READ_ONLY) newChunk(); });

    $("#saveBtn").on("click", () => {
      if (READ_ONLY) return;
      // Generate ID only on save
      if (!c.id) c.id = uuid();
      // Update label without full rerender: simplest is rerender editor
      saveChunk(c).done(() => {
        refreshList();
        // Keep editing the saved chunk (with id)
        current = c;
        renderChunkEditor();
      });
    });

    $("#delBtn").on("click", () => {
      if (READ_ONLY) return;
      if (!c.id) {
        // Unsaved draft -> just clear
        current = null;
        showEmptyEditor("Ungespeicherter Entwurf verworfen.");
        return;
      }
      deleteChunk(c.id).done(() => {
        current = null;
        refreshList();
        showEmptyEditor("Chunk gelöscht.");
      });
    });

    $("#addRel").on("click", () => {
      if (READ_ONLY) return;
      c.relations.push({ type: "person", ref: "", rel: "" });
      rerenderRight();
    });

    $("#addTodo").on("click", () => {
      if (READ_ONLY) return;
      c.todos.push({ id: uuid(), task: "", due: "", assignee_person: "", assignee_group: "" });
      rerenderRight();
    });

    $("#addApp").on("click", () => {
      if (READ_ONLY) return;
      c.appointments.push({ id: uuid(), title: "", date: "", rel: "" });
      rerenderRight();
    });

    // ---- initial ----
    $("#preview").html(renderMarkdown(c.text));
    rerenderRight();
  }

  function saveChunk(c) {
    return apiSend("chunks", "chunk", null, "POST", c);
  }

  function deleteChunk(id) {
    return $.ajax({ url: apiUrl("chunks", "chunk", id), method: "DELETE", dataType: "json" });
  }

  // =========================================================
  // MINUTES EDITOR (ID generated on save; delete clears editor)
  // =========================================================
  function newMinutes() {
    current = defaultMinutes(null);
    normalizeMinutes(current);
    renderMinutesEditor();
  }

  function renderMinutesEditor() {
    const m = current || defaultMinutes(null);
    normalizeMinutes(m);

    const idLabel = m.id ? `<code>${esc(m.id)}</code>` : `<span class="muted">(wird beim Speichern erzeugt)</span>`;

    $("#editor").html(`
      <div class="row">
        <button class="primary edit-only" id="newBtn">Neue Minutes</button>
        <button class="primary edit-only" id="saveBtn">Speichern</button>
        <button class="danger edit-only" id="delBtn">Löschen</button>
        <span class="muted">ID: ${idLabel}</span>
      </div>

      <div class="editor-grid">
        <div class="editor-col">
          <div class="row">
            <input id="date" class="date" type="text" placeholder="Datum (YYYY-MM-DD)" value="${esc(m.date)}" />
            <input id="title" type="text" placeholder="Titel" value="${esc(m.title)}" />
          </div>

          <div class="row">
            <input id="participants" type="text" placeholder="Teilnehmer (kommagetrennt)" value="${esc(m.participants.join(", "))}" />
          </div>

          <div class="muted">Einleitung (Markdown)</div>
          <textarea id="intro">${esc(m.intro_text)}</textarea>

          <div class="muted">Footer Titel</div>
          <input id="footer_title" type="text" placeholder="Footer Titel" value="${esc(m.footer_title)}" />

          <div class="muted">Footer Text (Markdown)</div>
          <textarea id="footer_text">${esc(m.footer_text)}</textarea>
        </div>

        <div class="editor-col">
          <h3>Chunks in dieser Minutes</h3>
          <div class="row">
            <input id="chunk_add" type="text" placeholder="Chunk UUID hinzufügen …" />
            <button class="edit-only" id="chunk_add_btn">Hinzufügen</button>
          </div>

          <div id="chunk_list"></div>

          <div class="row">
            <button id="expandBtn">Minutes + Chunks laden (expand=chunks)</button>
          </div>

          <h3>Termine & ToDos</h3>
          <div id="derived"></div>
        </div>
      </div>

      <h3>Rohdaten (JSON)</h3>
      <pre id="raw"></pre>
    `);

    function updateFromUI() {
      m.date = $("#date").val().trim();
      m.title = $("#title").val().trim();
      m.participants = $("#participants").val().split(",").map(s => s.trim()).filter(Boolean);
      m.intro_text = $("#intro").val();
      m.footer_title = $("#footer_title").val().trim();
      m.footer_text = $("#footer_text").val();
    }

    function updateRaw() {
      $("#raw").text(JSON.stringify(m, null, 2));
    }

    function renderChunkIdList() {
      const $cl = $("#chunk_list").empty();
      (m.chunk_ids || []).forEach((id, idx) => {
        const el = $(`
          <div class="list-item">
            <div class="row">
              <code style="flex:1">${esc(id)}</code>
              <button class="open">Öffnen</button>
              <button class="del edit-only">Entfernen</button>
            </div>
          </div>
        `);

        el.find(".open").on("click", () => {
          mode = "chunks";
          $("#mode").val("chunks");
          openItem(id);
        });

        el.find(".del").on("click", () => {
          if (READ_ONLY) return;
          m.chunk_ids.splice(idx, 1);
          renderChunkIdList();
          updateRaw();
          enforceReadOnly("#editor");
        });

        $cl.append(el);
      });
    }

    function loadExpandedMinutes(id) {
      if (!id) return;
      apiGet("minutes", "minutes", id, { expand: "chunks" }).done(r => {
        const rec = r.Records || {};
        const derived = rec.derived || { todos: [], appointments: [] };
        const chunks = rec.chunks || [];

        const $d = $("#derived").empty();
        $d.append(`<div class="muted">Chunks geladen: ${chunks.length}</div>`);

        $d.append(`<h4>Termine</h4>`);
        (derived.appointments || []).forEach(a => {
          $d.append(`
            <div class="list-item">
              <div><b>${esc(a.title || "")}</b> <span class="muted">${esc(a.date || "")}</span></div>
              <div class="muted">Rel: ${esc(a.rel || "")} · Chunk: ${esc(a.chunk_id || "")}</div>
            </div>
          `);
        });

        $d.append(`<h4>ToDos</h4>`);
        (derived.todos || []).forEach(t => {
          $d.append(`
            <div class="list-item">
              <div><b>${esc(t.task || "")}</b> <span class="muted">${esc(t.due || "")}</span></div>
              <div class="muted">Person: ${esc(t.assignee_person || "")} · Gruppe: ${esc(t.assignee_group || "")} · Chunk: ${esc(t.chunk_id || "")}</div>
            </div>
          `);
        });
      });
    }

    // inputs
    $("#date").on("input change", () => { updateFromUI(); updateRaw(); });
    $("#title,#participants,#intro,#footer_title,#footer_text").on("input", () => { updateFromUI(); updateRaw(); });

    // buttons
    $("#newBtn").on("click", () => { if (!READ_ONLY) newMinutes(); });

    $("#saveBtn").on("click", () => {
      if (READ_ONLY) return;
      if (!m.id) m.id = uuid();
      saveMinutes(m).done(() => {
        refreshList();
        current = m;
        renderMinutesEditor();
      });
    });

    $("#delBtn").on("click", () => {
      if (READ_ONLY) return;
      if (!m.id) {
        current = null;
        showEmptyEditor("Ungespeicherter Entwurf verworfen.");
        return;
      }
      deleteMinutes(m.id).done(() => {
        current = null;
        refreshList();
        showEmptyEditor("Minutes gelöscht.");
      });
    });

    $("#chunk_add_btn").on("click", () => {
      if (READ_ONLY) return;
      const id = $("#chunk_add").val().trim();
      if (!id) return;
      if (!m.chunk_ids.includes(id)) m.chunk_ids.push(id);
      $("#chunk_add").val("");
      renderChunkIdList();
      updateRaw();
      enforceReadOnly("#editor");
    });

    $("#expandBtn").on("click", () => loadExpandedMinutes(m.id));

    // initial
    renderChunkIdList();
    updateRaw();
    applyDatepicker("#editor");
    enforceReadOnly("#editor");
  }

  function saveMinutes(m) {
    return apiSend("minutes", "minutes", null, "POST", m);
  }

  function deleteMinutes(id) {
    return $.ajax({ url: apiUrl("minutes", "minutes", id), method: "DELETE", dataType: "json" });
  }

  // -------------------------
  // Init
  // -------------------------
  $(function () {
    if ($("#apiBaseLabel").length) $("#apiBaseLabel").text(API_BASE);
    if (READ_ONLY && $("#roBadge").length) $("#roBadge").show();

    $("#mode").on("change", function () {
      mode = $(this).val();
      current = null;
      refreshList();
      showEmptyEditor();
    });

    $("#refresh").on("click", refreshList);
    $("#searchBtn").on("click", refreshList);
    $("#searchQ").on("keydown", e => { if (e.key === "Enter") refreshList(); });

    refreshList();
    showEmptyEditor();

    enforceReadOnly("body");
  });

})();
