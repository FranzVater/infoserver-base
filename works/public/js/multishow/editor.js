/*
   MULTISHOW EDITOR — client part of #[MultiShowEdit]#
   Data: <script type="application/json" id="mse_data"> { lang, docdir, pageUrl, canUpload,
         config, version, images: [{file, thumb}], layouts, aspects }
   Saves via POST /node/ajax/multishow/save, reloads the image list via
   GET /node/ajax/multishow/images, uploads via /node/files/upload.
*/
(function () {
   var D = JSON.parse(document.getElementById('mse_data').textContent);
   var cfg = D.config, images = D.images, dirty = false;
   var app = document.getElementById('mse_app');

   // ── helpers ─────────────────────────────────────────────────────────────
   function h(tag, attrs, kids) {
      var e = document.createElement(tag);
      Object.keys(attrs || {}).forEach(function (k) {
         var v = attrs[k];
         if (v === null || v === undefined || v === false) return;
         if (k === 'text') e.textContent = v;
         else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
         else if (k === 'value') e.value = v;
         else if (k === 'checked') e.checked = !!v;
         else e.setAttribute(k, v === true ? '' : v);
      });
      (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
      return e;
   }
   function changed() { dirty = true; status(''); }
   function optNum(v) { v = String(v).trim(); return v === '' ? null : Math.max(1, parseInt(v, 10) || 1); }
   function thumbOf(file) {
      for (var i = 0; i < images.length; i++) if (images[i].file === file) return images[i].thumb;
      return null;
   }
   function folders() {
      var set = { 'files': 1 };
      images.forEach(function (im) { set[im.file.slice(0, im.file.lastIndexOf('/'))] = 1; });
      return Object.keys(set).sort();
   }
   function shortName(file) { return file.replace(/^files\//, ''); }

   window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

   // ── toolbar ─────────────────────────────────────────────────────────────
   var statusEl = h('span', { class: 'mse_status' });
   function status(msg, err) { statusEl.textContent = msg; statusEl.className = 'mse_status' + (err ? ' err' : ''); }
   var saveBtn = h('button', { type: 'button', class: 'btn btn-primary', text: 'Speichern', onclick: save });
   app.appendChild(h('div', { class: 'mse_toolbar' }, [saveBtn, statusEl]));

   function save() {
      saveBtn.disabled = true; status('Speichert …');
      fetch('/node/ajax/multishow/save', {
         method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ lang: D.lang, docdir: D.docdir, config: cfg })
      }).then(function (r) { return r.json(); }).then(function (d) {
         saveBtn.disabled = false;
         if (d.Result !== 'OK') { status(d.Message || 'Fehler beim Speichern', true); return; }
         cfg = d.Records.config; dirty = false; render();
         status('Gespeichert ✓ – laufende Shows laden innerhalb einer Minute neu.');
      }).catch(function (e) { saveBtn.disabled = false; status('Netzwerkfehler: ' + e, true); });
   }

   // ── sections ────────────────────────────────────────────────────────────
   var main = h('div');
   app.appendChild(main);

   function render() {
      main.innerHTML = '';
      main.appendChild(generalSection());
      main.appendChild(tracksSection());
      main.appendChild(seriesSection());
      main.appendChild(cssSection());
   }

   function field(label, input, hint) {
      return h('label', { class: 'mse_field' }, [h('span', { text: label }), input, hint ? h('small', { text: hint }) : null]);
   }

   function layoutIcon(L) {
      var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 64 40'); svg.setAttribute('width', '64'); svg.setAttribute('height', '40');
      L.cells.forEach(function (c) {
         var r = document.createElementNS(ns, 'rect');
         r.setAttribute('x', 2 + c[0] * 60); r.setAttribute('y', 2 + c[1] * 36);
         r.setAttribute('width', Math.max(1, c[2] * 60 - 2)); r.setAttribute('height', Math.max(1, c[3] * 36 - 2));
         r.setAttribute('rx', 1.5);
         svg.appendChild(r);
      });
      return svg;
   }

   function setLayout(key) {
      cfg.layout = key;
      var n = D.layouts[key].cells.length;
      while (cfg.tracks.length < n) {
         var i = cfg.tracks.length;
         cfg.tracks.push({ series: 0, startnumber: i, tickdelay: i, showcaption: false, fade: true, changeovertime: null });
      }
      cfg.tracks.length = n;
      changed(); render();
   }

   function generalSection() {
      var layouts = h('div', { class: 'mse_layouts' });
      Object.keys(D.layouts).forEach(function (k) {
         var L = D.layouts[k];
         layouts.appendChild(h('button', { type: 'button', class: 'mse_layout' + (cfg.layout === k ? ' active' : ''),
            title: L.label, onclick: function () { setLayout(k); } }, [layoutIcon(L), h('span', { text: L.label })]));
      });
      var aspect = h('select', { onchange: function () { cfg.aspect = this.value; changed(); } });
      D.aspects.forEach(function (a) { aspect.appendChild(h('option', { value: a, text: a, selected: cfg.aspect === a })); });
      var align = h('select', { onchange: function () { cfg.align = this.value; changed(); } }, [
         h('option', { value: 'center', text: 'zentriert', selected: cfg.align !== 'left' }),
         h('option', { value: 'left', text: 'links', selected: cfg.align === 'left' })]);
      var bgImg = h('select', { onchange: function () { cfg.backgroundImage = this.value; changed(); } },
         [h('option', { value: '', text: '– kein Bild –' })]);
      images.forEach(function (im) { bgImg.appendChild(h('option', { value: im.file, text: shortName(im.file), selected: cfg.backgroundImage === im.file })); });
      var full = D.layouts[cfg.layout].full;

      return h('section', { class: 'mse_card' }, [
         h('h2', { text: 'Allgemein' }),
         h('div', { class: 'mse_label', text: 'Layout' }), layouts,
         h('div', { class: 'mse_grid' }, [
            full ? null : field('Seitenverhältnis der Bilder', aspect),
            full ? null : field('Ausrichtung', align),
            field('Hintergrundfarbe', h('input', { type: 'color', value: cfg.background, oninput: function () { cfg.background = this.value; changed(); } })),
            field('Hintergrundbild', bgImg),
            field('Takt (Sekunden)', h('input', { type: 'number', min: '0.1', step: '0.1', value: cfg.clockperiod / 1000,
               onchange: function () { cfg.clockperiod = Math.max(100, Math.round(parseFloat(this.value || '1') * 1000)); changed(); } }),
               'Alle Zeiten unten zählen in Takten.'),
            field('Standzeit (Takte)', h('input', { type: 'number', min: '1', value: cfg.changeovertime,
               onchange: function () { cfg.changeovertime = Math.max(1, parseInt(this.value, 10) || 8); changed(); } }),
               'Gilt, wenn Bildfenster, Serie oder Bild nichts anderes angeben.')
         ])
      ]);
   }

   function tracksSection() {
      var rows = cfg.tracks.map(function (tr, i) {
         var ser = h('select', { onchange: function () { tr.series = parseInt(this.value, 10); changed(); } });
         cfg.series.forEach(function (s, j) { ser.appendChild(h('option', { value: j, text: s.name, selected: tr.series === j })); });
         function num(key, min, opt) {
            return h('input', { type: 'number', min: String(min), value: tr[key] === null ? '' : tr[key], placeholder: opt ? 'Std.' : null,
               onchange: function () { tr[key] = opt ? optNum(this.value) : Math.max(min, parseInt(this.value, 10) || 0); changed(); } });
         }
         function chk(key) {
            return h('input', { type: 'checkbox', checked: tr[key], onchange: function () { tr[key] = this.checked; changed(); } });
         }
         return h('tr', {}, [h('td', { text: 'Fenster ' + (i + 1) }), h('td', {}, [ser]),
            h('td', {}, [num('startnumber', 0)]), h('td', {}, [num('tickdelay', 0)]),
            h('td', { class: 'c' }, [chk('showcaption')]), h('td', { class: 'c' }, [chk('fade')]),
            h('td', {}, [num('changeovertime', 1, true)])]);
      });
      return h('section', { class: 'mse_card' }, [
         h('h2', { text: 'Bildfenster' }),
         h('p', { class: 'mse_hint', text: 'Startbild zählt ab 0. Mit Verzögerung wechseln die Fenster nacheinander statt gleichzeitig. Mehrere Fenster können dieselbe Serie mit verschiedenen Startbildern zeigen.' }),
         h('div', { class: 'mse_scroll' }, [h('table', { class: 'mse_table' }, [
            h('tr', {}, ['', 'Serie', 'Startbild', 'Verzögerung (Takte)', 'Bildunterschrift', 'Überblenden', 'Standzeit (Takte)']
               .map(function (x) { return h('th', { text: x }); }))
         ].concat(rows))])
      ]);
   }

   // ── series ──────────────────────────────────────────────────────────────
   function seriesSection() {
      var sec = h('section', { class: 'mse_card' }, [h('h2', { text: 'Serien' })]);
      cfg.series.forEach(function (s, si) { sec.appendChild(seriesCard(s, si)); });
      sec.appendChild(h('button', { type: 'button', class: 'btn', text: '+ Neue Serie', onclick: function () {
         cfg.series.push({ name: 'Serie ' + (cfg.series.length + 1), changeovertime: null, images: [] });
         changed(); render();
      } }));
      return sec;
   }

   function seriesCard(s, si) {
      var used = cfg.tracks.some(function (t) { return t.series === si; });
      var list = h('ol', { class: 'mse_images' });
      s.images.forEach(function (im, ii) { list.appendChild(imageRow(s, im, ii)); });
      if (!s.images.length) list.appendChild(h('li', { class: 'mse_none', text: 'Noch keine Bilder.' }));
      return h('div', { class: 'mse_series' }, [
         h('div', { class: 'mse_series_head' }, [
            h('input', { type: 'text', class: 'mse_sname', value: s.name, oninput: function () { s.name = this.value; changed(); },
               onchange: function () { render(); } }),
            h('label', {}, ['Standzeit ', h('input', { type: 'number', min: '1', placeholder: 'Std.', value: s.changeovertime === null ? '' : s.changeovertime,
               onchange: function () { s.changeovertime = optNum(this.value); changed(); } })]),
            h('span', { class: 'mse_count', text: s.images.length + ' Bilder' + (used ? '' : ' · in keinem Fenster') }),
            h('button', { type: 'button', class: 'btn', text: 'Bilder hinzufügen …', onclick: function () { picker(s); } }),
            cfg.series.length > 1 ? h('button', { type: 'button', class: 'btn mse_danger', text: 'Serie löschen', onclick: function () {
               if (!confirm('Serie „' + s.name + '“ löschen?')) return;
               cfg.series.splice(si, 1);
               cfg.tracks.forEach(function (t) { if (t.series === si) t.series = 0; else if (t.series > si) t.series--; });
               changed(); render();
            } }) : null
         ]),
         list
      ]);
   }

   var drag = null;   // { s, from }
   function imageRow(s, im, ii) {
      var th = thumbOf(im.file);
      var li = h('li', { class: 'mse_img', draggable: 'true' }, [
         h('span', { class: 'mse_handle', title: 'Ziehen zum Sortieren', text: '☰' }),
         th ? h('img', { src: th, alt: '', loading: 'lazy' }) : h('span', { class: 'mse_missing', text: 'fehlt' }),
         h('span', { class: 'mse_fname', title: im.file, text: shortName(im.file) }),
         h('input', { type: 'text', class: 'mse_caption', placeholder: 'Bildunterschrift', value: im.text,
            oninput: function () { im.text = this.value; changed(); } }),
         h('input', { type: 'number', min: '1', class: 'mse_time', placeholder: 'Std.', title: 'Standzeit in Takten (leer = Standard)',
            value: im.changeovertime === null ? '' : im.changeovertime, onchange: function () { im.changeovertime = optNum(this.value); changed(); } }),
         h('button', { type: 'button', class: 'mse_x', title: 'Aus der Serie entfernen', text: '✕', onclick: function () {
            s.images.splice(ii, 1); changed(); render();
         } })
      ]);
      li.addEventListener('dragstart', function (e) { drag = { s: s, from: ii }; li.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); });
      li.addEventListener('dragend', function () { li.classList.remove('dragging'); drag = null; });
      li.addEventListener('dragover', function (e) { if (drag && drag.s === s) { e.preventDefault(); li.classList.add('over'); } });
      li.addEventListener('dragleave', function () { li.classList.remove('over'); });
      li.addEventListener('drop', function (e) {
         e.preventDefault(); li.classList.remove('over');
         if (!drag || drag.s !== s || drag.from === ii) return;
         var moved = s.images.splice(drag.from, 1)[0];
         s.images.splice(ii, 0, moved);
         changed(); render();
      });
      return li;
   }

   function cssSection() {
      return h('details', { class: 'mse_card' }, [
         h('summary', { text: 'Eigenes CSS (für Fachleute)' }),
         h('p', { class: 'mse_hint', text: 'Wird nach dem Layout eingefügt, z. B. um die Bildunterschrift anders zu gestalten (.track_html) oder Fenster zu verschieben (#track1 … #track4).' }),
         h('textarea', { class: 'mse_css', rows: '8', value: cfg.css, oninput: function () { cfg.css = this.value; changed(); } })
      ]);
   }

   // ── image picker (with upload) ──────────────────────────────────────────
   function imagesUrl() {
      return '/node/ajax/multishow/images?lang=' + encodeURIComponent(D.lang) + '&docdir=' + encodeURIComponent(D.docdir);
   }

   function picker(series) {
      var selected = [], folder = '', filter = '';
      var dlg = h('dialog', { class: 'mse_picker' });
      var grid = h('div', { class: 'mse_pgrid' });
      var countBtn = h('button', { type: 'button', class: 'btn btn-primary', onclick: function () {
         selected.forEach(function (f) { series.images.push({ file: f, text: '', changeovertime: null }); });
         close(); if (selected.length) { changed(); render(); }
      } });
      var folderSel = h('select', { onchange: function () { folder = this.value; fill(); } });
      function fillFolders() {
         folderSel.innerHTML = '';
         folderSel.appendChild(h('option', { value: '', text: 'Alle Ordner' }));
         folders().forEach(function (f) { folderSel.appendChild(h('option', { value: f, text: f === 'files' ? '/ (Bilder)' : '/ ' + f.slice(6), selected: f === folder })); });
      }
      function visible() {
         return images.filter(function (im) {
            var dir = im.file.slice(0, im.file.lastIndexOf('/'));
            return (!folder || dir === folder) && (!filter || im.file.toLowerCase().indexOf(filter) >= 0);
         });
      }
      function fill() {
         grid.innerHTML = '';
         var vis = visible();
         if (!vis.length) grid.appendChild(h('p', { class: 'mse_hint', text: images.length ? 'Keine passenden Bilder.' : 'Im Ordner „files“ sind noch keine Bilder.' }));
         vis.forEach(function (im) {
            var inSeries = series.images.some(function (x) { return x.file === im.file; });
            var tile = h('button', { type: 'button', class: 'mse_tile' + (selected.indexOf(im.file) >= 0 ? ' sel' : ''), title: im.file,
               onclick: function () {
                  var k = selected.indexOf(im.file);
                  if (k >= 0) selected.splice(k, 1); else selected.push(im.file);
                  tile.classList.toggle('sel', k < 0); count();
               } }, [h('img', { src: im.thumb, alt: '', loading: 'lazy' }), h('span', { text: shortName(im.file) }),
                     inSeries ? h('em', { text: 'schon in der Serie' }) : null]);
            grid.appendChild(tile);
         });
      }
      function count() { countBtn.textContent = selected.length ? selected.length + ' hinzufügen' : 'Hinzufügen'; countBtn.disabled = !selected.length; }
      function close() { dlg.close(); dlg.remove(); }

      var upload = null;
      if (D.canUpload) {
         var target = h('select');
         var newDir = h('input', { type: 'text', placeholder: 'oder neuer Unterordner' });
         var prog = h('span', { class: 'mse_hint' });
         var fileIn = h('input', { type: 'file', multiple: true, accept: 'image/*', style: 'display:none', onchange: function () {
            var files = Array.prototype.slice.call(this.files);
            if (!files.length) return;
            var dir = newDir.value.trim().replace(/[\/\\]+/g, '-');
            var sub = dir ? (target.value + '/' + dir) : target.value;
            var fd = new FormData();
            fd.append('lang', D.lang); fd.append('docdir', D.docdir); fd.append('subdir', sub);
            fd.append('back', imagesUrl());   // the upload answers with a redirect to the new image list
            files.forEach(function (f) { fd.append('the_file', f, f.name); });
            prog.textContent = files.length + ' Datei(en) werden hochgeladen …';
            fetch('/node/files/upload', { method: 'POST', body: fd, credentials: 'same-origin' })
               .then(function (r) { return r.json(); })
               .then(function (d) {
                  if (d.Result !== 'OK') throw new Error(d.Message || 'Upload fehlgeschlagen');
                  images = d.Records;
                  files.forEach(function (f) {
                     var p = sub + '/' + f.name;
                     if (thumbOf(p) && selected.indexOf(p) < 0) selected.push(p);
                  });
                  prog.textContent = 'Hochgeladen; die neuen Bilder sind ausgewählt.';
                  folder = sub; newDir.value = ''; fillFolders(); fill(); count(); render();
               })
               .catch(function (e) { prog.textContent = 'Fehler: ' + e; });
            this.value = '';
         } });
         function fillTargets() {
            target.innerHTML = '';
            folders().forEach(function (f) { target.appendChild(h('option', { value: f, text: f === 'files' ? '/ (Bilder)' : '/ ' + f.slice(6) })); });
         }
         fillTargets();
         upload = h('div', { class: 'mse_upload' }, [h('strong', { text: 'Hochladen nach ' }), target, newDir,
            h('button', { type: 'button', class: 'btn', text: 'Dateien wählen …', onclick: function () { fileIn.click(); } }), fileIn, prog]);
      }

      fillFolders();
      dlg.appendChild(h('h3', { text: 'Bilder für „' + series.name + '“' }));
      dlg.appendChild(h('div', { class: 'mse_pbar' }, [folderSel,
         h('input', { type: 'search', placeholder: 'Suchen …', oninput: function () { filter = this.value.toLowerCase(); fill(); } }),
         h('button', { type: 'button', class: 'btn', text: 'Alle sichtbaren auswählen', onclick: function () {
            visible().forEach(function (im) { if (selected.indexOf(im.file) < 0) selected.push(im.file); }); fill(); count();
         } })]));
      if (upload) dlg.appendChild(upload);
      dlg.appendChild(grid);
      dlg.appendChild(h('div', { class: 'mse_pfoot' }, [countBtn, h('button', { type: 'button', class: 'btn', text: 'Abbrechen', onclick: close })]));
      document.body.appendChild(dlg);
      fill(); count();
      dlg.showModal();
   }

   render();
})();
