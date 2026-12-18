/*
  Starfish homepage prototype — small page behaviours.
  Each block is independent and attribute-driven so it can move into Webflow custom code as-is.
*/
(function () {
  var REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Count-up numbers ----------
     <span data-count="3000" data-suffix="">0</span> */
  function countUp(el) {
    var to = +el.dataset.count, suf = el.dataset.suffix || "", dur = 1600, t0 = null, fmt = el.hasAttribute("data-plain") ? String : function (n) { return n.toLocaleString("en-US"); };
    if (REDUCED) { el.textContent = fmt(to) + suf; return; }
    function step(t) {
      if (!t0) t0 = t; var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 4);
      el.textContent = fmt(Math.round(to * e)) + (k === 1 ? suf : "");
      if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  /* ---------- Plain fade + count-up for non-text blocks ([data-reveal], e.g. the stat counters).
     Headlines, body copy and media use the dither engine (js/dither.js). ---------- */
  function reveals() {
    var els = document.querySelectorAll("[data-reveal]");
    if (REDUCED) { els.forEach(function (e) { e.classList.add("is-in"); }); return; }
    // in when 20% of it is on screen above the bottom 8% of the viewport
    inView(els, .2, .08, function (t) {
      framed(t, function () {
        t.classList.add("is-in");
        t.querySelectorAll("[data-count]").forEach(countUp);
        if (t.matches("[data-count]")) countUp(t);
      });
    });
  }

  /* ---------- inView(els, ratio, bottom, fn): calls fn(el) once, when `ratio` of el's height is on screen above
     the bottom `bottom` fraction of the viewport. Measured with getBoundingClientRect on scroll / resize (an
     IntersectionObserver only prompts a re-measure for layout changes): rootMargin is ignored when the page runs in a
     cross-origin iframe (the Webflow Designer), so it can't be used for timing. ---------- */
  function inView(els, ratio, bottom, fn) {
    var left = [].slice.call(els), ticking = false, io;
    if (!left.length) return;
    function scan() {
      ticking = false;
      var lim = innerHeight * (1 - bottom), vw = innerWidth;
      left = left.filter(function (el) {
        var r = el.getBoundingClientRect(); if (!r.width && !r.height) return true;
        var vis = Math.min(r.bottom, lim) - Math.max(r.top, 0);
        if (vis > 0 && r.right > 0 && r.left < vw && vis >= r.height * ratio) { io && io.unobserve(el); fn(el); return false; }
        return true;
      });
      if (!left.length) { removeEventListener("scroll", poke); removeEventListener("resize", poke); io && io.disconnect(); }
    }
    function poke() { if (!ticking) { ticking = true; requestAnimationFrame(scan); } }
    addEventListener("scroll", poke, { passive: true }); addEventListener("resize", poke);
    if (window.IntersectionObserver) { io = new IntersectionObserver(poke, { threshold: [0, ratio, 1] }); left.forEach(function (e) { io.observe(e); }); }
    poke();
  }

  /* ---------- Capability carousel ----------
     [data-carousel] > [data-slide]* ; [data-prev] [data-next] [data-index] ; [data-tag="n"] in the diagram */
  function carousel(root) {
    var slides = root.querySelectorAll("[data-slide]"), tags = root.querySelectorAll("[data-tag]"),
        idx = root.querySelector("[data-index]"), i = 0, timer, shown = false;
    function show(n) {
      i = (n + slides.length) % slides.length;
      slides.forEach(function (s, k) { s.classList.toggle("is-active", k === i); s.setAttribute("aria-hidden", k !== i); });
      tags.forEach(function (t) { t.classList.toggle("is-active", +t.dataset.tag === i); });
      root.style.setProperty("--orbit-rot", (i * -120) + "deg");
      if (idx) idx.textContent = String(i + 1).padStart(2, "0");
      root.dispatchEvent(new CustomEvent("carousel:show", { detail: { index: i, first: !shown } })); shown = true;
    }
    root.querySelector("[data-prev]").addEventListener("click", function () { show(i - 1); restart(); });
    root.querySelector("[data-next]").addEventListener("click", function () { show(i + 1); restart(); });
    tags.forEach(function (t) { t.addEventListener("click", function () { show(+t.dataset.tag); restart(); }); });
    /* clips: [data-clip] in the stage, one per slide. Each plays once, then the carousel moves on; while the pointer
       is over the card the current clip loops instead. A new clip comes in over the last: a Dither no-cover flip when the
       clip has data-dither, otherwise a CSS cross-fade (data-duration ms, default 900) after which the last clip is let go. */
    var clips = [].slice.call(root.querySelectorAll("[data-clip]")), card = root.querySelector("[data-hold]"),
        bars = root.querySelectorAll("[data-progress]"), live = false, onScreen = true, hold = false, raf = 0, fadeT = 0, fadeOff = null;
    clips.forEach(function (c) { if (c.dataset.duration) c.style.setProperty("--clip-fade", (+c.dataset.duration || 900) + "ms"); });
    function vid(k) { return clips[k] && clips[k].querySelector("video"); }
    function tick() {
      raf = 0; var v = vid(i); if (!v) return;
      var p = v.duration ? Math.min(1, v.currentTime / v.duration) : 0;
      bars.forEach(function (b) { if (+b.dataset.tag === i) b.style.setProperty("--p", p.toFixed(4)); });
      if (!v.paused) raf = requestAnimationFrame(tick);
    }
    function play() {
      var v = vid(i); if (!v || !live) return;
      if (!onScreen || REDUCED) { v.pause(); return; }
      var pr = v.play(); pr && pr.catch(function () {});
      if (!raf) raf = requestAnimationFrame(tick);
      var nx = vid((i + 1) % clips.length); if (nx && nx.preload === "none") nx.preload = "auto";   // warm the next clip
    }
    function swap(e) {
      if (!clips.length) return;
      var k = e.detail.index, prev = root.querySelector("[data-clip].is-on");
      clips.forEach(function (c, n) { var v = vid(n); if (n !== k && v) v.pause(); });
      var c = clips[k], v = vid(k); if (v.preload === "none") v.preload = "auto";
      try { v.currentTime = 0; } catch (x) {}
      if (prev === c || e.detail.first) { clips.forEach(function (o) { o.classList.toggle("is-on", o === c); o.classList.remove("is-prev"); }); play(); return; }
      clearTimeout(fadeT); if (fadeOff) fadeOff();
      clips.forEach(function (o) { o.classList.toggle("is-prev", o === prev); o.classList.toggle("is-on", o === c); });
      if (c.hasAttribute("data-dither")) {
        if (window.Dither && !REDUCED && c.__dither) { v.style.clipPath = "inset(-30% 100% -30% -2px)"; Dither.replay(c); }
      } else {
        /* let the last clip go once the new one is fully in (it drops out instantly underneath); the timeout covers a
           transition that never runs (reduced motion, hidden tab) */
        var te = function (ev) { if (ev.target === c && ev.propertyName === "opacity") done(); },
            done = function () { fadeOff(); clips.forEach(function (o) { o.classList.remove("is-prev"); }); };
        fadeOff = function () { clearTimeout(fadeT); c.removeEventListener("transitionend", te); fadeOff = null; };
        c.addEventListener("transitionend", te);
        fadeT = setTimeout(done, REDUCED ? 0 : (+c.dataset.duration || 900) + 1500);
      }
      play();
    }
    root.addEventListener("carousel:show", swap);
    clips.forEach(function (c, n) {
      c.addEventListener("dither:revealed", function () { clips.forEach(function (o) { o.classList.remove("is-prev"); }); });
      vid(n).addEventListener("ended", function () {
        if (n !== i) return;
        if (hold) { vid(n).currentTime = 0; play(); } else show(i + 1);
      });
    });
    if (card) { card.addEventListener("mouseenter", function () { hold = true; }); card.addEventListener("mouseleave", function () { hold = false; }); }
    if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { onScreen = es[0].isIntersecting; play(); }).observe(root);
    function restart() {
      clearInterval(timer);
      if (clips.length) { play(); return; }                // clip-driven: "ended" advances
      if (!REDUCED) timer = setInterval(function () { show(i + 1); }, 6000);
    }
    show(0);
    if (window.Dither && Dither.whenFramed) Dither.whenFramed(root, function () { live = true; restart(); }); else { live = true; restart(); }
  }

  /* ---------- Open: adds .is-open once.
     [data-open]                 when 35% visible
     [data-open="from:#id"]      data-open-delay ms after #id starts (dither sequence step)
     Announces itself to the dither engine: dither:start when it opens, dither:revealed when the transition ends,
     so later steps can chain with data-trigger="from:#this" / "after:#this". ---------- */
  function opens() {
    var els = document.querySelectorAll("[data-open]");
    function open(el) {
      if (el.classList.contains("is-open")) return;
      el.classList.add("is-open");
      el.dispatchEvent(new CustomEvent("dither:start", { detail: { t0: performance.now() } }));
      var done = false, fin = function () { if (done) return; done = true; el.dispatchEvent(new CustomEvent("dither:revealed")); };
      el.addEventListener("transitionend", function te(e) { if (e.target === el) { el.removeEventListener("transitionend", te); fin(); } });
      setTimeout(fin, REDUCED ? 0 : 1200);
    }
    els.forEach(function (el) {
      var v = el.getAttribute("data-open") || "";
      if (REDUCED) { open(el); return; }
      if (v.indexOf("from:") === 0) {
        var prev = document.querySelector(v.slice(5));
        if (!prev) { open(el); return; }
        prev.addEventListener("dither:start", function (e) {
          if (e.target !== prev) return;
          var t0 = e.detail && e.detail.t0 || performance.now();
          setTimeout(function () { open(el); }, Math.max(0, t0 - performance.now()) + (+el.dataset.openDelay || 0));
        });
        return;
      }
      if (v.indexOf("after:") === 0) {
        var src = document.querySelector(v.slice(6));
        if (!src) { open(el); return; }
        src.addEventListener("dither:revealed", function ar(e) {
          if (e.target !== src) return;
          src.removeEventListener("dither:revealed", ar);
          setTimeout(function () { open(el); }, +el.dataset.openDelay || 0);
        });
        return;
      }
      if (!window.IntersectionObserver) { open(el); return; }
      var io = new IntersectionObserver(function (en) {
        en.forEach(function (e) { if (e.isIntersecting) { var t = e.target; io.unobserve(t); framed(t, function () { open(t); }); } });
      }, { threshold: .35 });
      io.observe(el);
    });
  }

  /* ---------- Background video: [data-autopause] plays only while on screen (saves battery and decode work).
     Reduced motion: no playback; holds a representative frame (data-still, seconds; default 12). ---------- */
  function videos() {
    document.querySelectorAll("video[data-autopause]").forEach(function (v) {
      if (REDUCED) { v.removeAttribute("autoplay"); v.pause(); var still = +(v.dataset.still || 12);
        var seek = function () { v.currentTime = still; }; v.readyState >= 1 ? seek() : v.addEventListener("loadedmetadata", seek, { once: true }); return; }
      // data-start: first play begins at this second (e.g. skip a black intro so the reveal uncovers a real frame)
      var ready = !v.dataset.start, inView = true;
      function play() { var p = v.play(); p && p.catch && p.catch(function () {}); }
      if (!ready) {
        var seek = function () { v.addEventListener("seeked", function () { ready = true; if (inView) play(); }, { once: true }); v.currentTime = +v.dataset.start; };
        v.readyState >= 1 ? seek() : v.addEventListener("loadedmetadata", seek, { once: true });
      } else play();
      if (!window.IntersectionObserver) return;
      new IntersectionObserver(function (en) {
        inView = en[0].isIntersecting;
        if (inView) { if (ready) play(); } else v.pause();
      }, { threshold: .05 }).observe(v);
    });
  }

  /* ---------- Hero intro ([data-intro], with a [data-intro-frame] inside): crosshairs ([data-intro-xh]) split from
     the centre (vertical, then horizontal) opening a frame onto the page; then announces dither:revealed on the intro
     so the video mask starts (hero-bg data-wait="#<intro id>").
     The nav (html.nav-wait) slides down when the element named by its data-nav="from:#id" starts (the glass panel).
     Skipped for reduced motion or when the page loads scrolled down. ---------- */
  function navCue() {
    var nav = document.querySelector("[data-nav]"), v = nav && nav.getAttribute("data-nav") || "";
    return v.indexOf("from:") === 0 ? document.querySelector(v.slice(5)) : null;
  }
  function intro() {
    var root = document.documentElement, el = document.querySelector("[data-intro]");
    var navIn = function () { root.classList.remove("nav-wait"); };
    if (!el) { navIn(); return; }
    var done = function () { el.__revealed = true; el.dispatchEvent(new CustomEvent("dither:revealed")); };
    var panel = navCue();
    if (panel) panel.addEventListener("dither:start", function (e) { if (e.target === panel) navIn(); });
    addEventListener("scroll", function sc() { if (scrollY > 80) { navIn(); removeEventListener("scroll", sc); } }, { passive: true });
    setTimeout(navIn, 9000);                                   // safety net
    if (REDUCED || scrollY > 80) { root.classList.remove("intro-pending"); el.remove(); navIn(); done(); return; }
    var frame = el.querySelector("[data-intro-frame]"), xs = [].slice.call(document.querySelectorAll("[data-intro-xh]"));
    // each crosshair rides one corner of the frame: work out which corner from its resting position
    var homes = xs.map(function (x) { var b = x.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    var follow = true;
    (function stick() {
      if (!follow) return;                                   // intro over: never touch the crosshairs again
      var r = frame.getBoundingClientRect(), cx = innerWidth / 2, cy = innerHeight / 2;
      xs.forEach(function (x, i) {
        var h = homes[i], tx = h.x < cx ? r.left : r.right, ty = h.y < cy ? r.top : r.bottom;
        x.style.transform = "translate(" + (tx - h.x).toFixed(1) + "px," + (ty - h.y).toFixed(1) + "px)";
      });
      requestAnimationFrame(stick);
    })();
    root.classList.add("intro-on"); root.classList.remove("intro-pending");
    requestAnimationFrame(function () { requestAnimationFrame(function () { root.classList.add("intro-shown"); }); });
    setTimeout(function () { el.classList.add("is-v"); }, 350);                 // 1. open vertically
    setTimeout(function () { el.classList.add("is-h"); }, 350 + 650 + 120);    // 2. open horizontally
    setTimeout(function () {                                                    // 3. hand over to the video mask
      el.classList.add("is-done"); done();
      setTimeout(function () { follow = false; xs.forEach(function (x) { x.style.transform = ""; }); root.classList.remove("intro-on", "intro-shown"); el.remove(); }, 600);
    }, 350 + 650 + 120 + 780);
  }

  /* ---------- Section frames: below the hero, each [data-frame] section is held behind a curtain until its top
     passes 75% down the screen or scrolling pauses with it showing (plus a 180 ms beat; measured on scroll), then a vertical line with crosshairs at its ends appears at the centre of the part on screen and
     opens horizontally to the page's grid lines (0.6 s). Then the curtain fades and the section announces
     "frame:open"; its effects (dither reveals, strips, counters, carousel panel, globe, tessellation) wait for that
     via Dither.whenFramed. Sections already in or above view at load, and reduced motion, skip the frame. ---------- */
  function framed(el, fn) { window.Dither && Dither.whenFramed ? Dither.whenFramed(el, fn) : fn(); }
  function sectionFrames() {
    if (REDUCED) return;
    // Measured on scroll, not with an IntersectionObserver rootMargin: browsers ignore rootMargin when the page runs
    // inside a cross-origin frame (as in the claude.ai viewer), which made sections trigger as soon as they appeared.
    var pending = [], ticking = false, idleT = 0;
    function scan(idle) {
      ticking = false; pending = pending.filter(function (f) { return !f(idle === true); });
      if (!pending.length) { removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll); clearTimeout(idleT); }
    }
    // once scrolling stops for a moment, any section showing at the bottom plays too (no curtained band left on screen)
    function onScroll() {
      if (!ticking) { ticking = true; requestAnimationFrame(scan); }
      clearTimeout(idleT); idleT = setTimeout(function () { scan(true); }, 450);
    }
    document.querySelectorAll("[data-frame]").forEach(function (sec) {
      if (sec.getBoundingClientRect().top < innerHeight * .5) return;      // already on screen at load
      sec.__framePending = true;
      var ov = document.createElement("div"); ov.className = "sframe"; ov.setAttribute("aria-hidden", "true");
      ov.innerHTML = '<div class="sframe__box"><i class="xh"></i><i class="xh"></i><i class="xh"></i><i class="xh"></i></div>';
      sec.appendChild(ov);
      var box = ov.firstChild, inset = parseFloat(getComputedStyle(document.documentElement).fontSize) * 1.5;
      // starts once the section's top passes 75% down the screen, once scrolling pauses with the section showing at the
      // bottom (8%+ of the screen), or once a short section is fully on screen (so the
      // last sections still play when the page can't scroll them that far), then a short beat before the line shows.
      // If the hero intro is still covering the screen, it waits for the intro to finish (else the frame plays unseen).
      pending.push(function check(idle) {
        var r = sec.getBoundingClientRect(), vh = innerHeight;
        if (r.bottom <= 0 || r.top >= vh) return false;                       // not on screen
        if (!(r.top <= vh * .75 || (r.top >= 0 && r.bottom <= vh) || (idle && vh - r.top >= vh * .08))) return false;
        var intro = document.querySelector("[data-intro]");
        if (intro && !intro.__revealed) intro.addEventListener("dither:revealed", function () { setTimeout(play, 700); }, { once: true });
        else setTimeout(play, 180);
        return true;
      });
      function play() {
        // frame the part of the section that's on screen (kept clear of the section edges so the crosshairs show)
        var b = sec.getBoundingClientRect(), top = Math.max(0, -b.top) + inset, bot = Math.min(b.height, innerHeight - b.top) - inset;
        if (bot - top < 80) { top = inset; bot = Math.min(b.height, innerHeight) - inset; }
        box.style.top = top + "px"; box.style.height = Math.max(0, bot - top) + "px";
        ov.classList.add("is-armed");                                        // line + crosshairs at the centre
        setTimeout(function () { ov.classList.add("is-open"); }, 120);      // open horizontally
        setTimeout(function () {                                             // curtain fades, section plays
          ov.classList.add("is-done"); sec.__frameOpen = true; sec.dispatchEvent(new CustomEvent("frame:open"));
          setTimeout(function () { ov.remove(); }, 450);
        }, 120 + 600);
      }
    });
    if (pending.length) { addEventListener("scroll", onScroll, { passive: true }); addEventListener("resize", onScroll); onScroll(); }
  }

  /* ---------- Menu overlay. [data-menu-toggle] opens [data-menu]: a centre line with grey crosshairs opens horizontally
     (like the section frames), the rows flip in one after another, the contact block fades in, a quiet data
     stream runs in the bottom-left corner. Closes with the close icon, Escape, picking a row, or a click on the
     backdrop lines. Focus moves into the menu and is kept there while open; it returns to the menu icon.
     Future state: ?vehicles shows "Vehicles" as an expandable group in place of the Otter row; a script can switch it
     with a "menu:future" event on [data-menu] (detail: true / false). ---------- */
  function menu() {
    var m = document.querySelector("[data-menu]"), btn = document.querySelector("[data-menu-toggle]"); if (!m || !btn) return;
    var root = document.documentElement, open = false, busy = 0;
    // future state: "Vehicles" group in place of the Otter row. On with ?vehicles, or a "menu:future" event.
    var g = m.querySelector("[data-menu-future]"), otterLi = m.querySelector("[data-menu-present]");
    g && g.querySelector("button").addEventListener("click", function () {
      var on = g.classList.toggle("is-expanded"); this.setAttribute("aria-expanded", on);
    });
    // items of the menu not hidden by the present / future switch
    function shown(sel) { return [].filter.call(m.querySelectorAll(sel), function (el) { return !el.closest("li[hidden]"); }); }
    function renumber() {
      shown("[data-menu-num]").forEach(function (el, i) { el.textContent = (i < 9 ? "0" : "") + (i + 1); });
    }
    function setFuture(on) {
      if (!g) { renumber(); return; }
      g.hidden = !on; if (otterLi) otterLi.hidden = on;
      if (!on) { g.classList.remove("is-expanded"); g.querySelector("button").setAttribute("aria-expanded", "false"); }
      renumber();
    }
    setFuture(/[?&]vehicles\b/.test(location.search));
    m.addEventListener("menu:future", function (e) {
      if (!g) return;
      setFuture(!!e.detail);
      var row = g.hidden ? otterLi : g, t = row && row.querySelector("[data-menu-title]");
      if (t && t.__dither) { t.__dither.resize(); Dither.replay(t); }
    });
    function focusables() { return [].filter.call(m.querySelectorAll("a[href],button"), function (el) { return el.offsetParent !== null; }); }
    function show() {
      if (open) return; open = true; clearTimeout(busy);
      m.hidden = false; m.classList.remove("is-closing");
      root.classList.add("menu-open"); root.classList.remove("nav-wait");
      btn.setAttribute("aria-expanded", "true"); btn.setAttribute("aria-label", "Close menu");
      void m.offsetWidth;                                         // start from the closed state
      m.classList.add("is-open");
      requestAnimationFrame(function () { m.classList.add("is-shown"); });
      // rows flip in once the panel is mostly open, one after another
      var rows = shown("[data-menu-title]");
      [].forEach.call(rows, function (t) { if (!REDUCED) t.style.visibility = "hidden"; });   // shown when its flip starts
      [].forEach.call(rows, function (t, i) {
        setTimeout(function () {
          if (!open || !t.__dither) return;
          t.__dither.resize(); Dither.replay(t);
        }, REDUCED ? 0 : 260 + i * 70);
      });
      // label strips replay, data streams start
      var strips = m.querySelectorAll('[data-dither="glyph"]'), fields = m.querySelectorAll('[data-dither="field"]');
      setTimeout(function () {
        [].forEach.call(strips, function (strip) { if (strip.__dither) { strip.__dither.resize(); Dither.replay(strip); } });
        [].forEach.call(fields, function (bg) { if (bg.__dither) { bg.__dither.resize(); bg.__dither.active = true; Dither.kick && Dither.kick(); } });
      }, REDUCED ? 0 : 300);
      setTimeout(function () { var f = focusables(); (f[0] || btn).focus({ preventScroll: true }); }, REDUCED ? 0 : 350);
    }
    function hide(nextHash) {
      if (!open) return; open = false;
      btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-label", "Open menu");
      m.classList.add("is-closing"); m.classList.remove("is-open", "is-shown");
      busy = setTimeout(function () {
        m.hidden = true; m.classList.remove("is-closing"); root.classList.remove("menu-open");
        if (nextHash) { var t = document.querySelector(nextHash); if (t) t.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth" }); }
      }, REDUCED ? 0 : 460);
      btn.focus({ preventScroll: true });
    }
    btn.addEventListener("click", function () { open ? hide() : show(); });
    m.addEventListener("click", function (e) {
      var a = e.target.closest("[data-menu-close]");
      if (a) { e.preventDefault(); hide(a.getAttribute("href")); }
    });
    document.addEventListener("keydown", function (e) {
      if (!open) return;
      if (e.key === "Escape") { e.preventDefault(); hide(); return; }
      if (e.key === "Tab") {                                       // keep focus inside the menu (plus the close icon)
        var f = [btn].concat(focusables()), i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    });
  }

  /* ---------- Link hovers.
     Top nav (data-navfx="frame"): four orange corner ticks open out from the centre around the word, the same
     motion as the section frames.
     Menu rows (data-navfx="decode", title in [data-menu-title]): the title "decodes": letters scramble through random characters in orange, then lock in left ->
     right (~350 ms). Each letter keeps its own width, so the word never shifts. Works with the menu's flip reveal
     (it splits the text inside the reveal's wrapper).
     Mouse and keyboard focus only; reduced motion skips the scramble. ---------- */
  // scramble pools matched to the letter's case, without the extra-wide glyphs (M, W, m, w) so nothing overlaps
  var POOL = { u: "ABCDEFGHIJKLNOPQRSTUVXYZ", l: "abcdefghijklnopqrstuvxyz", d: "0123456789", s: "#%&$*+=/" };
  function decoder(box) {
    var text = box.textContent, cells = [], timers = [];
    box.textContent = "";
    text.split("").forEach(function (ch) {
      if (ch === " ") { box.appendChild(document.createTextNode(" ")); return; }
      var c = document.createElement("span"); c.className = "nfx-c"; c.textContent = ch; box.appendChild(c); cells.push({ el: c, ch: ch });
    });
    function fix() {   // measured when shown (the menu is hidden at load), so each letter keeps its natural width
      cells.forEach(function (c) { c.el.style.width = ""; });
      cells.forEach(function (c) { c.el.style.width = c.el.getBoundingClientRect().width + "px"; });
    }
    function off() { timers.forEach(clearTimeout); timers = []; cells.forEach(function (c) { c.el.textContent = c.ch; c.el.classList.remove("is-run"); }); }
    function on() {
      if (REDUCED) return;
      off(); fix();
      cells.forEach(function (c, i) {
        var P = /[A-Z]/.test(c.ch) ? POOL.u : /[a-z]/.test(c.ch) ? POOL.l : /[0-9]/.test(c.ch) ? POOL.d : POOL.s;
        var n = 3 + (Math.random() * 3 | 0), start = i * 35;
        for (var f = 0; f < n; f++) timers.push(setTimeout(function () { c.el.classList.add("is-run"); c.el.textContent = P[Math.random() * P.length | 0]; }, start + f * 40));
        timers.push(setTimeout(function () { c.el.textContent = c.ch; c.el.classList.remove("is-run"); }, start + n * 40));
      });
    }
    return { on: on, off: off };
  }
  function hoverable(el, on, off) {
    el.addEventListener("pointerenter", function (e) { if (e.pointerType !== "touch") on(); });
    el.addEventListener("pointerleave", off);
    el.addEventListener("focus", function () { var kb = true; try { kb = el.matches(":focus-visible"); } catch (x) {} if (kb) on(); });
    el.addEventListener("blur", off);
  }
  function navFx() {
    document.querySelectorAll('[data-navfx="frame"]').forEach(function (a) {
      var fr = document.createElement("span"); fr.className = "nfx-fr"; fr.setAttribute("aria-hidden", "true");
      fr.innerHTML = "<i></i><i></i><i></i><i></i>"; a.appendChild(fr);
      hoverable(a, function () { a.classList.add("is-hot"); }, function () { a.classList.remove("is-hot"); });
    });
    document.querySelectorAll('[data-navfx="decode"]').forEach(function (row) {
      var t = row.querySelector("[data-menu-title]") || row;
      // the menu's flip reveal wraps the title text in a span; decode inside it so the two don't fight
      var box = t.querySelector(":scope > span:not(canvas)") || t;
      row.setAttribute("aria-label", t.textContent.trim());
      var d = decoder(box);
      hoverable(row, d.on, d.off);
    });
  }

  /* ---------- Nav glass outline as ONE path, drawn to the exact pixel size (rebuilt on resize).
     Strip across the top, concave joints, centred tab with rounded bottom corners. Replaces the layered CSS mask
     (kept as the no-JS fallback), whose separately rounded layers could leave a hairline at a join. ---------- */
  function navShape() {
    var bg = document.querySelector("[data-nav-shape]"); if (!bg) return;
    function build() {
      var b = bg.getBoundingClientRect(); if (!b.width) return;
      var rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      var W = b.width, H = b.height, s = .3125 * rem, r = 1 * rem, hw = 25.8125 * rem, cx = W / 2;
      var f = function (n) { return +n.toFixed(2); };
      var d = "M0 0H" + f(W) + "V" + f(s) +
        "H" + f(cx + hw + r) + "A" + f(r) + " " + f(r) + " 0 0 0 " + f(cx + hw) + " " + f(s + r) +   // right joint (concave)
        "V" + f(H - r) + "A" + f(r) + " " + f(r) + " 0 0 1 " + f(cx + hw - r) + " " + f(H) +          // bottom-right corner
        "H" + f(cx - hw + r) + "A" + f(r) + " " + f(r) + " 0 0 1 " + f(cx - hw) + " " + f(H - r) +    // bottom-left corner
        "V" + f(s + r) + "A" + f(r) + " " + f(r) + " 0 0 0 " + f(cx - hw - r) + " " + f(s) +          // left joint (concave)
        "H0Z";
      var svg = "<svg xmlns='http://www.w3.org/2000/svg' width='" + f(W) + "' height='" + f(H) + "' viewBox='0 0 " + f(W) + " " + f(H) + "'><path d='" + d + "'/></svg>";
      var url = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
      ["webkitMask", "mask"].forEach(function (k) { bg.style[k] = url + " 0 0/100% 100% no-repeat"; });
    }
    build();
    if (window.ResizeObserver) new ResizeObserver(build).observe(bg); else addEventListener("resize", build);
  }

  /* ---------- Hero centre line ([data-line="from:#id"] on the hero; parts [data-line-rule], [data-line-xh]): hidden
     until #id (the headline) starts, then draws out from the centre ---------- */
  function heroLine() {
    var hero = document.querySelector("[data-line]"), v = hero && hero.getAttribute("data-line") || "";
    var h = v.indexOf("from:") === 0 && document.querySelector(v.slice(5));
    if (!hero || !h || REDUCED) return;
    hero.classList.add("line-wait");
    var show = function () { hero.classList.remove("line-wait"); };
    h.addEventListener("dither:start", function (e) { if (e.target === h) show(); });
    setTimeout(show, 9000);                                   // safety net
  }

  /* ---------- Split-flap text: [data-flapboard="from:#id"] data-delay ms after #id starts.
     Each letter cycles random characters of its own kind (upper / lower / digit), slowing before it lands,
     letters starting one after another. Announces dither:start so data-fade-with followers fade in with it. ---------- */
  function flapboards() {
    var POOL = { u: "ABCDEFGHIJKLMNOPQRSTUVWXYZ", l: "abcdefghijklmnopqrstuvwxyz", d: "0123456789", s: "#%&@$*+=-/" };
    document.querySelectorAll("[data-flapboard]").forEach(function (el) {
      var text = el.textContent, cells = [];
      el.textContent = "";
      text.split(/(\s+)/).forEach(function (part) {
        if (!part) return;
        if (/^\s+$/.test(part)) { el.appendChild(document.createTextNode(part)); return; }
        var w = document.createElement("span"); w.className = "fb-w";
        for (var j = 0; j < part.length; j++) {
          var ch = part[j], c = document.createElement("span"); c.className = "fb-c"; c.textContent = ch;
          cells.push({ el: c, ch: ch, pool: /[A-Z]/.test(ch) ? POOL.u : /[a-z]/.test(ch) ? POOL.l : /[0-9]/.test(ch) ? POOL.d : POOL.s });
          w.appendChild(c);
        }
        el.appendChild(w);
      });
      if (REDUCED) return;
      cells.forEach(function (c) { c.el.classList.add("is-run"); c.el.setAttribute("data-g", ""); });
      function run() {
        el.dispatchEvent(new CustomEvent("dither:start", { detail: { t0: performance.now(), inst: { dir: "y", dur: 600 } } }));
        var t0 = performance.now();
        cells.forEach(function (c, i) {
          var t = i * 55, times = [], n = 7 + ((Math.random() * 5) | 0);
          for (var f = 0; f < n; f++) { times.push(t); t += 45 * (.7 + Math.pow(f / (n - 1), 2) * 1.8); }
          c.times = times; c.end = t; c.f = -1;
        });
        (function tick() {
          var now = performance.now() - t0, left = 0;
          cells.forEach(function (c) {
            if (c.done) return;
            if (now >= c.end) { c.done = true; c.el.classList.remove("is-run"); c.el.removeAttribute("data-g"); return; }
            left++;
            var f = -1; while (f + 1 < c.times.length && c.times[f + 1] <= now) f++;
            if (f !== c.f) { c.f = f; if (f >= 0) { var g; do { g = c.pool[(Math.random() * c.pool.length) | 0]; } while (g === c.ch && c.pool.length > 1); c.el.setAttribute("data-g", g); } }
          });
          if (left) requestAnimationFrame(tick); else el.dispatchEvent(new CustomEvent("dither:revealed"));
        })();
      }
      var v = el.dataset.flapboard || "", d = +el.dataset.delay || 0, prev = v.indexOf("from:") === 0 && document.querySelector(v.slice(5));
      if (!prev) { setTimeout(run, d); return; }
      prev.addEventListener("dither:start", function h(e) {
        if (e.target !== prev) return;
        prev.removeEventListener("dither:start", h);
        var t = e.detail && e.detail.t0 || performance.now();
        setTimeout(run, d + Math.max(0, t - performance.now()));
      });
    });
  }

  /* ---------- Kicker shine ([data-shine]): every 6-10 s (while on screen) an orange gradient slides through the
     letters (background-clip:text, 1.4 s, left -> right). Starts after the element's flip reveal.
     Skipped for reduced motion. ---------- */
  function heroWipe() { document.querySelectorAll("[data-shine]").forEach(shine); }
  function shine(k) {
    if (REDUCED) return;
    var inView = true;
    function later() { setTimeout(run, 6000 + Math.random() * 4000); }
    function spans() {
      var s = [].filter.call(k.children, function (c) { return c.tagName === "SPAN"; });
      if (!s.length) { var w = document.createElement("span"); w.style.display = "inline-block"; while (k.firstChild) w.appendChild(k.firstChild); k.appendChild(w); s = [w]; }
      return s;
    }
    function run() {
      var d = k.__dither;
      if ((d && !d.done) || !inView || document.hidden) { later(); return; }
      var s = spans();
      s.forEach(function (el) { el.classList.remove("kick-shine"); el.style.setProperty("--kc", getComputedStyle(el).color); void el.offsetWidth; el.classList.add("kick-shine"); });
      setTimeout(function () { s.forEach(function (el) { el.classList.remove("kick-shine"); }); later(); }, 1500);
    }
    if (k.__dither && !k.__dither.done) k.addEventListener("dither:revealed", function f(e) { if (e.target !== k) return; k.removeEventListener("dither:revealed", f); later(); });
    else later();
    if (window.IntersectionObserver) new IntersectionObserver(function (en) { inView = en[0].isIntersecting; }).observe(k);
  }

  /* ---------- Past a section ([data-past="#id"], optional data-past-at, default .5): adds .is-past while #id's bottom
     is above that fraction of the screen height (the hero mostly scrolled away); CSS does the change. Measured
     on scroll and resize. ---------- */
  function past() {
    var els = [].slice.call(document.querySelectorAll("[data-past]")).map(function (el) {
      return { el: el, t: document.querySelector(el.getAttribute("data-past")), at: parseFloat(el.getAttribute("data-past-at")) };
    }).filter(function (o) { return o.t; });
    if (!els.length) return;
    var queued = false;
    function check() {
      queued = false;
      els.forEach(function (o) {
        var at = isNaN(o.at) ? .5 : o.at;
        o.el.classList.toggle("is-past", o.t.getBoundingClientRect().bottom < innerHeight * at);
      });
    }
    function q() { if (!queued) { queued = true; requestAnimationFrame(check); } }
    addEventListener("scroll", q, { passive: true }); addEventListener("resize", q); check();
  }

  function init() {
    heroWipe(); sectionFrames(); flapboards(); heroLine(); navShape(); navFx(); intro(); past(); menu(); reveals(); opens(); videos();
    document.querySelectorAll("[data-carousel]").forEach(carousel);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
