/*!
  Starfish Dither — one engine for every dither / pixel-glyph effect.
  ~Canvas2D, no dependencies. One shared animation loop, stepped frame rate, pauses offscreen,
  redraws only cells that changed, honours prefers-reduced-motion.

  Markup (all options are data-attributes, so they map 1:1 to Webflow custom attributes):
    data-dither="reveal"  cover that dissolves to show the element (data-color = page background)
    data-dither="hover"   inside a button. data-style="wipe": a band of flipping ink tiles (data-color) sweeps across and
                          leaves the button in a neutral rest colour (data-rest); reverses on leave. Default: corner fill
    data-dither="glyph"   4x4 pixel glyph that flips then settles (data-pattern = 16 brightness values 0..1);
                          data-shape="strip" = one row of data-cell px cells (section label strip), same behaviour;
                          data-trigger="under:#headline" sits under that reveal's mask; after landing it alternates:
                          slow drift (cells swap, data-idle = slowest tick ms) and periodic fast bursts that land on a
                          new formation (data-burst = ms between bursts)
    data-dither="field"   ambient noise field (data-preset = "strip" | "blob" | "pointer")
  Reveal options: data-style ("fade" | "flip" | "flap" split-flap, letter by letter), data-ink (flip colour), data-flips, data-flipms
  Common options: data-cell (css px per cell), data-color, data-fps, data-delay (ms), data-dir ("y" | "x"),
                  data-duration (ms), data-trigger ("view" | "manual" | "after:#id"), data-seed

  API: Dither.init(root?) · Dither.replay(el) · Dither.fps = n · Dither.stats() · Dither.reduced = bool
*/
(function () {
  "use strict";

  /* ---------------- Tile data (generated from the 20 source SVGs; 88px cells of 8x8 squares) ---------------- */
  var TILES = [["341",0.041,"00E0kk0EEE"],["346",0.091,"00E00gggwgEggwwwEw0EoE"],["342",0.099,"00q0c8E80gqgcoEo0wqwcEEE"],["340",0.124,"00g0E0o8E80gggooEo0wgw0E8EoEEE"],["338",0.149,"00g0w088o8E80gggwg8oooEo0wgwww8EoEEE"],["345",0.149,"0080o0E0880gggwgEg8owo0wgwwwEw0EoEEE"],["343",0.182,"00g0o0E0g8w8E88gggwg0o8ogowogwowwwEw0EgEwEEE"],["344",0.223,"00g0w00888g8o8w8E80gggwg0o8ogooowoEo0wgwww0E8EgEoEwEEE"],["339",0.297,"80o0E005g5w587o7E70cgcwc8eoeEe0jgjwj8lolEl0qgqwq8sosEs0xgxwx8zozEz0EgEwE"],["347",0.504,"~40c0k0s0A00484g4o4w4E448c8k8s8A80c8cgcocwcEc4gcgkgsgAg0k8kgkokwkEk4ocokosoAo0s8sgsoswsEs4wcwkwswAw0A8AgAoAwAEA4EcEkEsEAE"],["320",0.703,"~80o0E005g5w587o7E70cgcwc8eoeEe0jgjwj8lolEl0qgqwq8sosEs0xgxwx8zozEz0EgEwE"],["325",0.777,"~00g0w00888g8o8w8E80gggwg0o8ogooowoEo0wgwww0E8EgEoEwEEE"],["324",0.818,"~00g0o0E0g8w8E88gggwg0o8ogowogwowwwEw0EgEwEEE"],["319",0.851,"~00g0w088o8E80gggwg8oooEo0wgwww8EoEEE"],["326",0.851,"~0080o0E0880gggwgEg8owo0wgwwwEw0EoEEE"],["321",0.876,"~00g0E0o8E80gggooEo0wgw0E8EoEEE"],["323",0.901,"~00q0c8E80gqgcoEo0wqwcEEE"],["322",0.909,"~00E0aaua0kkkEkauuu0EEE"],["327",0.909,"~00E00gggwgEggwwwEw0EoE"],["solid",1,"~"]];
  var A = "0123456789abcdefghijklmnopqrstuvwxyzABCDE";

  function parseTile(code) {
    var inv = code[0] === "~", s = inv ? code.slice(1) : code, sq = [], i;
    for (i = 0; i < s.length; i += 2) sq.push([A.indexOf(s[i]) * 2, A.indexOf(s[i + 1]) * 2]);
    function near(a, b) { return Math.abs(a - b) < 8; }
    var dropL = sq.filter(function (p) { return p[0] === 0 && sq.some(function (q) { return q[0] === 80 && near(p[1], q[1]); }); });
    var dropT = sq.filter(function (p) { return p[1] === 0 && sq.some(function (q) { return q[1] === 80 && near(p[0], q[0]); }); });
    // checker tiles: an 88px cell is 11 dots wide, so the checker phase flips at each seam -> invert alternate cells instead
    var on = {}, checker = sq.length > 40 && sq.every(function (p) { return p[0] % 8 === 0 && p[1] % 8 === 0; });
    sq.forEach(function (p) { on[p[0] + "," + p[1]] = 1; });
    if (checker) { var k = on["0,0"] ? 0 : 1; for (var r = 0; r < 11 && checker; r++) for (var c = 0; c < 11; c++) if (!!on[c * 8 + "," + r * 8] !== ((r + c) % 2 === k)) { checker = false; break; } }
    return checker ? { inv: inv, sq: sq, dropL: [], dropT: [], checker: true } : { inv: inv, sq: sq, dropL: dropL, dropT: dropT, checker: false };
  }
  var T = TILES.map(function (t) { var p = parseTile(t[2]); p.name = t[0]; p.cov = t[1]; return p; });

  // Brightness levels: 0 = off, then tiles grouped by coverage (tiles within 4% share a level and are picked per cell for variety)
  var LEVELS = [{ cov: 0, tiles: [] }];
  T.forEach(function (t, i) {
    var last = LEVELS[LEVELS.length - 1];
    if (last.tiles.length && t.cov - T[last.tiles[0]].cov < 0.04) last.tiles.push(i);
    else LEVELS.push({ cov: t.cov, tiles: [i] });
  });
  LEVELS.forEach(function (l) { if (l.tiles.length) l.cov = l.tiles.reduce(function (s, i) { return s + T[i].cov; }, 0) / l.tiles.length; });
  var NL = LEVELS.length;
  // value 0..1 -> level index (nearest coverage); precomputed lookup
  var LUT = new Uint8Array(256);
  for (var v = 0; v < 256; v++) {
    var x = v / 255, best = 0, bd = 9;
    for (var li = 0; li < NL; li++) { var d = Math.abs(LEVELS[li].cov - x); if (d < bd) { bd = d; best = li; } }
    LUT[v] = best;
  }
  function levelOf(v) { return LUT[v <= 0 ? 0 : v >= 1 ? 255 : (v * 255) | 0]; }

  /* ---------------- Atlas: every tile x 5 variants (plain, drop-left, drop-top, drop-both, inverted) per size+colour ---------------- */
  var atlases = {};
  function drawTile(ctx, t, x, y, S, L, Tp, inv) {
    var k = S / 88;
    function R(v) { return Math.round(v); }
    function skip(p) { return (L && t.dropL.indexOf(p) >= 0) || (Tp && t.dropT.indexOf(p) >= 0); }
    function rect(fn, p) { var x0 = R(x + p[0] * k), y0 = R(y + p[1] * k); ctx[fn](x0, y0, R(x + (p[0] + 8) * k) - x0, R(y + (p[1] + 8) * k) - y0); }
    if (!inv) { t.sq.forEach(function (p) { if (!skip(p)) rect("fillRect", p); }); return; }
    ctx.fillRect(x, y, S, S);
    t.sq.forEach(function (p) { if (!skip(p)) rect("clearRect", p); });
  }
  function atlas(S, color) {
    var key = S + "|" + color;
    if (atlases[key]) return atlases[key];
    var c = document.createElement("canvas"); c.width = T.length * S; c.height = 5 * S;
    var x = c.getContext("2d"); x.fillStyle = color;
    T.forEach(function (t, i) {
      for (var v = 0; v < 4; v++) drawTile(x, t, i * S, v * S, S, v & 1, v & 2, t.inv);
      drawTile(x, t, i * S, 4 * S, S, 0, 0, !t.inv);
    });
    return (atlases[key] = c);
  }

  // ink tiles already sitting on the cover colour (one drawImage per flipping cell instead of two)
  var combos = {};
  function comboAtlas(S, ink, bg) {
    var key = S + "|" + ink + "|" + bg;
    if (combos[key]) return combos[key];
    var src = atlas(S, ink), c = document.createElement("canvas"); c.width = src.width; c.height = src.height;
    var x = c.getContext("2d"); x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0);
    return (combos[key] = c);
  }

  /* ---------------- Noise ---------------- */
  function hash(x, y, s) { var h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function noise(x, y, s) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
    var a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
  }

  var REDUCED = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* ---------------- Instance ---------------- */
  function Inst(el) {
    var d = el.dataset;
    this.el = el; this.mode = d.dither;
    this.cell = +d.cell || ({ reveal: 36, hover: 18, glyph: 0, field: 36 })[this.mode];
    this.color = d.color || "#f4f2ef";
    this.fps = +d.fps || 0;              // 0 = engine default
    this.seed = +d.seed || ((Math.random() * 1e6) | 0);
    this.dur = +d.duration || ({ reveal: 900, hover: 380, glyph: 1100 })[this.mode] || 0;
    this.delay = +d.delay || 0;
    this.dir = d.dir || "y";
    this.preset = d.preset || "blob";
    // reveal style: "fade" = cells step solid -> sparse -> gone; "flip" = cells over the text cycle through random
    // ink-coloured tiles (like an ASCII scramble) before resolving into the real text
    this.style = d.style || "fade";
    this.ink = d.ink || "#f4f2ef";
    this.flips = +d.flips || 8;            // flips per cell (jittered +-1)     — locked 2026-12-14
    this.flipMs = +d.flipms || 65;         // ms per flip (jittered)            — locked 2026-12-14
    if (this.mode === "reveal" && this.style === "flip") {   // locked headline settings: 18px cells, 1350ms spread
      if (!d.cell) this.cell = 18;
      if (!d.duration) this.dur = 1350;
    }
    if (this.mode === "reveal" && (this.style === "flip" || this.style === "flap") && !this.fps) this.fps = 30;
    this.mediaOnly = this.mode === "reveal" && this.style === "flip" && d.content === "media";
    // data-cover="none": no solid cover (for content over glass / video, where a solid colour would read as a block).
    // Ink tiles flip over whatever is behind, and the content is wiped in left -> right just behind them.
    this.noCover = this.mode === "reveal" && this.style === "flip" && d.cover === "none";
    if (this.noCover) for (var tn = el.firstChild; tn; tn = tn.nextSibling) if (tn.nodeType === 3 && tn.data.trim()) {
      var sp = document.createElement("span"); sp.style.display = "inline-block"; el.insertBefore(sp, tn); sp.appendChild(tn); tn = sp;
    }
    if (this.mode === "field" && this.preset === "corner" && !this.fps) this.fps = 30;   // 65ms flips need ~30fps
    if (this.mediaOnly && !d.duration) this.dur = 700;          // locked 2026-12-14: section media wave 700ms (cell 18px)
    this.visible = false; this.active = false; this.done = false;
    this.ms = 0; this.drawn = 0; this.frames = 0; this.last = 0;
    this.px = -1e4; this.py = -1e4; this.pAmt = 0;

    var cv = this.canvas = document.createElement("canvas");
    cv.setAttribute("aria-hidden", "true");
    cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block;" + (this.mode === "reveal" ? "z-index:20;" : "");
    // the canvas needs a positioned host. A static host becomes relative with its offsets cleared, so it stays exactly where
    // static layout put it (a static element ignores left/top, e.g. one that is absolute at desktop and static on phones;
    // relative would apply those offsets and shift it)
    if (getComputedStyle(el).position === "static") { var es = el.style; es.position = "relative"; es.top = es.right = es.bottom = es.left = "auto"; }
    if (this.mode === "hover" || this.mode === "field") el.insertBefore(cv, el.firstChild); else el.appendChild(cv);
    this.ctx = cv.getContext("2d");

    // glyph pattern: 16 brightness values 0..1, row by row (designer-friendly; mapped to the nearest tile level)
    this.strip = this.mode === "glyph" && d.shape === "strip";
    if (this.mode === "glyph") {
      this.pattern = (d.pattern || "1,0,0,1,0,.5,.5,0,.5,0,0,1,0,1,.5,0").split(",").map(function (v) { return levelOf(+v); });
      this.base = this.pattern.slice();
      // optional fixed set of formations: data-patterns="16 values|16 values|..." ; otherwise formations are generated
      this.patterns = d.patterns ? d.patterns.split("|").map(function (p) { return p.split(",").map(function (v) { return levelOf(+v); }); }) : null;
    }
    if (this.mode === "hover") this.p = 0;
    this.resize();
    var self = this;
    if (this.mode === "hover") {
      var host = el.closest(d.host || "a,button") || el;
      function go(t) { self.target = t; if (self.style === "wipe") self.runWipe(performance.now()); self.wake(); }
      // mouse/pen only: a tap on a phone must not leave the button stuck in its hover state
      host.addEventListener("pointerenter", function (e) { if (e.pointerType !== "touch") go(1); });
      host.addEventListener("pointerleave", function () { go(0); });
      host.addEventListener("focus", function () { var kb = true; try { kb = host.matches(":focus-visible"); } catch (x) {} if (kb) go(1); });   // keyboard focus only
      host.addEventListener("blur", function () { go(0); });
      this.target = 0; this.host = host;
    }
    if (this.preset === "pointer" || d.pointer) {
      var zone = el.closest(d.host || "section,footer") || el;
      zone.addEventListener("pointermove", function (e) { var b = el.getBoundingClientRect(); self.px = e.clientX - b.left; self.py = e.clientY - b.top; self.pTarget = 1; });
      zone.addEventListener("pointerleave", function () { self.pTarget = 0; });
      this.pTarget = 0;
    }
    // reveal starts fully covered so the content never flashes
    if (this.mode === "reveal") { this.t0 = null; this.paintSolid(); }
    if (this.mode === "glyph") { if (/^(after|with|from):/.test(d.trigger || "") || (this.strip && !/^under:/.test(d.trigger || ""))) { this.waiting = true; this.lv.fill(0); this.commit(0); } else this.paintFinal(); }
  }

  Inst.prototype.setGlyphCell = function (cs) {
    var st = this.canvas.style;
    if (cs == null) { st.width = st.height = "100%"; st.left = st.top = "0"; st.bottom = st.right = ""; this.cs = null; this.resize(); return; }
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cs = cs; this.S = Math.max(2, Math.round(cs * dpr)); this.W = this.H = this.S * 4;
    this.canvas.width = this.canvas.height = this.W;
    st.width = st.height = (this.W / dpr) + "px"; st.left = "0"; st.bottom = "0"; st.top = st.right = "auto";
    this.atlas = atlas(this.S, this.color); this.key.fill(-1);
  };

  Inst.prototype.resize = function () {
    if (this.mode === "glyph" && this.cs != null) return;      // mid grow/shrink: keep the temporary size
    var b = this.el.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cs = this.mode === "glyph" && !this.strip ? b.width / 4 : this.cell;
    this.S = Math.max(4, Math.round(cs * dpr));          // whole device pixels per cell keeps dots crisp
    this.W = Math.round(b.width * dpr); this.H = Math.round(b.height * dpr);
    this.canvas.width = this.W; this.canvas.height = this.H;
    this.cols = this.mode === "glyph" && !this.strip ? 4 : Math.ceil(this.W / this.S);
    this.rows = this.mode === "glyph" && !this.strip ? 4 : this.strip ? 1 : Math.ceil(this.H / this.S);
    if (this.strip && (!this.pattern || this.pattern.length !== this.cols)) this.stripPattern();
    var n = this.cols * this.rows;
    this.lv = new Uint8Array(n); this.tile = new Int16Array(n); this.key = new Int32Array(n).fill(-1);
    this.atlas = atlas(this.S, this.color);
    this.bw = b.width; this.bh = b.height;
    if (this.mode === "reveal" && this.style === "flip") this.prepFlip();
    if (this.mode === "reveal" && this.style === "flap") this.prepFlap();
    if (this.mode === "hover" && this.style === "wipe") this.prepWipe();
  };

  /* ---- hover wipe: a band of flipping ink (orange) tiles sweeps left -> right; behind it each cell settles to the
         rest colour (data-rest, a neutral) on enter, or back to clear on leave. Ink is only ever in motion.
         Interrupting mid-way just retargets: cells already in the target state stay put. ---- */
  Inst.prototype.prepWipe = function () {
    var n = this.cols * this.rows, cols = this.cols, rows = this.rows, sd = this.seed, spread = +this.el.dataset.spread || 210;   // locked 2026-12-14
    this.restAtlas = atlas(this.S, this.el.dataset.rest || "#3a3a3a");
    var old = this.wS; this.wS = new Uint8Array(n); this.wRun = new Uint8Array(n);
    if (old && old.length === n) this.wS.set(old); else if (this.target) this.wS.fill(1);
    this.wStart = new Float32Array(n); this.wN = new Uint8Array(n); this.wMs = new Float32Array(n);
    var flips = this.el.dataset.flips ? this.flips : 3, ms = +this.el.dataset.flipms || 30;   // locked 2026-12-14: 3 flips, 30ms
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      var i = r * cols + c;
      this.wStart[i] = (c / Math.max(1, cols - 1)) * spread + (hash(c, r, sd) - .5) * spread * .35 + r * 6;
      this.wN[i] = Math.max(2, flips + Math.round((hash(c, r, sd + 4) - .5) * 2));
      this.wMs[i] = ms * (.8 + hash(c, r, sd + 8) * .4);
    }
    this.key.fill(-1);
  };
  Inst.prototype.runWipe = function (now) {
    this.wT0 = now; this.wSeed = (Math.random() * 1e6) | 0;
    for (var i = 0; i < this.wS.length; i++) this.wRun[i] = this.wS[i] !== this.target ? 1 : 0;
  };
  Inst.prototype.stepWipe = function (now) {
    var n = this.wS.length, cols = this.cols, ctx = this.ctx, S = this.S, SOLID = T.length - 1, drawn = 0, busy = 0, sd = this.wSeed;
    for (var i = 0; i < n; i++) {
      var key, tile = -1, under = this.wS[i];
      if (this.wRun[i]) {
        var local = now - this.wT0 - this.wStart[i];
        if (local >= 0) {
          var f = Math.floor(local / this.wMs[i]);
          if (f >= this.wN[i]) { this.wS[i] = this.target; this.wRun[i] = 0; under = this.target; }
          else {
            busy++;
            var h = hash(i, f, sd);
            if (h > .12) { var L = LEVELS[levelOf(.25 + hash(i, f + 40, sd) * .8)].tiles; if (L.length) tile = L[(hash(i, f + 90, sd) * L.length) | 0]; }
            // first flips sit over the old state, later ones over the new state: the colour change happens inside the band
            if (f >= this.wN[i] / 2) under = this.target;
          }
        } else busy++;
      }
      var r = (i / cols) | 0, v = tile >= 0 && T[tile].checker && ((i % cols + r) & 1) ? 4 : 0;
      key = under + (tile >= 0 ? 10 + tile * 8 + v : 0) * 2;
      if (key === this.key[i]) continue;
      this.key[i] = key; drawn++;
      var x = (i % cols) * S, y = r * S;
      ctx.clearRect(x, y, S, S);
      if (under) ctx.drawImage(this.restAtlas, SOLID * S, 0, S, S, x, y, S, S);
      if (tile >= 0) ctx.drawImage(this.atlas, tile * S, v * S, S, S, x, y, S, S);
    }
    if (!busy) this.active = false;
    this.host && this.host.classList.toggle("is-hovered", !!this.target);
    return drawn;
  };

  /* ---- flap reveal (split-flap board): letters start one after another; each letter's cells flip together,
         top half a beat before the bottom half, flips slowing down before landing on the real letter ---- */
  Inst.prototype.prepFlap = function () {
    var el = this.el, box = el.getBoundingClientRect(), k = this.W / Math.max(1, box.width), S = this.S, cols = this.cols, rows = this.rows;
    this.combo = comboAtlas(this.S, this.ink, this.color);
    var owner = this.cOwner = new Int16Array(cols * rows).fill(-1), letters = this.letters = [];
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), node, range = document.createRange();
    while ((node = w.nextNode())) {
      for (var j = 0; j < node.data.length; j++) {
        if (/\s/.test(node.data[j])) continue;
        range.setStart(node, j); range.setEnd(node, j + 1);
        var R0 = range.getBoundingClientRect(); if (!R0.width) continue;
        var c0 = Math.max(0, Math.floor((R0.left - box.left) * k / S)), c1 = Math.min(cols - 1, Math.floor((R0.right - box.left) * k / S - .001));
        var r0 = Math.max(0, Math.floor((R0.top - box.top) * k / S)), r1 = Math.min(rows - 1, Math.floor((R0.bottom - box.top) * k / S - .001));
        var L = { id: letters.length, r0: r0, r1: r1, mid: (r0 + r1 + 1) / 2 };
        for (var r = r0; r <= r1; r++) for (var c = c0; c <= c1; c++) owner[r * cols + c] = L.id;  // later letters win shared cells -> stay covered longer
        letters.push(L);
      }
    }
    // per-letter flip schedule: intervals ease out (slow down before landing)
    var n = this.flips, base = this.flipMs, sd = this.seed;
    letters.forEach(function (L) {
      var t = 0, times = [];
      for (var f = 0; f < n; f++) { times.push(t); t += base * (.7 + Math.pow(f / Math.max(1, n - 1), 2) * 1.6) * (.85 + hash(L.id, f, sd) * .3); }
      L.times = times; L.end = t;
    });
  };
  Inst.prototype.stepFlap = function (now) {
    var el = now - this.t0, cols = this.cols, n = cols * this.rows, ctx = this.ctx, S = this.S, sd = this.seed;
    var SOLID = T.length - 1, drawn = 0, left = 0, letters = this.letters, stagger = this.dur / Math.max(1, letters.length);
    for (var i = 0; i < n; i++) {
      var o = this.cOwner[i], key, tile = -1, layer = 0;
      if (o < 0) key = 0;                                         // no letter here: nothing to hide
      else {
        var L = letters[o], local = el - o * stagger, r = (i / cols) | 0;
        if (r >= L.mid) local -= Math.min(45, this.flipMs * .45);   // bottom half lags: the split-flap "tick"
        if (local < 0) { key = 1; tile = SOLID; layer = 1; left++; }
        else if (local >= L.end) key = 0;                          // landed: real letter shows
        else {
          left++;
          var f = 0; while (f + 1 < L.times.length && L.times[f + 1] <= local) f++;
          // whole flap shares one "character": a tone picked per letter+flip, tiles varied per cell for texture
          var h = hash(o, f, sd), v = h < .12 ? 0 : .2 + hash(o, f + 50, sd) * .85, lv = levelOf(v), TL = LEVELS[lv].tiles;
          if (!TL.length) { key = 3; tile = SOLID; layer = 1; }
          else { tile = TL[(hash(i, f + 31, sd) * TL.length) | 0]; layer = 2; key = 100000 + 10 + tile * 8 + (T[tile].checker && ((i % cols + r) & 1) ? 4 : 0); }
        }
      }
      if (key === this.key[i]) continue;
      this.key[i] = key; drawn++;
      var x = (i % cols) * S, y = ((i / cols) | 0) * S, vrow = ((key - 10) % 8 + 8) % 8;
      ctx.clearRect(x, y, S, S);
      if (layer === 1) ctx.drawImage(this.atlas, tile * S, 0, S, S, x, y, S, S);
      else if (layer === 2) ctx.drawImage(this.combo, tile * S, vrow * S, S, S, x, y, S, S);
    }
    if (!left) this.finish();
    return drawn;
  };

  /* ---- flip reveal: per-cell timing + which cells sit on text (word boxes) ---- */
  Inst.prototype.prepFlip = function () {
    var n = this.cols * this.rows, cols = this.cols, rows = this.rows, sd = this.seed, i, c, r;
    this.combo = comboAtlas(this.S, this.ink, this.color);
    if (this.noCover) this.inkAtlas = atlas(this.S, this.ink);
    this.cStart = new Float32Array(n); this.cFlip = new Float32Array(n); this.cN = new Uint8Array(n); this.onText = new Uint8Array(n);
    for (r = 0; r < rows; r++) for (c = 0; c < cols; c++) {
      i = r * cols + c;
      var along = this.dir === "x" ? c / Math.max(1, cols - 1) : r / Math.max(1, rows - 1);
      this.cStart[i] = Math.min(1, Math.max(0, along * .7 + noise(c * .4, r * .4, sd) * .3 + (hash(c, r, sd + 5) - .5) * .12));
      this.cFlip[i] = this.flipMs * (.75 + hash(c, r, sd + 9) * .5);
      this.cN[i] = Math.max(2, this.flips + Math.round((hash(c, r, sd + 13) - .5) * 2.4));
    }
    this.markText();
  };
  Inst.prototype.markText = function () {
    // cells over content get the ink scramble; all other cells simply clear when the wave reaches them
    var el = this.el, box = el.getBoundingClientRect(), k = this.W / Math.max(1, box.width), S = this.S, cols = this.cols, rows = this.rows, on = this.onText;
    on.fill(0);
    var self = this;
    function mark(R0, pad) {
      var c0 = Math.max(0, Math.floor((R0.left - box.left) * k / S)), c1 = Math.min(cols - 1, Math.floor((R0.right - box.left) * k / S));
      var r0 = Math.max(0, Math.floor((R0.top + pad - box.top) * k / S)), r1 = Math.min(rows - 1, Math.floor((R0.bottom - pad - box.top) * k / S));
      for (var r = r0; r <= r1; r++) for (var c = c0; c <= c1; c++) on[r * cols + c] = 1;
    }
    // content = words, glyphs, media (img / video / svg / picture) and anything tagged data-dither-ink
    el.querySelectorAll('[data-dither="glyph"],[data-dither-ink],img,video,picture,svg').forEach(function (g) { mark(g.getBoundingClientRect(), 0); });
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), node, range = document.createRange(), re = /\S+/g, m;
    if (el.dataset.content === "media") w = { nextNode: function () { return null; } };   // text handled by its own reveal / fade
    while ((node = w.nextNode())) {
      re.lastIndex = 0;
      while ((m = re.exec(node.data))) {
        range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
        var rs = range.getClientRects();
        for (var q = 0; q < rs.length; q++) {
          mark(rs[q], rs[q].height * .12);            // trim the line box to roughly the glyphs
        }
      }
    }
    // bridge small gaps (word spaces, the gap before the glyph) into one continuous band; larger gaps
    // (between a text column and an image) stay empty. data-bridge = max gap in cells (default 3)
    var maxGap = el.dataset.bridge != null ? +el.dataset.bridge : 3;
    for (var rr = 0; rr < rows; rr++) {
      var last = -1;
      for (var cc = 0; cc < cols; cc++) if (on[rr * cols + cc]) {
        if (last >= 0 && cc - last - 1 <= maxGap) for (var g2 = last + 1; g2 < cc; g2++) on[rr * cols + g2] = 1;
        last = cc;
      }
    }
  };
  Inst.prototype.stepFlip = function (now) {
    var el = now - this.t0, spread = this.dur, n = this.cols * this.rows, cols = this.cols, ctx = this.ctx, S = this.S, sd = this.seed;
    var SOLID = T.length - 1, drawn = 0, left = 0;
    // only visit cells that are still waiting or flipping; finished cells drop out of the list
    if (!this.live || this.liveT0 !== this.t0) { this.live = new Int32Array(n); for (var q = 0; q < n; q++) this.live[q] = q; this.nLive = n; this.liveT0 = this.t0; }
    var live = this.live, nl = this.nLive, w = 0;
    for (var li = 0; li < nl; li++) {
      var i = live[li];
      var local = el - this.cStart[i] * spread, key, tile = -1, layer = 0; // layer 0 clear, 1 cover tile, 2 ink tile on cover
      if (local < 0 && this.mediaOnly && !this.onText[i]) key = 0;
      else if (local < 0 && this.noCover) { key = 2; left++; }       // waiting, nothing drawn (no cover)
      else if (local < 0) { key = 1; tile = SOLID; layer = 1; left++; }
      else {
        var f = Math.floor(local / this.cFlip[i]), N = this.cN[i];
        if (f >= N || !this.onText[i]) key = 0;
        else {
          left++;
          var tail = 2;                                   // last flips: cover thins out, real text shows through
          if (this.onText[i] && f < N - tail) {
            var h = hash(i, f, sd), v = h < .14 ? 0 : .22 + hash(i, f + 77, sd) * .85;
            var lv = levelOf(v), L = LEVELS[lv].tiles;
            if (!L.length) { key = 3; tile = SOLID; layer = 1; }
            else { tile = L[(hash(i, f + 31, sd) * L.length) | 0]; layer = 2; key = 10 + tile * 8 + (T[tile].checker && ((i % cols + ((i / cols) | 0)) & 1) ? 4 : 0) + 100000; }
          } else {
            var k2 = this.onText[i] ? (f - (N - tail) + 1) / (tail + 1) : (f + 1) / (N + 1);
            var lv2 = levelOf(1 - k2), L2 = LEVELS[lv2].tiles;
            if (!L2.length) key = 0;
            else { tile = L2[(hash(i, f, sd + 3) * L2.length) | 0]; layer = 1; key = 10 + tile * 8 + (T[tile].checker && ((i % cols + ((i / cols) | 0)) & 1) ? 4 : 0); }
          }
        }
      }
      if (key !== 0) live[w++] = i;
      if (key === this.key[i]) continue;
      this.key[i] = key; drawn++;
      var x = (i % cols) * S, y = ((i / cols) | 0) * S, vrow = ((key - 10) % 8 + 8) % 8;
      ctx.clearRect(x, y, S, S);
      if (this.noCover) { if (layer) ctx.drawImage(this.inkAtlas, tile * S, (key >= 10 ? vrow : 0) * S, S, S, x, y, S, S); }
      else if (layer === 1) ctx.drawImage(this.atlas, tile * S, (key >= 10 ? vrow : 0) * S, S, S, x, y, S, S);
      else if (layer === 2) ctx.drawImage(this.combo, tile * S, vrow * S, S, S, x, y, S, S);
    }
    this.nLive = w;
    if (this.noCover) this.wipeContent(el, !left);
    if (!left) { this.live = null; this.finish(); }
    return drawn;
  };

  // no-cover reveal: content children are clipped to an edge that trails the flipping band (cells show real
  // content once they reach their last flips). Only the content is clipped, never the canvas.
  Inst.prototype.wipeContent = function (el, done) {
    var kids = this.el.children, i, k;
    if (done) { for (i = 0; i < kids.length; i++) if (kids[i] !== this.canvas) kids[i].style.clipPath = ""; return; }
    var spread = this.dur, lead = (this.flips - 1.5) * this.flipMs + .15 * spread;
    var p = Math.min(1, Math.max(0, (el - lead) / (.7 * spread))), b = this.el.getBoundingClientRect(), X = p * b.width;
    if (p === this.wipeP) return; this.wipeP = p;
    for (i = 0; i < kids.length; i++) { k = kids[i]; if (k === this.canvas) continue;
      var r = k.getBoundingClientRect(), cut = Math.max(0, Math.min(r.width, r.width - (X - (r.left - b.left))));
      k.style.clipPath = "inset(-30% " + cut.toFixed(1) + "px -30% -2px)"; }
  };

  // pick a tile inside the level: stable per cell, reshuffled when `shuffle` changes (adds the reference's flicker)
  Inst.prototype.pick = function (i, lv, shuffle) {
    var L = LEVELS[lv].tiles; if (!L.length) return -1;
    return L.length === 1 ? L[0] : L[(hash(i, shuffle, this.seed) * L.length) | 0];
  };

  // values -> tiles -> draw only what changed
  Inst.prototype.commit = function (shuffle) {
    var c, r, i, cols = this.cols, rows = this.rows, ctx = this.ctx, S = this.S, at = this.atlas, drawn = 0;
    for (i = 0; i < this.lv.length; i++) this.tile[i] = this.pick(i, this.lv[i], shuffle);
    for (r = 0; r < rows; r++) for (c = 0; c < cols; c++) {
      i = r * cols + c;
      var t = this.tile[i], k;
      if (t < 0) k = -2;
      else if (T[t].checker) k = t * 8 + (((c + r) & 1) ? 4 : 0);
      else k = t * 8 + ((c > 0 && this.tile[i - 1] === t) ? 1 : 0) + ((r > 0 && this.tile[i - cols] === t) ? 2 : 0);
      if (k === this.key[i]) continue;
      this.key[i] = k; drawn++;
      var x = c * S, y = r * S;
      ctx.clearRect(x, y, S, S);
      if (k >= 0) ctx.drawImage(at, t * S, (k & 7) * S, S, S, x, y, S, S);
    }
    return drawn;
  };

  Inst.prototype.paintSolid = function () {
    if (this.noCover) { this.lv.fill(0); this.commit(0); return; }
    if (this.mediaOnly && this.onText) { for (var i = 0; i < this.lv.length; i++) this.lv[i] = this.onText[i] ? NL - 1 : 0; }
    else this.lv.fill(NL - 1);
    this.commit(0);
  };
  Inst.prototype.paintFinal = function () { for (var i = 0; i < this.lv.length; i++) this.lv[i] = this.pattern[i] || 0; this.commit(0); };

  Inst.prototype.start = function (now) {
    if (this.mode === "reveal" && this.style === "flip") this.markText();
    if (this.mode === "reveal" && this.style === "flap") this.prepFlap();
    if (this.mode === "reveal") {
      if (this.noCover) { this.wipeP = -1; this.wipeContent(0, false); }
      if (this.el.style.visibility === "hidden") this.el.style.visibility = "";
      this.t0 = now + this.delay; this.done = false; this.active = true;
      this.el.dispatchEvent(new CustomEvent("dither:start", { bubbles: true, detail: { inst: this, t0: this.t0 } }));
    }
    if (this.mode === "glyph") this.glyphRun(now + this.delay, this.flips || 6, this.flipMs || 65, 0, true);
    if (this.mode === "field") this.active = true;
  };

  /* ---- glyph: flips with the same cadence/tiles as the flip reveal, sweeping left to right, landing on its pattern ----
     t0 = when the first column starts; n = flips per cell; ms = flip interval; colGap = ms between columns;
     fromBlank: reveal (starts empty) vs idle cycle (starts from the pattern) */
  /* corner stream ("More missions incoming…"): no shared schedule. Every cell inside the corner zone runs its own
     life on its own random clock: flip in (random tones) -> stay briefly -> step down through sparser tones to nothing
     -> wait a random gap -> again. Cells nearer the bottom-right corner come back more often and land denser.
     A slow global swell varies the activity so it ebbs and flows instead of pulsing.
     data-reach (0..1, zone size), data-activity (0..1, how busy), data-life (ms, mean time a cell stays)
     Quiet beat (locked 2026-12-14): every ~data-quiet-every ms (default 6500, +-30%) the anchor stops spawning, landed cells
     fade out early, and the zone stays empty for ~data-quiet ms (default 900) before data trickles back in.
     data-quiet="0" turns it off. Cursor-driven cells ignore it, so hover always responds. */
  Inst.prototype.stepCorner = function (now) {
    var d = this.el.dataset, num = function (v, def) { return v == null || v === "" ? def : +v; };
    // locked 2026-12-14 (missions panel): reach 0.6 · activity 0.8 · life 600ms · 18px cells
    var reach = Math.min(1, Math.max(.1, num(d.reach, .6))), act = Math.min(1, Math.max(.02, num(d.activity, .8))), life = num(d.life, 600);
    var anchor = d.anchor || "br", usePtr = !!d.pointer;   // data-pointer="true": also spawn around the cursor (data-radius px)
    var actP = Math.min(2, Math.max(.02, num(d.pointerActivity, 1.4)));   // hover activity (data-pointer-activity), independent of the anchor's
    var cols = this.cols, rows = this.rows, lv = this.lv, n = lv.length, sd = this.seed, ms = 65;
    if (!this.cW || this.cW.length !== n) {
      this.cW = new Float32Array(n); this.cS = new Uint8Array(n); this.cT = new Float64Array(n); this.cNext = new Float64Array(n);
      this.cFin = new Float32Array(n); this.cIn = new Uint8Array(n); this.cOut = new Uint8Array(n); this.cHold = new Float32Array(n); this.cK = new Uint32Array(n);
      for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
        var i0 = r * cols + c, dx = (cols - 1 - c) / Math.max(1, cols - 1), dy = (rows - 1 - r) / Math.max(1, rows - 1);
        if (anchor === "bl") dx = c / Math.max(1, cols - 1);
        var base = anchor === "bottom" ? dy : dx * .62 + dy * .38;
        var u0 = (base + (hash(c, r, sd + 21) - .5) * .18) / reach;
        this.cW[i0] = u0 < 1 ? Math.pow(1 - u0, 1.1) : 0;                    // 1 at the corner -> 0 at the zone edge
        this.cNext[i0] = now + Math.random() * 2500 / Math.max(.05, this.cW[i0] || .05);  // staggered start: trickles in
      }
    }
    var swell = .55 + .45 * noise(now / 2600, 3.7, sd);                         // slow ebb and flow of activity
    var qRest = num(d.quiet, 900), qEvery = num(d.quietEvery, 6500), quiet = false;
    if (qRest > 0) {                                                              // quiet beat: drain (~600ms) -> empty -> trickle back
      if (!this.qAt) this.qAt = now + qEvery * (.7 + Math.random() * .6);
      if (now >= this.qAt) {
        quiet = true;
        if (now >= this.qAt + 600 + qRest) {                                      // resume: restagger anchor cells like the first start
          for (var j = 0; j < n; j++) if (this.cS[j] === 0 && this.cW[j]) this.cNext[j] = now + Math.random() * 1800 / Math.max(.05, this.cW[j]);
          this.qAt = now + qEvery * (.7 + Math.random() * .6); quiet = false;
        }
      }
    }
    if (usePtr) this.pAmt += ((this.pTarget || 0) - this.pAmt) * .15;
    var pc = this.px * (this.W / this.bw) / this.S, pr = this.py * (this.H / this.bh) / this.S, prad = (+d.radius || 150) * (this.W / this.bw) / this.S;
    for (var i = 0; i < n; i++) {
      var w = this.cW[i], v = 0, a = act, sw = swell, hov = false;
      if (usePtr && this.pAmt > .02) {
        var dp = Math.hypot(i % cols - pc, ((i / cols) | 0) - pr) / prad;
        if (dp < 1) {
          var wp = Math.pow(1 - dp, 1.3) * this.pAmt;
          if (wp > w) { if (this.cS[i] === 0 && this.cNext[i] > now + 250 && wp > .12) this.cNext[i] = now + Math.random() * 250 / actP; w = wp; a = actP; sw = 1; hov = true; }  // cursor-driven: own rate, no ebb
        }
      }
      if (!w && this.cS[i] === 0) { lv[i] = 0; continue; }
      w = Math.max(w, .05);
      var st = this.cS[i], el = now - this.cT[i];
      if (st === 0 && quiet && !hov) { lv[i] = 0; continue; }                   // quiet beat: anchor holds off
      if (st === 0 && now >= this.cNext[i]) {                                  // spawn (more likely near the corner / at the swell)
        if (Math.random() < w * sw * (.4 + a)) {
          st = this.cS[i] = 1; this.cT[i] = now; el = 0; this.cK[i]++;
          this.cIn[i] = 3 + ((Math.random() * 3) | 0); this.cOut[i] = 2 + ((Math.random() * 2) | 0);
          this.cFin[i] = Math.min(1, .2 + w * .75 + (Math.random() - .5) * .3);
          this.cHold[i] = life * (.3 + Math.random() * 1.4);
        } else this.cNext[i] = now + (hov ? (40 + Math.random() * 160) / a : 80 + Math.random() * 300);
      }
      var k = this.cK[i];
      if (st === 1) {                                                          // flipping in
        var f = (el / ms) | 0;
        if (f >= this.cIn[i]) { st = this.cS[i] = 2; this.cT[i] = now; el = 0; }
        else v = hash(i, f, k) < .15 ? 0 : .22 + hash(i, f + 40, k) * .8;
      }
      if (st === 2) {                                                          // landed
        if (el >= this.cHold[i] || (quiet && !hov && now - this.qAt > hash(i, 7, k) * 350)) { st = this.cS[i] = 3; this.cT[i] = now; el = 0; }
        else v = this.cFin[i];
      }
      if (st === 3) {                                                          // fading out: step down to nothing
        var f3 = (el / 80) | 0, N3 = this.cOut[i];
        if (f3 >= N3) { this.cS[i] = 0; v = 0; this.cNext[i] = now + (hov ? (100 + Math.random() * 500) / ((.3 + a) * Math.max(.2, w)) : (250 + Math.random() * 1500) / ((.3 + a) * Math.max(.12, w))); }
        else v = this.cFin[i] * (1 - (f3 + 1) / (N3 + 1)) * (.8 + hash(i, f3, k) * .4);
      }
      lv[i] = levelOf(v);
    }
    return this.commit((now / 2000) | 0);                                      // tile picks reshuffle slowly, not per frame
  };

  /* strip: a seeded mix of tones like the Figma label strips (gaps, sparse, dense, solid) */
  Inst.prototype.stripPattern = function () {
    var n = this.cols, out = [], sd = this.seed;
    var mix = [0, 0, 0, .1, .15, .2, .3, .5, .75, .85, .9, 1];
    for (var i = 0; i < n; i++) out.push(levelOf(mix[(hash(i, 7, sd) * mix.length) | 0]));
    this.pattern = out; this.base = out.slice();
  };
  // a formation is valid if it still reads as one mark: 4x4 -> every row/column lit; strip -> no run of 4+ empty cells
  Inst.prototype.validShape = function (a) {
    if (this.strip) { var run = 0; for (var i = 0; i < a.length; i++) { run = a[i] ? 0 : run + 1; if (run >= 4) return false; } return true; }
    for (var r = 0; r < 4; r++) if (!(a[r * 4] + a[r * 4 + 1] + a[r * 4 + 2] + a[r * 4 + 3])) return false;
    for (var c = 0; c < 4; c++) if (!(a[c] + a[4 + c] + a[8 + c] + a[12 + c])) return false;
    return true;
  };

  /* next formation: from data-patterns if given, else a reshuffle of the base pattern's tones
     (same number of solid / mid / empty cells, so the mark keeps its weight), never repeating the current one */
  Inst.prototype.nextPattern = function () {
    var cur = this.pattern.join(), next, tries = 0;
    do {
      if (this.patterns) next = this.patterns[(Math.random() * this.patterns.length) | 0].slice();
      else {
        next = this.base.slice();
        for (var i = next.length - 1; i > 0; i--) { var j = (Math.random() * (i + 1)) | 0, t = next[i]; next[i] = next[j]; next[j] = t; }
        if (!this.validShape(next)) next = null;
      }
    } while ((!next || next.join() === cur) && ++tries < 40);
    if (next) this.pattern = next;
  };

  /* drift: after landing, the glyph never stops. Ticks start at the flip speed and ease out to a slow pulse
     (data-idle = slowest tick, ms). Each tick swaps two cells (keeps the tone mix; every row/column stays lit),
     and sometimes flashes one cell to a random tile for a single tick. */
  Inst.prototype.startDrift = function (now) {
    this.dInt = this.strip ? 400 : (this.flipMs || 65); this.dNext = now + this.dInt; this.flash = -1;
    // next fast burst (data-burst = ms between bursts): a quick full flip that lands on a new formation
    this.burstAt = now + (+this.el.dataset.burst || (this.strip ? 6500 : 2600)) * (.7 + Math.random() * .6);
  };
  Inst.prototype.driftTick = function (now) {
    var p = this.pattern, lv = this.lv, i, j, tries = 0;
    if (this.flash >= 0) { lv[this.flash] = p[this.flash]; this.flash = -1; }
    var n = p.length, self = this, swaps = !this.strip && Math.random() < .35 ? 2 : 1;
    while (swaps && tries++ < 30) {
      i = (Math.random() * n) | 0; j = (Math.random() * n) | 0;
      if (p[i] === p[j]) continue;
      var t = p[i]; p[i] = p[j]; p[j] = t;
      if (!self.validShape(p)) { p[j] = p[i]; p[i] = t; continue; }
      swaps--;
    }
    for (i = 0; i < n; i++) lv[i] = p[i];
    if (Math.random() < (this.strip ? .12 : .3)) { this.flash = (Math.random() * n) | 0; lv[this.flash] = levelOf(.22 + Math.random() * .8); }
    var slow = +this.el.dataset.idle || (this.strip ? 1600 : 700);   // strip locked calmer 2026-12-14
    this.dInt = Math.min(slow * (.75 + Math.random() * .5), this.dInt * (this.strip ? 1.6 : 1.22));   // ease out toward the slow pulse
    this.dNext = now + this.dInt;
    return this.commit((now / 50) | 0);
  };

  Inst.prototype.glyphRun = function (t0, n, ms, colGap, fromBlank) {
    this.waiting = false;
    var sd = this.seed + ((Math.random() * 1000) | 0);
    this.gT0 = t0; this.gStart = []; this.gN = []; this.gMs = []; this.gBlank = fromBlank; this.gSeed = sd;
    var gap = colGap || ms * .8;
    for (var i = 0; i < this.lv.length; i++) {
      var c = i % this.cols;
      this.gStart[i] = c * gap + hash(i, 1, sd) * ms * .8;
      this.gN[i] = Math.max(2, n + Math.round((hash(i, 2, sd) - .5) * 2.4));
      this.gMs[i] = ms * (.75 + hash(i, 3, sd) * .5);
    }
    this.done = false; this.active = true;
  };
  Inst.prototype.wake = function () { this.active = true; E.kick(); };

  Inst.prototype.step = function (now) {
    var lv = this.lv, cols = this.cols, rows = this.rows, i, c, r, v, sd = this.seed;
    if (REDUCED || E.reduced) return this.settle();
    if (this.mode === "reveal") {
      if (now < this.t0) return 0;
      if (this.style === "flip") return this.stepFlip(now);
      if (this.style === "flap") return this.stepFlap(now);
      var p = (now - this.t0) / this.dur;
      if (p >= 1) { this.finish(); return 0; }
      for (r = 0; r < rows; r++) for (c = 0; c < cols; c++) {
        var along = this.dir === "x" ? c / Math.max(1, cols - 1) : r / Math.max(1, rows - 1);
        var th = along * .55 + noise(c * .35, r * .35, sd) * .45;
        v = 1 - (p * 1.6 - th) * 3.2;
        lv[r * cols + c] = levelOf(v);
      }
      return this.commit((now / 90) | 0);
    }
    if (this.mode === "hover" && this.style === "wipe") return this.stepWipe(now);
    if (this.mode === "hover") {
      var dt = Math.min(.1, (now - (this.last || now)) / 1000);
      this.p += Math.sign(this.target - this.p) * dt * 1000 / this.dur;
      this.p = Math.max(0, Math.min(1, this.p));
      for (r = 0; r < rows; r++) for (c = 0; c < cols; c++) {
        var dd = ((c / Math.max(1, cols - 1)) * .55 + (1 - r / Math.max(1, rows - 1)) * .45) * .78 + hash(c, r, sd) * .22;
        lv[r * cols + c] = levelOf((this.p * 1.5 - dd) * 3);
      }
      this.host && this.host.classList.toggle("is-dithered", this.p > .55);
      if (this.p === this.target) this.active = false;
      return this.commit(0);
    }
    if (this.mode === "glyph") {
      var left = 0, gs = this.gSeed, sh = 0;
      for (i = 0; i < lv.length; i++) {
        var local = now - this.gT0 - this.gStart[i];
        if (local < 0) { lv[i] = this.gBlank ? 0 : this.pattern[i]; left++; continue; }
        var f = Math.floor(local / this.gMs[i]);
        if (f >= this.gN[i]) { lv[i] = this.pattern[i]; continue; }
        left++; sh += f;
        var h = hash(i, f, gs);                                     // same tone mix as the flip reveal's ink
        lv[i] = h < .14 ? 0 : levelOf(.22 + hash(i, f + 77, gs) * .85);
      }
      var out = this.commit(sh + ((now / 60) | 0));
      if (!left && this.cs != null) {                            // landed at mask size -> shrink in pixel steps
        var fin = this.el.getBoundingClientRect().width / 4, steps = 4, shMs = +this.el.dataset.shrink || 320;
        if (!this.shT0) this.shT0 = now;
        var k = (now - this.shT0) / shMs;
        if (k >= 1) { this.setGlyphCell(null); this.paintFinal(); }
        else {
          var si = Math.min(steps - 1, Math.floor(k * steps)), cs = this.big + (fin - this.big) * Math.pow((si + 1) / (steps + 1), .8);
          if (Math.abs(cs - this.cs) > .01) { this.setGlyphCell(cs); this.paintFinal(); out += 16; }
          return out;
        }
      }
      if (!left) { this.done = true; this.active = false; this.startDrift(now); }
      return out;
    }
    if (this.mode === "field" && this.preset === "corner") return this.stepCorner(now);
    if (this.mode === "field") {
      var t = now / 1000, fl = (now / 120) | 0, pr = this.preset;
      if (pr === "pointer") this.pAmt += ((this.pTarget || 0) - this.pAmt) * .12;
      var cx = (cols - 1) / 2, cy = (rows - 1) / 2, R = Math.min(cols, rows) / 2;
      var pc = this.px * (this.W / this.bw) / this.S, pr2 = this.py * (this.H / this.bh) / this.S, rad = 5;
      for (r = 0; r < rows; r++) for (c = 0; c < cols; c++) {
        if (pr === "strip") {
          v = (noise(c * .45 + t * .8, r + t * .2, sd) - .38) * 2.4 + (hash(c, fl, sd) - .5) * .3;
        } else if (pr === "pointer") {
          var dp = Math.hypot(c - pc, r - pr2) / rad;
          v = noise(c * .12 + t * .05, r * .12 - t * .04, sd) * .45 - .18 + Math.max(0, 1 - dp) * this.pAmt * 1.1 + (hash(c, fl, sd) - .5) * .12;
        } else { // blob: the reference — ragged round silhouette, internal holes, drifting solid-white masses, per-frame flicker
          var dx = (c - cx) / (R + .5), dy = (r - cy) / (R + .5), edge = 1 - Math.hypot(dx, dy);
          var n1 = noise(c * .3 + t * .35, r * .3 - t * .25, sd), n2 = noise(c * .75 - t * .5, r * .75 + t * .4, sd + 7);
          var base = n1 * .5 + n2 * .65 - .55 + edge * .7;
          v = (base - .1) * 2.1 + (hash(c * 31 + r, fl, sd) - .5) * .35;          // high contrast: most cells end up off, dither or solid
          if (edge + (noise(c * .45 + t * .1, r * .45, sd + 3) - .5) * .6 < .08) v = 0;  // ragged outline
          if (noise(c * .5 - t * .3, r * .5 + t * .2, sd + 11) < .22) v = 0;         // drifting holes
        }
        lv[r * cols + c] = levelOf(v);
      }
      return this.commit(fl);
    }
    return 0;
  };

  Inst.prototype.settle = function () {   // reduced motion: jump to the end state, draw once
    if (this.mode === "reveal") this.finish();
    else if (this.mode === "glyph") { this.paintFinal(); this.done = true; }
    else if (this.mode === "hover" && this.style === "wipe") { this.wS.fill(this.target); this.wRun.fill(0); this.key.fill(-1); this.stepWipe(0); }
    else if (this.mode === "hover") { this.p = this.target; this.lv.fill(this.p ? NL - 1 : 0); this.commit(0); this.host && this.host.classList.toggle("is-dithered", !!this.p); }
    else if (this.mode === "field" && !this.frames) { var a = E.reduced; E.reduced = false; var save = REDUCED; REDUCED = false; this.step(1000); REDUCED = save; E.reduced = a; }
    this.active = false; return 0;
  };

  Inst.prototype.finish = function () {
    this.ctx.clearRect(0, 0, this.W, this.H); this.key.fill(-2); this.done = true; this.active = false;
    if (this.noCover) this.wipeContent(0, true);
    if (this.el.style.visibility === "hidden") this.el.style.visibility = "";
    this.canvas.style.visibility = "hidden";
    this.el.dispatchEvent(new CustomEvent("dither:revealed", { bubbles: true }));
  };

  Inst.prototype.replay = function () {
    if (this.mode === "reveal") { this.canvas.style.visibility = ""; this.key.fill(-1); this.live = null; if (this.style === "flip") this.prepFlip(); if (this.style === "flap") this.prepFlap(); this.paintSolid(); }
    if (this.mode === "glyph") { this.key.fill(-1); }
    this.start(performance.now()); E.kick();
  };

  /* ---------------- Engine ---------------- */
  var E = window.Dither = {
    fps: 15, reduced: false, list: [], running: false, busy: 0, busyStart: performance.now(),
    init: function (root) {
      (root || document).querySelectorAll("[data-dither]").forEach(function (el) {
        if (el.__dither) return;
        var inst = el.__dither = new Inst(el); E.list.push(inst);
        var trig = el.dataset.trigger || "view";
        if (trig.indexOf("with:") === 0) {
          var host = document.querySelector(trig.slice(5));
          if (inst.mode === "reveal") {
            // nested reveal (e.g. a heading inside a section): starts when the host's wave reaches it
            host && host.addEventListener("dither:start", function (e) {
              if (e.target !== host) return;
              var R = e.detail.inst, gb = el.getBoundingClientRect(), hb = R.el.getBoundingClientRect();
              var along = R.dir === "x" ? (gb.left - hb.left) / Math.max(1, hb.width) : (gb.top - hb.top) / Math.max(1, hb.height);
              inst.delay = Math.max(0, Math.min(1, along)) * .7 * R.dur + (+el.dataset.delay || 0);
              inst.canvas.style.visibility = ""; inst.key.fill(-1); inst.live = null; if (inst.style === "flip") inst.prepFlip(); inst.paintSolid();
              inst.start(e.detail.t0); E.kick();
            });
          } else
          host && host.addEventListener("dither:start", function (e) {
            if (e.target !== host) return;
            var R = e.detail.inst, gb = el.getBoundingClientRect(), hb = R.el.getBoundingClientRect();
            var rel = Math.min(1.15, Math.max(0, (gb.left - hb.left) / Math.max(1, hb.width)));
            var ms = R.flipMs || 65, n = (R.flips || 6) + 1;
            inst.flipMs = ms; inst.flips = n;
            inst.big = null;
            // the wave reaches x at about rel*0.7 of the spread (same formula as the reveal's cell timing)
            inst.glyphRun(e.detail.t0 + rel * .7 * R.dur, n, ms, ms * .6, true);
            inst.lv.fill(0); inst.key.fill(-1); inst.commit(0); E.kick();
          });
        }
        if (trig.indexOf("under:") === 0) {
          var cover = document.querySelector(trig.slice(6));
          inst.paintFinal(); inst.done = true; inst.dNext = inst.burstAt = 1e15;
          cover && cover.addEventListener("dither:start", function (e) { if (e.target !== cover) return; inst.active = false; inst.done = true; inst.dNext = inst.burstAt = 1e15; inst.pattern = inst.base.slice(); inst.key.fill(-1); inst.paintFinal(); });
          cover && cover.addEventListener("dither:revealed", function (e) { if (e.target !== cover) return; inst.startDrift(performance.now()); E.kick(); });
        }
        // from:#id — start data-delay ms after #id starts (any reveal, or anything that dispatches dither:start).
        // Lets a sequence overlap: each step is timed from the previous step's start.
        if (trig.indexOf("from:") === 0) {
          var prev = document.querySelector(trig.slice(5));
          prev && prev.addEventListener("dither:start", function (e) {
            if (e.target !== prev) return;
            var t0 = e.detail && e.detail.t0 || performance.now();
            if (inst.mode === "glyph") { inst.glyphRun(t0 + (+el.dataset.delay || 0), inst.flips || 6, inst.flipMs || 65, 0, true); E.kick(); return; }
            // wait with a timer (not a start delay) so the step stays invisible until it actually begins
            setTimeout(function () { inst.delay = 0; inst.start(performance.now()); E.kick(); }, (+el.dataset.delay || 0) + Math.max(0, t0 - performance.now()));
          });
        }
        // media:#id — start once that video/image has a frame to show (2s fallback), so a reveal never uncovers a blank player
        if (trig.indexOf("media:") === 0) {
          // data-wait="#id": also hold until #id has announced dither:revealed (e.g. an intro that must finish first)
          var m = document.querySelector(trig.slice(6)), fired = false, waitEl = el.dataset.wait && document.querySelector(el.dataset.wait), waiting = false;
          var go = function () {   // also waits for webfonts: later steps in the sequence measure text
            if (fired) return;
            if (waitEl && !waitEl.__revealed) {
              if (!waiting) { waiting = true; waitEl.addEventListener("dither:revealed", function w(e) { if (e.target !== waitEl) return; waitEl.removeEventListener("dither:revealed", w); waitEl.__revealed = true; go(); }); }
              return;
            }
            fired = true; inst.started = true;
            var run = function () { fontsReady = true; inst.start(performance.now()); E.kick(); };
            fontsReady || !document.fonts ? run() : document.fonts.ready.then(run);
          };
          if (!m) go();
          else if (m.tagName === "VIDEO") { if (!m.paused && m.readyState >= 3) go(); else { m.addEventListener("playing", go, { once: true }); setTimeout(go, 2000); } }
          else if (m.complete) go(); else { m.addEventListener("load", go, { once: true }); setTimeout(go, 2000); }
        }
        if (trig.indexOf("after:") === 0) {
          var src = document.querySelector(trig.slice(6));
          src && src.addEventListener("dither:revealed", function (e) { if (e.target !== src) return; inst.start(performance.now()); E.kick(); });
        }
        inst.trigger = trig;
        if (!REDUCED && inst.mode === "reveal" && /^(from|after):/.test(trig)) el.style.visibility = "hidden";
        if (REDUCED && inst.mode === "reveal" && trig !== "view") inst.settle();
        io.observe(el); ro && ro.observe(el);
      });
      (root || document).querySelectorAll("[data-dither-fade]").forEach(function (f) {
        if (f.__fade) return; f.__fade = 1;
        // fades with its nearest reveal ancestor, or with any reveal named by data-fade-with="#id" (e.g. the headline above it)
        var host = f.dataset.fadeWith ? document.querySelector(f.dataset.fadeWith) : f.parentElement && f.parentElement.closest('[data-dither="reveal"]');
        if (!host || REDUCED) return;
        f.style.opacity = "0";
        host.addEventListener("dither:start", function (e) {
          if (e.target !== host) return;
          var R = e.detail.inst, fb = f.getBoundingClientRect(), hb = host.getBoundingClientRect();
          var along = R.dir === "x" ? (fb.left - hb.left) / Math.max(1, hb.width) : (fb.top - hb.top) / Math.max(1, hb.height);
          var delay = Math.max(0, Math.min(1, along)) * .7 * R.dur + (+f.dataset.ditherFade || 250) + Math.max(0, e.detail.t0 - performance.now());
          f.style.transition = "none"; f.style.opacity = "0"; void f.offsetWidth;
          f.style.transition = "opacity 700ms ease " + Math.round(delay) + "ms"; f.style.opacity = "1";
        });
      });
      E.kick();
    },
    replay: function (el) { el.__dither && el.__dither.replay(); },
    /* Section frames (site.js): a section marked [data-frame] opens with a crosshair frame before its content plays.
       whenFramed(el, fn) runs fn now, or once el's section has opened (it announces "frame:open"). Every effect that
       starts on scroll goes through this, so the reveal plays where the visitor can see it. */
    whenFramed: function (el, fn) {
      var s = el && el.closest && el.closest("[data-frame]");
      if (!s || s.__frameOpen || !s.__framePending) return fn();
      s.addEventListener("frame:open", function () { fn(); }, { once: true });
    },
    /* shared loop for other page effects (globe, ASCII, tessellation): fn(now, dt) runs on this one
       requestAnimationFrame at up to `fps`, only while `el` is on screen and the tab is visible.
       fn returns false to sleep until E.wake(task) or until el scrolls back in. Returns the task. */
    ticker: function (el, fn, fps) {
      var t = { el: el, fn: fn, fps: fps || 60, last: 0, visible: false, awake: true, ms: 0 };
      E.tasks.push(t); tio.observe(el); return t;
    },
    wake: function (t) { t.awake = true; E.kick(); },
    tasks: [],
    kick: function () { if (!E.running) { E.running = true; requestAnimationFrame(loop); } },
    stats: function () {
      var span = (performance.now() - E.busyStart) / 1000, out = { busyPct: E.busy / 10 / Math.max(span, .001), items: [] };
      E.busy = 0; E.busyStart = performance.now();
      E.list.forEach(function (i) { out.items.push({ el: i.el, ms: i.ms, drawn: i.drawn, active: i.active && i.visible }); });
      return out;
    },
    levels: LEVELS, tiles: T
  };

  function loop(now) {
    var any = false;
    E.list.forEach(function (inst) {
      // idle glyph flicker: a short re-scramble every few seconds while visible
      if (inst.mode === "glyph" && inst.done && inst.visible && !REDUCED && !E.reduced && now >= (inst.burstAt || 1e15)) {
        if (inst.flash >= 0) { inst.lv[inst.flash] = inst.pattern[inst.flash]; inst.flash = -1; }
        inst.burstAt = inst.dNext = 1e15; inst.nextPattern();
        if (inst.strip) inst.glyphRun(now, 2, 110, 120, false);          // strip: gentle 2-flip sweep
        else inst.glyphRun(now, 3 + ((Math.random() * 2) | 0), inst.flipMs || 65, (inst.flipMs || 65) * .7, false);
      }
      if (inst.mode === "glyph" && inst.done && inst.visible && !REDUCED && !E.reduced && now >= (inst.dNext || 1e15)) {
        var t0 = performance.now(); inst.drawn = inst.driftTick(now); var ms = performance.now() - t0;
        inst.ms = inst.ms ? inst.ms * .85 + ms * .15 : ms; E.busy += ms;
      }
      if (!inst.active || !inst.visible) return;
      any = true;
      var step = 1000 / (inst.fps || E.fps);
      if (inst.mode === "hover") step = 1000 / Math.max(inst.style === "wipe" ? 40 : 24, inst.fps || E.fps);  // hover feels laggy below ~24fps
      if (now - inst.last < step - 1) return;
      var t0 = performance.now();
      inst.drawn = inst.step(now);
      var ms = performance.now() - t0;
      inst.ms = inst.ms ? inst.ms * .85 + ms * .15 : ms; E.busy += ms;
      inst.last = now; inst.frames++;
    });
    E.tasks.forEach(function (t) {
      if (!t.visible || !t.awake) return;
      any = true;
      if (now - t.last < 1000 / t.fps - 1) return;
      var dt = t.last ? Math.min(100, now - t.last) : 16, t0 = performance.now();
      if (t.fn(now, dt) === false) t.awake = false;
      var ms = performance.now() - t0; t.ms = t.ms ? t.ms * .85 + ms * .15 : ms; E.busy += ms; t.last = now;
    });
    if (any || E.list.some(function (i) { return i.mode === "glyph" && i.done && i.visible; })) requestAnimationFrame(loop); else E.running = false;
  }

  var fontsReady = !document.fonts || document.fonts.status === "loaded";
  if (!fontsReady) document.fonts.ready.then(function () { fontsReady = true; });
  var io = new IntersectionObserver(function (en) {
    en.forEach(function (e) {
      var inst = e.target.__dither; if (!inst) return;
      inst.visible = e.isIntersecting;
      if (e.isIntersecting && inst.trigger === "view" && !inst.started && e.boundingClientRect.width > 0 && e.boundingClientRect.height > 0) {
        inst.started = true;
        E.whenFramed(e.target, function () {   // wait for the section's frame to open
          // text masks are measured from word positions: wait for webfonts so the mask matches the final type
          if (fontsReady) { inst.start(performance.now()); E.kick(); }
          else document.fonts.ready.then(function () { fontsReady = true; if (inst.mode === "reveal" && inst.style === "flip") inst.prepFlip(); inst.paintSolid && inst.mode === "reveal" && inst.paintSolid(); inst.start(performance.now()); E.kick(); });
        });
      }
    });
    E.kick();
  }, { threshold: .15 });
  // tickers wake 100px before their element scrolls on screen. Measured with getBoundingClientRect on scroll / resize
  // (an IntersectionObserver only prompts a re-measure for layout changes): rootMargin is ignored in cross-origin
  // iframes (the Webflow Designer), so it can't be used for this.
  function nearView(el) {
    var r = el.getBoundingClientRect(), m = 100;
    return (r.width > 0 || r.height > 0) && r.bottom > -m && r.top < innerHeight + m && r.right > -m && r.left < innerWidth + m;
  }
  function measureTasks() {
    E.tasks.forEach(function (t) { var v = nearView(t.el); if (v !== t.visible) { t.visible = v; if (v) { t.awake = true; t.last = 0; } } });
    E.kick();
  }
  var taskTick = false;
  function pokeTasks() { if (!taskTick) { taskTick = true; requestAnimationFrame(function () { taskTick = false; measureTasks(); }); } }
  addEventListener("scroll", pokeTasks, { passive: true }); addEventListener("resize", pokeTasks);
  var tio = new IntersectionObserver(measureTasks);
  // on resize, a glyph still waiting for its turn (after/with/from triggers) stays empty instead of drawing its pattern
  var ro = window.ResizeObserver ? new ResizeObserver(function (en) {
    en.forEach(function (e) { var i = e.target.__dither; if (!i) return; i.resize(); if (i.mode === "reveal" && !i.done) i.paintSolid(); if (i.mode === "glyph") { if (i.waiting) { i.lv.fill(0); i.key.fill(-1); i.commit(0); } else i.paintFinal(); } if (i.mode === "field") i.active = true; });
    E.kick();
  }) : null;

  // content added later (CMS "load more", injected components) gets set up when it arrives;
  // content that is hidden and later shown (tabs, sliders, interactions) starts when it becomes visible with a size
  var mo = window.MutationObserver ? new MutationObserver(function (ms) {
    if (E._moq) return; E._moq = true;
    requestAnimationFrame(function () {
      E._moq = false;
      for (var a = 0; a < ms.length; a++) for (var b = 0; b < ms[a].addedNodes.length; b++) {
        var nd = ms[a].addedNodes[b];
        if (nd.nodeType === 1 && (nd.matches("[data-dither],[data-dither-fade]") || nd.querySelector("[data-dither],[data-dither-fade]"))) { E.init(); return; }
      }
    });
  }) : null;
  function boot() { E.init(); mo && mo.observe(document.body, { childList: true, subtree: true }); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
