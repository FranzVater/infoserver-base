/*
   MULTISHOW ENGINE
   ================
   Full-screen slideshow with several image tracks. Started by the page that
   #[MultiShow]# renders:  MultiShow.start(cfg)  and  MultiShow.watch(url, version)

   cfg (show.json, see lib/multishow.js):
     clockperiod     ms per tick
     changeovertime  ticks an image stays (default for everything)
     tracks[]        { series, startnumber, tickdelay, showcaption, fade, changeovertime }
     series[]        { name, changeovertime, images: [{ file, text, changeovertime }] }

   Standing time of an image: image > series > track > global changeovertime.
   Expects per track i (1-based): #track<i>_img (front), #track<i>_img2 (back), #track<i>_html (caption).

   Crossfade (see multishow.css): the back image gets the new picture, the front one
   fades out, takes the new picture and fades in again. FADE_MS must equal the CSS transition.
*/
var MultiShow = (function () {
   var FADE_MS = 1000;

   function preload(file) { var img = new Image(); img.src = file; }

   function dwell(cfg, track, series, image) {
      return (image && image.changeovertime) || series.changeovertime || track.changeovertime || cfg.changeovertime || 8;
   }

   function start(cfg) {
      var tick = 0, state = [];

      cfg.tracks.forEach(function (t, i) {
         var s = cfg.series[t.series];
         var el = {
            front: document.getElementById('track' + (i + 1) + '_img'),
            back:  document.getElementById('track' + (i + 1) + '_img2'),
            text:  document.getElementById('track' + (i + 1) + '_html'),
         };
         if (!s || !s.images.length || !el.front) { state.push(null); return; }
         var n = t.startnumber % s.images.length;
         state.push({ t: t, s: s, el: el, index: n, next: t.tickdelay + dwell(cfg, t, s, s.images[n]) });
         show(state[i], n, false);
      });

      function caption(st, image) {
         if (!st.el.text) return;
         var txt = st.t.showcaption ? (image.text || '') : '';
         st.el.text.textContent = txt;
         st.el.text.style.display = txt ? '' : 'none';
      }

      function show(st, n, fade) {
         var image = st.s.images[n];
         if (fade) {
            st.el.back.src = image.file;                 // 1. new image behind
            st.el.front.classList.add('fade-out');       // 2. fade out the front image
            setTimeout(function () {
               st.el.front.src = image.file;             // 3. front takes the new image
               requestAnimationFrame(function () {       // 4. after the src change is processed: fade in
                  st.el.front.classList.remove('fade-out');
               });
            }, FADE_MS);
         } else {
            st.el.front.src = image.file;
            st.el.back.src  = image.file;
         }
         caption(st, image);
         preload(st.s.images[(n + 1) % st.s.images.length].file);   // has until the next change to load
      }

      setInterval(function () {
         tick++;
         state.forEach(function (st) {
            if (!st || tick < st.next) return;
            st.index = (st.index + 1) % st.s.images.length;
            show(st, st.index, st.t.fade);
            st.next = tick + dwell(cfg, st.t, st.s, st.s.images[st.index]);
         });
      }, cfg.clockperiod || 1000);
   }

   // Reload the page when the configuration was saved (polls the version)
   function watch(url, version, everyMs) {
      setInterval(function () {
         fetch(url, { cache: 'no-store', credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (d) {
               if (d && d.Result === 'OK' && d.Records && d.Records.version && d.Records.version !== version) location.reload();
            })
            .catch(function () { /* server briefly away: try again next time */ });
      }, everyMs || 60000);
   }

   return { start: start, watch: watch };
})();
