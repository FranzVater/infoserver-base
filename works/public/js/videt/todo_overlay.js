// todo_overlay.js — vollständiges ToDo-Formular (ToDo_Edit, portal.todos.edit) als Overlay.
//
// Fängt Klicks auf Links zu /portal.todos.edit/_wiki.html ab (z.B. "⊞" in Comlogs,
// Protokollen, Issues) und zeigt das Formular in einem iframe mit dem Seitentemplate
// pt_overlay statt die Seite zu verlassen. Strg-/Mittelklick öffnet weiter die Vollseite.
//
// Nach dem Speichern oder Löschen ruft das Overlay, falls vorhanden,
//    window.todoOverlayApply(uuid, fields)      fields = null bei Löschen
// auf, damit die Seite ihre lokale Kopie des ToDos angleicht (wichtig, weil Comlogs,
// Protokolle und Issues beim nächsten Speichern ihre ToDos zurückschreiben).
// fields: { task, personSymbol, due, state, priority, owner } wie in den Containern.
// Ohne todoOverlayApply wird die Seite neu geladen.
//
// Apache setzt global X-Frame-Options DENY; für das iframe brauchen beide Ziele SAMEORIGIN:
//    <Location /coop/works/de/wikipage/portal.todos.edit>  Header set X-Frame-Options "SAMEORIGIN"
//    <Location /public/js/videt/todo_saved.html>          Header set X-Frame-Options "SAMEORIGIN"

(function() {
   var SAVED_URL = '/public/js/videt/todo_saved.html';
   var LINK_SEL  = 'a[href*="/portal.todos.edit/_wiki.html"]';

   var css = ''
      + '.todo-ov-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:10000;display:flex;align-items:center;justify-content:center;}'
      + '.todo-ov-box{background:#fff;border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,.35);width:min(760px,94vw);height:min(860px,90vh);display:flex;flex-direction:column;overflow:hidden;}'
      + '.todo-ov-head{display:flex;align-items:center;padding:8px 12px;border-bottom:1px solid #ddd;font-weight:600;}'
      + '.todo-ov-head span{flex:1;}'
      + '.todo-ov-head button{border:none;background:none;font-size:1.4em;line-height:1;cursor:pointer;color:#555;}'
      + '.todo-ov-box iframe{flex:1;border:0;width:100%;}';
   var style = document.createElement('style');
   style.textContent = css;
   document.head.appendChild(style);

   function param(url, name) {
      var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(url);
      return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
   }

   function overlayUrl(href) {
      var base = href.split('?')[0];
      var uuid = param(href, 'uuid');
      return base + '?uuid=' + encodeURIComponent(uuid)
         + '&pagetemplate=pt_overlay&backto=' + encodeURIComponent(SAVED_URL);
   }

   function close(box) {
      box.remove();
      document.removeEventListener('keydown', box._onKey);
   }

   function apply(uuid, fields) {
      if (typeof window.todoOverlayApply === 'function') window.todoOverlayApply(uuid, fields);
      else window.location.reload();
   }

   // Formularwerte -> Felder der Container-ToDos
   function captureForm(form) {
      var v = function(n) { var el = form.elements[n]; return el ? String(el.value || '') : ''; };
      if (v('action') === 'deleteConfirmedToDo') return { deleted: true };
      return { fields: {
         task:         v('text'),
         personSymbol: v('responsible'),
         due:          v('duedate'),
         state:        v('state'),
         priority:     v('priority'),
         owner:        v('owner'),
      } };
   }

   function open(href) {
      var uuid = param(href, 'uuid');
      var captured = null;

      var box = document.createElement('div');
      box.className = 'todo-ov-backdrop';
      box.innerHTML = '<div class="todo-ov-box"><div class="todo-ov-head"><span>ToDo bearbeiten</span>'
         + '<button type="button" title="Schließen (Esc)">×</button></div><iframe></iframe></div>';
      document.body.appendChild(box);

      var iframe = box.querySelector('iframe');
      box.querySelector('.todo-ov-head button').onclick = function() { close(box); };
      box.addEventListener('mousedown', function(e) { if (e.target === box) close(box); });
      box._onKey = function(e) { if (e.key === 'Escape') close(box); };
      document.addEventListener('keydown', box._onKey);

      iframe.addEventListener('load', function() {
         var w;
         try { w = iframe.contentWindow; w.location.pathname; } catch (e) { return; }
         if (w.location.pathname === SAVED_URL) {
            close(box);
            if (captured) apply(uuid, captured.deleted ? null : captured.fields);
            return;
         }
         // Formulare im Overlay-Template halten und Werte beim Absenden merken
         Array.prototype.forEach.call(w.document.forms, function(form) {
            if (!form.elements['pagetemplate']) {
               var h = w.document.createElement('input');
               h.type = 'hidden'; h.name = 'pagetemplate'; h.value = 'pt_overlay';
               form.appendChild(h);
            }
            form.addEventListener('submit', function() { captured = captureForm(form); });
         });
         // Löschen läuft über form.submit() (kein submit-Event)
         var del = w.document.getElementById('todo_del_form');
         if (del) {
            var orig = del.submit;
            del.submit = function() { captured = { deleted: true }; orig.call(del); };
         }
      });
      iframe.src = overlayUrl(href);
   }

   document.addEventListener('click', function(e) {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest(LINK_SEL);
      if (!a || !param(a.getAttribute('href'), 'uuid')) return;
      e.preventDefault();
      open(a.getAttribute('href'));
   });

   window.openTodoOverlay = open;
})();
