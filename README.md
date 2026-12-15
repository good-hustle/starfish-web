# starfish-web

Effects and page behaviours for the Starfish Space Webflow site: the dither engine, the intro and section frames, nav and menu, the capability carousel, and four heavy effects that load only where they're used.

## Use in Webflow

Site settings → Custom code → **Footer code** (once, site-wide):

```html
<script src="https://cdn.jsdelivr.net/gh/<org>/starfish-web@v0.1.0/dist/starfish.core.min.js" defer></script>
```

And in **Head code**, before anything renders (the behaviour styles, and the classes that hold the nav and hero for the intro):

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/<org>/starfish-web@v0.1.0/dist/starfish.min.css">
<script>document.documentElement.classList.add("nav-wait","intro-pending")</script>
```

That's all. `starfish.min.css` carries every state the scripts set (`.is-open`, `.is-on`, `html.intro-*`, …), the section-frame curtain, the menu and card openings and the elements the scripts create, so Webflow classes only need layout. Keep the stylesheet in the head, not the footer: the intro classes must apply before the first paint. The core (17 KB gzip) loads `fx-globe`, `fx-tess`, `fx-earth` and `fx-otter-ascii` from the same folder only on pages that contain their markup. Everything is configured with data attributes: see [docs/ATTRIBUTES.md](docs/ATTRIBUTES.md).

Always pin a version tag (`@v0.1.0`), never `@main`, so a push can't change the live site. To release: bump `version` in package.json, `npm run build`, commit `dist/`, tag `vX.Y.Z`, push the tag, then update the tag in Webflow and publish.

## Develop

```sh
npm install
npm run build      # dist/*.min.js + dist/starfish.min.css, prints sizes
npm run demo       # serves the homepage prototype running on dist/
```

`demo/` is the approved prototype, wired to the built files. Use it to check a change before releasing.

## Layout

```
src/core.js          entry: dither engine + page behaviours + effect loader
src/dither.js        the dither / pixel-glyph engine
src/site.js          intro, section frames, nav, menu, carousel, link hovers, …
src/loader.js        loads the heavy effects on demand
src/fx/*.js          globe, tessellation, ASCII Earth, Otter ASCII
src/starfish.css     behaviour styles (states, curtains, generated elements)
docs/ATTRIBUTES.md   the attribute contract with the Webflow components
```

## Still to do before the build

- Fixed IDs (`#intro`, `#hero-panel`, `#hero-kick`, `#menu`) become attributes.
- Otter ASCII: move rendering to a Web Worker (OffscreenCanvas), or cut the grid.
- Remove prototype-only helpers (`data-reload`, `data-menu-preview`).
- Fix the phone "Proven in orbit" headline overflow.
