/*
  Demo-only helpers for the prototype page (not part of the package; Webflow doesn't load this).
  - [data-reload]: restarts the page from the top, so the load effects replay.
  - [data-menu-preview]: a switch in the menu between the present nav and the future one ("Vehicles"),
    through the menu's "menu:future" event.
*/
(function () {
  function init() {
    document.querySelectorAll("[data-reload]").forEach(function (el) {
      el.addEventListener("click", function (e) {
        e.preventDefault();
        try { history.scrollRestoration = "manual"; } catch (_) {}
        window.scrollTo(0, 0);
        location.reload();
      });
    });

    var m = document.querySelector("[data-menu]"), sw = m && m.querySelector("[data-menu-preview]"), g = m && m.querySelector("[data-menu-future]");
    if (!sw || !g) return;
    function label() { var on = !g.hidden; sw.setAttribute("aria-pressed", on); sw.textContent = on ? "Preview: future nav (on)" : "Preview: future nav"; }
    label();
    sw.addEventListener("click", function () {
      m.dispatchEvent(new CustomEvent("menu:future", { detail: g.hidden }));
      label();
    });
  }
  // after the package's own init (registered first)
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
