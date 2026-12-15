/*
  Wireframe orbit globe (after the reference): an outline circle plus great-circle rings, with labels floating
  on an invisible shell just outside the globe.

  - The globe tumbles steadily about a near-horizontal axis, so labels travel in vertical-ish loops and cross the
    globe's outline at the top and bottom. Each label keeps its own horizontal lane, so it never reaches the
    panel's sides.
  - Each label hangs outward from its anchor (its inner end sits on the anchor).
  - A label whose anchor is round the back is hidden by the globe itself: the part over the globe's disc is masked
    out, the part outside the outline stays visible. Because the shell is larger than the globe, a label starts
    outside the outline and slides in behind it, so the edge sweeps across it (and back out on the other side).
  - When the panel opens, each label appears as a thin line and opens from its centre (tagIn in CSS).
  - Rings turn a little faster than the labels drift; the ring cage is rigid, so it never bunches up.

  <div class="orbit" data-fx="globe" data-scale=".85" data-shell="1.15" data-speed=".45" data-ring-speed=".75">
    <button class="tag" data-tag="0" data-a=".45" data-phase="0">…</button>
      data-a: position along the rotation axis (-1..1, sets the label's horizontal lane)
      data-phase: starting angle round the axis (deg)
  </div>
  Runs on the dither engine's shared loop (only while on screen); static frame for reduced motion.
*/
(function () {
  var REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // an equator plus rings inclined 55deg, spaced evenly round it
  var RINGS = [[0, 1, 0], [0.77, 0.574, 0.28], [-0.628, 0.574, 0.527], [-0.142, 0.574, -0.807]];
  function norm(v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function basis(n) { n = norm(n); var a = Math.abs(n[0]) < .9 ? [1, 0, 0] : [0, 1, 0], u = norm(cross(n, a)); return [u, cross(n, u)]; }
  // rotate p about unit axis k by angle t (Rodrigues)
  function rotAxis(p, k, t) {
    var c = Math.cos(t), s = Math.sin(t), kx = cross(k, p), kd = dot(k, p) * (1 - c);
    return [p[0] * c + kx[0] * s + k[0] * kd, p[1] * c + kx[1] * s + k[1] * kd, p[2] * c + kx[2] * s + k[2] * kd];
  }
  function hex(c) { c = c.replace("#", ""); return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)]; }

  function Globe(el) {
    var self = this, d = el.dataset;
    this.el = el; this.rgb = hex(d.color || "#f4f2ef");
    this.scale = +d.scale || .85; this.shell = +d.shell || 1.15;
    this.speed = +d.speed || .45; this.ringSpeed = +d.ringSpeed || .75;          // rad/s, constant
    var al = (+d.axis || 12) * Math.PI / 180;                                      // axis tilt from horizontal (deg)
    this.A = [Math.cos(al), Math.sin(al), 0]; this.B = [-Math.sin(al), Math.cos(al), 0]; this.C = [0, 0, 1];
    this.rings = RINGS.map(basis);
    // fixed pre-tilt of the ring cage so the rings don't sit symmetric to the spin axis
    this.rings = this.rings.map(function (b) { return [rotAxis(b[0], [0, 1, 0], .6), rotAxis(b[1], [0, 1, 0], .6)]; });
    this.th = 0; this.thR = 0; this.last = 0;
    this.cv = document.createElement("canvas"); this.cv.setAttribute("aria-hidden", "true");
    this.cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    el.insertBefore(this.cv, el.firstChild); this.ctx = this.cv.getContext("2d");
    this.tags = [].slice.call(el.querySelectorAll(".tag[data-a]")).map(function (t) {
      var a = Math.max(-.95, Math.min(.95, +t.dataset.a || 0));
      return { el: t, a: a, r: Math.sqrt(1 - a * a), ph: (+t.dataset.phase || 0) * Math.PI / 180 };
    });
    this.resize();
    if (window.ResizeObserver) new ResizeObserver(function () { self.resize(); self.draw(); }).observe(el);
    // labels open (line -> box) once the panel has opened
    var card = el.closest("[data-open]");
    var intro = function () {
      self.tags.forEach(function (T, i) {
        setTimeout(function () { T.el.classList.remove("tag--pre"); if (!REDUCED) T.el.classList.add("tag--in"); }, REDUCED ? 0 : 250 + i * 180);
      });
    };
    if (card && !card.classList.contains("is-open") && !REDUCED) {
      this.tags.forEach(function (T) { T.el.classList.add("tag--pre"); });
      card.addEventListener("dither:revealed", function go(e) { if (e.target !== card) return; card.removeEventListener("dither:revealed", go); intro(); });
    }
    if (REDUCED) { this.draw(); return; }
    if (window.Dither && Dither.ticker) Dither.ticker(el, function (now) { return self.tick(now); }, 30);
    else { var loop = function (now) { self.tick(now); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
  }

  Globe.prototype.resize = function () {
    var b = this.el.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = b.width; this.h = b.height; this.cv.width = Math.round(b.width * dpr); this.cv.height = Math.round(b.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.R = (Math.min(this.w, this.h) / 2 - 1.5) * this.scale; this.cx = this.w / 2; this.cy = this.h / 2;
  };

  Globe.prototype.tick = function (now) {
    var dt = this.last ? Math.min(.1, (now - this.last) / 1000) : 0; this.last = now;
    this.th += this.speed * dt; this.thR += this.ringSpeed * dt;                  // steady, no easing
    this.draw();
    return true;
  };

  Globe.prototype.draw = function () {
    var c = this.ctx, R = this.R, rgb = this.rgb.join(","), N = 96, k, i, A = this.A, self = this;
    c.clearRect(0, 0, this.w, this.h); c.lineWidth = 1;
    c.strokeStyle = "rgba(" + rgb + ",.9)"; c.beginPath(); c.arc(this.cx, this.cy, R, 0, 6.2832); c.stroke();
    for (k = 0; k < this.rings.length; k++) {
      var U = rotAxis(this.rings[k][0], A, this.thR), V = rotAxis(this.rings[k][1], A, this.thR);
      for (var pass = 0; pass < 2; pass++) {            // back halves faint, front halves solid
        c.strokeStyle = "rgba(" + rgb + "," + (pass ? .85 : .28) + ")"; c.beginPath(); var pen = false;
        for (i = 0; i <= N; i++) {
          var t = i / N * 6.2832, ct = Math.cos(t), st = Math.sin(t);
          var x = U[0] * ct + V[0] * st, y = U[1] * ct + V[1] * st, z = U[2] * ct + V[2] * st, front = z >= 0;
          if (front === !!pass) { var X = this.cx + x * R, Y = this.cy - y * R; pen ? c.lineTo(X, Y) : c.moveTo(X, Y); pen = true; } else pen = false;
        }
        c.stroke();
      }
    }
    // labels: anchor on the shell, rotating round the axis A
    var S = R * this.shell, B = this.B, C = this.C, L = [];
    for (i = 0; i < this.tags.length; i++) {
      var T = this.tags[i], ang = T.ph + this.th, ca = Math.cos(ang), sa = Math.sin(ang);
      var px = T.a * A[0] + T.r * (ca * B[0] + sa * C[0]), py = T.a * A[1] + T.r * (ca * B[1] + sa * C[1]), pz = T.a * A[2] + T.r * (ca * B[2] + sa * C[2]);
      T.w = T.el.offsetWidth; T.h = T.el.offsetHeight; T.z = pz;
      // the label hangs outward from its anchor (the end nearest the globe sits on the anchor), so when the anchor
      // crosses to the back the whole label is still outside the outline and the edge then sweeps across it
      // Only near the edge, though: near the middle the outward direction flips as the anchor passes the centre,
      // so there the label simply centres on its anchor (no sideways swing).
      var ax = px * S, ay = -py * S, al = Math.hypot(ax, ay) || 1, u = Math.max(0, Math.min(1, (al / S - .55) / .4)), hang = u * u * (3 - 2 * u);
      T.tx = this.cx + ax - T.w / 2 + ax / al * T.w / 2 * hang; T.ty = this.cy + ay - T.h / 2 + ay / al * T.h / 2 * hang;
      L.push(T);
    }
    // rare overlaps between visible labels: nudge apart vertically
    L.sort(function (a, b) { return a.ty - b.ty; });
    for (i = 0; i < L.length; i++) for (k = i + 1; k < L.length; k++) {
      var P = L[i], Q = L[k];
      if (P.z > 0 && Q.z > 0 && P.tx < Q.tx + Q.w + 6 && Q.tx < P.tx + P.w + 6) { var need = P.ty + P.h + 6 - Q.ty; if (need > 0) { P.ty -= need / 2; Q.ty += need / 2; } }
    }
    L.forEach(function (T) {
      T.el.style.transform = "translate(" + T.tx.toFixed(1) + "px," + T.ty.toFixed(1) + "px)";
      // behind: the globe hides whatever part of the label is over its disc
      var m = "";
      if (T.z < 0) {
        var mx = (self.cx - T.tx).toFixed(1), my = (self.cy - T.ty).toFixed(1);
        m = "radial-gradient(circle " + R.toFixed(1) + "px at " + mx + "px " + my + "px, transparent " + (R - .5).toFixed(1) + "px, #000 " + (R + .5).toFixed(1) + "px)";
      }
      if (m !== T.m) { T.m = m; T.el.style.webkitMaskImage = T.el.style.maskImage = m; }
      var back = T.z < 0;
      if (back !== T.back) { T.back = back; T.el.style.pointerEvents = back ? "none" : ""; T.el.tabIndex = back ? -1 : 0; T.el.style.zIndex = back ? 1 : 3; }
    });
  };

  function init() { document.querySelectorAll('[data-fx="globe"]').forEach(function (el) { if (!el.__globe) el.__globe = new Globe(el); }); }
  window.StarfishGlobe = { init: init };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
