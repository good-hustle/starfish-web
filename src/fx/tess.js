/*
  Starfish FX — Triangle tessellation reveal
  Usage:
    <div data-fx="tess" data-src="image.jpg"
         data-cols="8" data-rows="8"
         data-base="0,6 1,3 ..."      (cells shown at rest: "col,row" pairs)
         data-radius="170"></div>     (hover reveal radius in px at 1440 design width)
  Lattice: equilateral triangles with vertical edges. Cell (c,r) spans column c and
  half-rows r..r+2; (c+r) even points left, odd points right.
  On first view the resting cells assemble in a cascade; the pointer reveals the
  hidden cells around it, leaving a short trail. Pauses offscreen and when settled.
*/
(function () {
  var REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  function Tess(el) {
    var ds = el.dataset, self = this;
    this.el = el;
    this.cols = +ds.cols || 8;
    this.rows = +ds.rows || 8;
    this.radius = +ds.radius || 170;
    this.gap = +ds.gap || 2.5;
    this.linger = 650;
    this.base = {};
    (ds.base || "").trim().split(/\s+/).forEach(function (p) { if (p) self.base[p] = 1; });
    // data-base-grid="cols,rows": data-base is drawn on that coarser lattice and mapped onto the finer one
    this.baseGrid = ds.baseGrid ? ds.baseGrid.split(",").map(Number) : null;

    this.canvas = document.createElement("canvas");
    this.canvas.setAttribute("aria-hidden", "true");
    this.canvas.style.cssText = "display:block;width:100%;height:100%";
    el.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d");

    this.img = new Image();
    this.img.decoding = "async";
    this.img.onload = function () { self.ready = true; self.kick(); };
    this.img.src = ds.src;

    this.cells = [];
    for (var c = 0; c < this.cols; c++) for (var r = 0; r < this.rows; r++) {
      this.cells.push({ c: c, r: r, left: (c + r) % 2 === 0, base: !!this.base[c + "," + r],
        v: 0, hov: 0, hold: -1e9, delay: 0 });
    }
    this.mx = -1e4; this.my = -1e4; this.inside = false;
    this.px = 0; this.py = 0; this.tpx = 0; this.tpy = 0;
    this.started = false; this.running = false; this.visible = false;

    el.addEventListener("pointermove", function (e) {
      var b = self.canvas.getBoundingClientRect();
      self.mx = e.clientX - b.left; self.my = e.clientY - b.top; self.inside = true;
      self.tpx = (self.mx / b.width - .5); self.tpy = (self.my / b.height - .5);
      self.kick();
    });
    el.addEventListener("pointerleave", function () { self.inside = false; self.tpx = self.tpy = 0; self.kick(); });

    if (window.ResizeObserver) new ResizeObserver(function () { self.resize(); self.kick(); }).observe(el);
    if (window.IntersectionObserver) new IntersectionObserver(function (en) {
      self.visible = en[0].isIntersecting;
      if (self.visible && !self.started) {   // after the section's frame has opened
        var go = function () { if (!self.started) self.start(); };
        window.Dither && Dither.whenFramed ? Dither.whenFramed(el, go) : go();
      }
      if (self.visible) self.kick();
    }, { threshold: .25 }).observe(el);
    else { this.visible = true; this.start(); }
    this.resize();
  }

  Tess.prototype.start = function () {
    this.started = true;
    var now = performance.now(), self = this;
    // cascade: base cells assemble from the top-right, with jitter
    this.cells.forEach(function (k) {
      k.delay = now + (REDUCED ? 0 : 120 + (self.cols - k.c) * 70 + k.r * 45 + Math.random() * 220);
    });
  };

  Tess.prototype.resize = function () {
    var b = this.el.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = b.width; this.h = b.height;
    this.canvas.width = Math.round(b.width * dpr); this.canvas.height = Math.round(b.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // lattice sized to fill the box: cols * colW = w ; (rows+1) * halfH = h
    this.colW = this.w / this.cols;
    this.halfH = this.colW / (Math.sqrt(3) / 2) / 2;
    this.scale = this.w / 913;
    if (this.baseGrid) {
      var oc = this.baseGrid[0], ocw = this.w / oc, ohh = ocw / (Math.sqrt(3) / 2) / 2, bs = this.base, me = this;
      var olds = Object.keys(bs).map(function (s) { var a = s.split(",").map(Number); return me.triAt(a[0], a[1], (a[0] + a[1]) % 2 === 0, ocw, ohh); });
      var sgn = function (p, a, b) { return (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]); };
      this.cells.forEach(function (k) {
        var p = me.tri(k), q = [(p[0][0] + p[1][0] + p[2][0]) / 3, (p[0][1] + p[1][1] + p[2][1]) / 3];
        k.base = olds.some(function (t) { var d1 = sgn(q, t[0], t[1]), d2 = sgn(q, t[1], t[2]), d3 = sgn(q, t[2], t[0]); return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)); });
      });
    }
    // cells under elements matched by data-avoid never light up on hover (keeps copy legible)
    var sel = this.el.dataset.avoid, self = this;
    this.cells.forEach(function (k) { k.avoid = false; });
    if (sel) document.querySelectorAll(sel).forEach(function (a) {
      var r = a.getBoundingClientRect(), pad = 10;
      var x0 = r.left - b.left - pad, x1 = r.right - b.left + pad, y0 = r.top - b.top - pad, y1 = r.bottom - b.top + pad;
      self.cells.forEach(function (k) {
        var p = self.tri(k), mnx = Math.min(p[0][0], p[2][0]), mxx = Math.max(p[0][0], p[2][0]), mny = p[0][1], mxy = p[1][1];
        if (mxx > x0 && mnx < x1 && mxy > y0 && mny < y1 && !k.base) k.avoid = true;
      });
    });
  };

  Tess.prototype.triAt = function (c, r, left, cw, hh) {
    var x0 = c * cw, x1 = x0 + cw, y0 = r * hh, ym = y0 + hh, y1 = y0 + 2 * hh;
    return left ? [[x1, y0], [x1, y1], [x0, ym]] : [[x0, y0], [x0, y1], [x1, ym]];
  };
  Tess.prototype.tri = function (k) { return this.triAt(k.c, k.r, k.left, this.colW, this.halfH); };

  Tess.prototype.kick = function () {
    var self = this;
    if (window.Dither && Dither.ticker) {   // shared page loop; sleeps when nothing moves
      if (!this.task) this.task = Dither.ticker(this.el || this.canvas, function (t) { return !!self.frame(t); }, 60);
      else Dither.wake(this.task);
      return;
    }
    if (this.running || !this.visible) return;
    this.running = true; var self = this;
    requestAnimationFrame(function loop(t) {
      var busy = self.frame(t);
      if (busy && self.visible) requestAnimationFrame(loop); else self.running = false;
    });
  };

  function ease(x) { return 1 - Math.pow(1 - x, 3); }

  Tess.prototype.frame = function (now) {
    var ctx = this.ctx, w = this.w, h = this.h, busy = false, self = this;
    ctx.clearRect(0, 0, w, h);
    if (!this.ready || !this.started) return true;

    // parallax drift toward pointer
    this.px += (this.tpx - this.px) * .08; this.py += (this.tpy - this.py) * .08;
    if (Math.abs(this.tpx - this.px) > .001 || Math.abs(this.tpy - this.py) > .001) busy = true;

    // cover-fit image with a little overscan for parallax
    var iw = this.img.naturalWidth, ih = this.img.naturalHeight, over = 1.08;
    var s = Math.max(w / iw, h / ih) * over, dw = iw * s, dh = ih * s;
    var dx = (w - dw) / 2 - this.px * (dw - w) * .9, dy = (h - dh) / 2 - this.py * (dh - h) * .9;

    var R = this.radius * this.scale, g = this.gap * this.scale;

    // faint lattice while hovering
    var gridA = 0;
    this.cells.forEach(function (k) { gridA = Math.max(gridA, k.hov); });

    for (var i = 0; i < this.cells.length; i++) {
      var k = this.cells[i], p = this.tri(k);
      var cx = (p[0][0] + p[1][0] + p[2][0]) / 3, cy = (p[0][1] + p[1][1] + p[2][1]) / 3;
      var d = Math.hypot(cx - this.mx, cy - this.my);
      if (this.inside && d < R && !k.avoid) k.hold = now;
      var near = now - k.hold < this.linger;
      var target = (k.base && now >= k.delay) || (near && now >= k.delay) ? 1 : 0;
      var hovT = near ? 1 - Math.min(1, d / (R * 1.4)) : 0;
      var rate = target > k.v ? .14 : .07;
      k.v += (target - k.v) * rate; if (Math.abs(target - k.v) < .002) k.v = target; else busy = true;
      k.hov += (hovT - k.hov) * .15; if (Math.abs(hovT - k.hov) > .002) busy = true; else k.hov = hovT;
      if (near) busy = true;
      if (!k.base && now < k.delay) busy = true;
      if (k.base && now < k.delay) busy = true;

      // outline of empty lattice cells near the pointer
      if (k.v < .99 && gridA > .01 && !k.avoid) {
        var ga = .16 * Math.max(0, 1 - d / (R * 2.2)) * gridA;
        if (ga > .005) {
          ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); ctx.lineTo(p[1][0], p[1][1]); ctx.lineTo(p[2][0], p[2][1]); ctx.closePath();
          ctx.strokeStyle = "rgba(255,121,0," + ga.toFixed(3) + ")"; ctx.lineWidth = 1; ctx.stroke();
        }
      }
      if (k.v <= .003) continue;

      var e = ease(k.v), sc = .55 + .45 * e;
      // inset each triangle toward its centroid by the gap
      var q = p.map(function (pt) {
        var vx = pt[0] - cx, vy = pt[1] - cy, L = Math.hypot(vx, vy), f = Math.max(0, (L - g * 1.7) / L) * sc;
        return [cx + vx * f, cy + vy * f];
      });
      ctx.save();
      ctx.globalAlpha = Math.min(1, e * 1.15);
      ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]); ctx.lineTo(q[1][0], q[1][1]); ctx.lineTo(q[2][0], q[2][1]); ctx.closePath();
      ctx.clip();
      ctx.drawImage(this.img, dx, dy, dw, dh);
      // revealed-by-pointer cells read slightly brighter, resting cells slightly dimmer when another is lit
      if (k.hov > .01) { ctx.fillStyle = "rgba(255,170,110," + (.14 * k.hov).toFixed(3) + ")"; ctx.fill(); }
      if (!k.base) { ctx.fillStyle = "rgba(13,13,13," + (.18 * (1 - k.hov)).toFixed(3) + ")"; ctx.fill(); }
      ctx.restore();
    }
    return busy;
  };

  function init(root) {
    (root || document).querySelectorAll('[data-fx="tess"]').forEach(function (el) { if (!el.__tess) el.__tess = new Tess(el); });
  }
  window.StarfishTess = { init: init };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { init(); }); else init();
})();
