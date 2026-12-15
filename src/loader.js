/* Loads each heavy effect only on pages that use it. The files sit next to starfish.core.min.js on the CDN,
   so the base URL is taken from this script's own src. Each effect starts itself when it arrives. */
(function () {
  var me = document.currentScript, base = me && me.src ? me.src.replace(/[^\/]*$/, "") : "";
  var FX = [
    ['[data-fx="globe"]', "fx-globe.min.js"],
    ['[data-fx="tess"]', "fx-tess.min.js"],
    ['[data-fx="ascii-earth"]', "fx-earth.min.js"],
    ["[data-otter-ascii]", "fx-otter-ascii.min.js"]
  ];
  var done = {};
  function load() {
    FX.forEach(function (f) {
      if (done[f[1]] || !document.querySelector(f[0])) return;
      done[f[1]] = 1;
      var s = document.createElement("script"); s.src = base + f[1]; s.defer = true; document.head.appendChild(s);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load); else load();
  window.Starfish = { loadEffects: load };   // call again after adding effect markup later (CMS load-more, etc.)
})();
