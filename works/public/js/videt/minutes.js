(function () {
  const API_VER = "v1.0";

  function uuid() {
    const b = new Uint8Array(6);
    crypto.getRandomValues(b);
    return Array.from(b).map(x => ('0' + x.toString(16)).slice(-2)).join('');
  }

  function apiUrl(datastub, doc, item, params) {
    let url = `/ajax/${API_VER}/${datastub}/${doc}`;
    if (item) url += `/${encodeURIComponent(item)}`;
    if (params) {
      const qs = $.param(params);
      if (qs) url += `?${qs}`;
    }
    return url;
  }

  function apiGet(datastub, doc, item, params) {
    return $.ajax({
      url: apiUrl(datastub, doc, item, params),
      method: "GET",
      dataType: "json"
    });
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

  // -------------------------
  // UI State
  // -------------------------
  let mode = "chunks"; // or minutes
  let current = null; // current object being edited

  // -------------------------
  // Rendering helpers
  // -------------------------
  function esc(s) { return String(s || "").replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#039;" }[m])); }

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

  // -------------------------
  // Chunk Editor
  // -------------------------
  function newChunk() {
    current = {
      id: uuid(),
      title: "",
      text: "",
      keywords: [],
      tags: [],
      persons: [],        // { id, rel }
      groups: [],         // { id, rel }
      organisations: [],  // { id, rel }
      topics: [],         // { id, rel }
      todos: [],          // { id, rel, assignee_person, assignee_group, due, task }
      appointments: []    // { id, rel, date, title }
    };
    renderChunkEditor();
  }

  function renderChunkEditor() {
    const c = current || newChunk();
  $("#editor").html(`
  <div class="row">
    <button class="primary" id="newBtn">Neuer Chunk</button>
    <button class="primary" id="saveBtn">Speichern</button>
    <button class="danger" id="delBtn">Löschen</button>
    <span class="muted">ID: <code>${esc(c.id)}</code></span>
  </div>

  <div class="editor-grid">

    <!-- LEFT: Titel/Text/Tags/Keywords/Preview -->
    <div class="editor-col">
      <div class="row">
        <input id="title" type="text" placeholder="Titel" value="${esc(c.title)}" />
      </div>

      <div class="muted">Text (Markdown erlaubt)</div>
      <textarea id="text" placeholder="Kurzer Text …">${esc(c.text)}</textarea>

      <div class="row">
        <input id="tags" type="text" placeholder="Tags (kommagetrennt)" value="${esc((c.tags||[]).join(", "))}" />
      </div>
      <div class="row">
        <input id="keywords" type="text" placeholder="Suchbegriffe (kommagetrennt)" value="${esc((c.keywords||[]).join(", "))}" />
      </div>

      <div class="muted">Vorschau</div>
      <div id="preview" style="border:1px solid #eee; border-radius:8px; padding:10px;"></div>
    </div>

    <!-- RIGHT: Relationen / ToDos / Termine -->
    <div class="editor-col">
      <h3>Relationen</h3>
      <div class="muted">Minimal-Editor (IDs/Name + Relation). Du kannst das später mit Autocomplete ersetzen.</div>

      <h4>Personen</h4>
      <div id="rel_persons"></div>
      <div class="row"><button id="addPerson">+ Person</button></div>

      <h4>Gruppen</h4>
      <div id="rel_groups"></div>
      <div class="row"><button id="addGroup">+ Gruppe</button></div>

      <h4>Organisationen</h4>
      <div id="rel_orgs"></div>
      <div class="row"><button id="addOrg">+ Organisation</button></div>

      <h4>Themen</h4>
      <div id="rel_topics"></div>
      <div class="row"><button id="addTopic">+ Thema</button></div>

      <h3>ToDos</h3>
      <div id="todos"></div>
      <div class="row"><button id="addTodo">+ ToDo</button></div>

      <h3>Termine</h3>
      <div id="apps"></div>
      <div class="row"><button id="addApp">+ Termin</button></div>
    </div>

  </div>

  <h3>Rohdaten (JSON)</h3>
  <pre id="raw"></pre>
`);    
    
    
    
    
    
    
    $("#editor").html(`
      <div class="row">
        <button class="primary" id="newBtn">Neuer Chunk</button>
        <button class="primary" id="saveBtn">Speichern</button>
        <button class="danger" id="delBtn">Löschen</button>
        <span class="muted">ID: <code>${esc(c.id)}</code></span>
      </div>

      <div class="row">
        <input id="title" type="text" placeholder="Titel" value="${esc(c.title)}" />
      </div>

      <div class="split">
        <div>
          <div class="muted">Text (Markdown erlaubt)</div>
          <textarea id="text" placeholder="Kurzer Text …">${esc(c.text)}</textarea>
          <div class="row">
            <input id="tags" type="text" placeholder="Tags (kommagetrennt)" value="${esc((c.tags||[]).join(", "))}" />
          </div>
          <div class="row">
            <input id="keywords" type="text" placeholder="Suchbegriffe (kommagetrennt)" value="${esc((c.keywords||[]).join(", "))}" />
          </div>
        </div>
        <div>
          <div class="muted">Vorschau</div>
          <div id="preview" style="border:1px solid #eee; border-radius:8px; padding:10px;"></div>
        </div>
      </div>

      <h3>ToDos</h3>
      <div id="todos"></div>
      <div class="row">
        <button id="addTodo">+ ToDo</button>
      </div>

      <h3>Termine</h3>
      <div id="apps"></div>
      <div class="row">
        <button id="addApp">+ Termin</button>
      </div>

      <!-- <h3>Rohdaten (JSON)</h3> -->
      <!-- <pre id="raw"></pre> -->
    `);

    function syncFromUI() {
      c.title = $("#title").val().trim();
      c.text = $("#text").val();
      c.tags = $("#tags").val().split(",").map(s => s.trim()).filter(Boolean);
      c.keywords = $("#keywords").val().split(",").map(s => s.trim()).filter(Boolean);
      $("#preview").html(marked.parse(c.text || ""));
      $("#raw").text(JSON.stringify(c, null, 2));
      renderTodos();
      renderApps();
      renderRelations();
    }

    function renderTodos() {
      const $t = $("#todos").empty();
      (c.todos || []).forEach((t, idx) => {
        const row = $(`
          <div class="list-item">
            <div class="row">
              <input class="todo_task" type="text" placeholder="Aufgabe" value="${esc(t.task || "")}" />
              <input class="todo_due" type="text" placeholder="Termin (YYYY-MM-DD)" value="${esc(t.due || "")}" />
            </div>
            <div class="row">
              <input class="todo_person" type="text" placeholder="Zuständig Person (ID oder Name)" value="${esc(t.assignee_person || "")}" />
              <input class="todo_group" type="text" placeholder="oder Gruppe" value="${esc(t.assignee_group || "")}" />
              <button class="todo_del">Entfernen</button>
            </div>
          </div>
        `);
        row.find(".todo_task").on("input", e => { t.task = e.target.value; syncFromUI(); });
        row.find(".todo_due").on("input", e => { t.due = e.target.value; syncFromUI(); });
        row.find(".todo_person").on("input", e => { t.assignee_person = e.target.value; syncFromUI(); });
        row.find(".todo_group").on("input", e => { t.assignee_group = e.target.value; syncFromUI(); });
        row.find(".todo_del").on("click", () => { c.todos.splice(idx, 1); syncFromUI(); });
        $t.append(row);
      });
    }

    function renderApps() {
      const $a = $("#apps").empty();
      (c.appointments || []).forEach((a, idx) => {
        const row = $(`
          <div class="list-item">
            <div class="row">
              <input class="app_title" type="text" placeholder="Titel" value="${esc(a.title || "")}" />
              <input class="app_date" type="text" placeholder="Datum (YYYY-MM-DD)" value="${esc(a.date || "")}" />
              <input class="app_rel" type="text" placeholder="Relation (z.B. 'Erledigen bis')" value="${esc(a.rel || "")}" />
              <button class="app_del">Entfernen</button>
            </div>
          </div>
        `);
        row.find(".app_title").on("input", e => { a.title = e.target.value; syncFromUI(); });
        row.find(".app_date").on("input", e => { a.date = e.target.value; syncFromUI(); });
        row.find(".app_rel").on("input", e => { a.rel = e.target.value; syncFromUI(); });
        row.find(".app_del").on("click", () => { c.appointments.splice(idx, 1); syncFromUI(); });
        $a.append(row);
      });
    }

function renderRelList(containerId, list, addLabel) {
  const $c = $(containerId).empty();
  (list || []).forEach((r, idx) => {
    const row = $(`
      <div class="list-item">
        <div class="row">
          <input class="rel_id" type="text" placeholder="ID oder Name" value="${esc(r.id || "")}" />
          <input class="rel_rel" type="text" placeholder="Relation (z.B. zuständig)" value="${esc(r.rel || "")}" />
          <button class="rel_del">Entfernen</button>
        </div>
      </div>
    `);
    row.find(".rel_id").on("input", e => { r.id = e.target.value; syncFromUI(); });
    row.find(".rel_rel").on("input", e => { r.rel = e.target.value; syncFromUI(); });
    row.find(".rel_del").on("click", () => { list.splice(idx, 1); syncFromUI(); });
    $c.append(row);
  });
}

function renderRelations() {
  c.persons = c.persons || [];
  c.groups = c.groups || [];
  c.organisations = c.organisations || [];
  c.topics = c.topics || [];

  renderRelList("#rel_persons", c.persons);
  renderRelList("#rel_groups", c.groups);
  renderRelList("#rel_orgs", c.organisations);
  renderRelList("#rel_topics", c.topics);
}


    $("#newBtn").on("click", newChunk);
    $("#saveBtn").on("click", () => saveChunk(c));
    $("#delBtn").on("click", () => deleteChunk(c.id));

    $("#title,#text,#tags,#keywords").on("input", syncFromUI);
    $("#addTodo").on("click", () => { c.todos = c.todos || []; c.todos.push({ id: uuid(), task:"", due:"", assignee_person:"", assignee_group:"" }); syncFromUI(); });
    $("#addApp").on("click", () => { c.appointments = c.appointments || []; c.appointments.push({ id: uuid(), title:"", date:"", rel:"" }); syncFromUI(); });

    syncFromUI();
  }

  // -------------------------
  // Minutes Editor
  // -------------------------
  function newMinutes() {
    current = {
      id: uuid(),
      date: new Date().toISOString().slice(0,10),
      title: "",
      participants: [],
      intro_text: "",
      footer_title: "",
      footer_text: "",
      chunk_ids: []
    };
    renderMinutesEditor();
  }

  function renderMinutesEditor() {
    const m = current || newMinutes();

    $("#editor").html(`
      <div class="row">
        <button class="primary" id="newBtn">Neue Minutes</button>
        <button class="primary" id="saveBtn">Speichern</button>
        <button class="danger" id="delBtn">Löschen</button>
        <span class="muted">ID: <code>${esc(m.id)}</code></span>
      </div>

      <div class="row">
        <input id="date" type="text" placeholder="Datum (YYYY-MM-DD)" value="${esc(m.date)}" />
        <input id="title" type="text" placeholder="Titel" value="${esc(m.title)}" />
      </div>

      <div class="row">
        <input id="participants" type="text" placeholder="Teilnehmer (kommagetrennt)" value="${esc((m.participants||[]).join(", "))}" />
      </div>

      <div class="split">
        <div>
          <div class="muted">Einleitung (Markdown)</div>
          <textarea id="intro">${esc(m.intro_text || "")}</textarea>
        </div>
        <div>
          <div class="muted">Footer (Markdown)</div>
          <input id="footer_title" type="text" placeholder="Footer Titel" value="${esc(m.footer_title||"")}" />
          <textarea id="footer_text">${esc(m.footer_text || "")}</textarea>
        </div>
      </div>

      <h3>Chunk-IDs (in dieser Minutes)</h3>
      <div class="row">
        <input id="chunk_add" type="text" placeholder="Chunk UUID hinzufügen …" />
        <button id="chunk_add_btn">Hinzufügen</button>
      </div>
      <div id="chunk_list"></div>

      <div class="row">
        <button id="expandBtn">Minutes + Chunks laden (expand=chunks)</button>
      </div>

      <h3>Termine & ToDos (aus geladenen Chunks)</h3>
      <div id="derived"></div>

      <!-- <h3>Rohdaten (JSON)</h3> -->
      <!-- <pre id="raw"></pre> -->
    `);

    function sync() {
      m.date = $("#date").val().trim();
      m.title = $("#title").val().trim();
      m.participants = $("#participants").val().split(",").map(s => s.trim()).filter(Boolean);
      m.intro_text = $("#intro").val();
      m.footer_title = $("#footer_title").val().trim();
      m.footer_text = $("#footer_text").val();
      renderChunkIdList();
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
              <button class="del">Entfernen</button>
            </div>
          </div>
        `);
        el.find(".open").on("click", () => { mode = "chunks"; $("#mode").val("chunks"); openItem(id); });
        el.find(".del").on("click", () => { m.chunk_ids.splice(idx,1); sync(); });
        $cl.append(el);
      });
    }

    $("#newBtn").on("click", newMinutes);
    $("#saveBtn").on("click", () => saveMinutes(m));
    $("#delBtn").on("click", () => deleteMinutes(m.id));
    $("#chunk_add_btn").on("click", () => {
      const id = $("#chunk_add").val().trim();
      if (!id) return;
      m.chunk_ids = m.chunk_ids || [];
      if (!m.chunk_ids.includes(id)) m.chunk_ids.push(id);
      $("#chunk_add").val("");
      sync();
    });

    $("#expandBtn").on("click", () => loadExpandedMinutes(m.id));
    $("#date,#title,#participants,#intro,#footer_title,#footer_text").on("input", sync);

    sync();
  }

  // -------------------------
  // API operations
  // -------------------------
  function refreshList() {
    const q = $("#searchQ").val().trim();
    if (mode === "chunks") {
      apiGet("chunks", "chunk", null, q ? { q } : {}).done(r => renderList(r.Records || []));
    } else {
      apiGet("minutes", "minutes", null, {}).done(r => renderList(r.Records || []));
    }
  }

  function openItem(id) {
    if (mode === "chunks") {
      apiGet("chunks", "chunk", id, {}).done(r => {
        current = r.Records && r.Records.id ? r.Records : r.Records; // API returns object
        renderChunkEditor();
      });
    } else {
      apiGet("minutes", "minutes", id, {}).done(r => {
        current = r.Records && r.Records.id ? r.Records : r.Records;
        renderMinutesEditor();
      });
    }
  }

  function saveChunk(c) {
    apiSend("chunks", "chunk", null, "POST", c).done(() => refreshList());
  }

  function deleteChunk(id) {
    if (!id) return;
    $.ajax({ url: apiUrl("chunks", "chunk", id), method: "DELETE", dataType: "json" })
      .done(() => { current = null; refreshList(); newChunk(); });
  }

  function saveMinutes(m) {
    apiSend("minutes", "minutes", null, "POST", m).done(() => refreshList());
  }

  function deleteMinutes(id) {
    if (!id) return;
    $.ajax({ url: apiUrl("minutes", "minutes", id), method: "DELETE", dataType: "json" })
      .done(() => { current = null; refreshList(); newMinutes(); });
  }

  function loadExpandedMinutes(id) {
    apiGet("minutes", "minutes", id, { expand: "chunks" }).done(r => {
      const rec = r.Records || {};
      // rec = { minutes: {...}, chunks: [...] }
      const m = rec.minutes;
      const chunks = rec.chunks || [];
      $("#derived").empty();

      const todos = [];
      const apps = [];

      chunks.forEach(ch => {
        (ch.todos || []).forEach(t => todos.push({ chunk_id: ch.id, ...t }));
        (ch.appointments || []).forEach(a => apps.push({ chunk_id: ch.id, ...a }));
      });

      const $d = $("#derived");
      $d.append(`<div class="muted">Chunks geladen: ${chunks.length}</div>`);

      $d.append(`<h4>Termine</h4>`);
      apps.forEach(a => {
        $d.append(`<div class="list-item"><div><b>${esc(a.title||"")}</b> <span class="muted">${esc(a.date||"")}</span></div><div class="muted">Rel: ${esc(a.rel||"")} · Chunk: ${esc(a.chunk_id||"")}</div></div>`);
      });

      $d.append(`<h4>ToDos</h4>`);
      todos.forEach(t => {
        $d.append(`<div class="list-item"><div><b>${esc(t.task||"")}</b> <span class="muted">${esc(t.due||"")}</span></div><div class="muted">Person: ${esc(t.assignee_person||"")} · Gruppe: ${esc(t.assignee_group||"")} · Chunk: ${esc(t.chunk_id||"")}</div></div>`);
      });
    });
  }

  // -------------------------
  // Init
  // -------------------------
  $("#mode").on("change", function () {
    mode = $(this).val();
    current = null;
    refreshList();
    if (mode === "chunks") newChunk();
    else newMinutes();
  });

  $("#refresh").on("click", refreshList);
  $("#searchBtn").on("click", refreshList);
  $("#searchQ").on("keydown", e => { if (e.key === "Enter") refreshList(); });

  refreshList();
  newChunk();
})();   
