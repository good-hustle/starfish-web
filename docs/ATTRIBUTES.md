# Attribute reference

Every effect is set up with `data-*` attributes. In Webflow, add them under **Element settings → Custom attributes** (without the `data-` prefix being special: type the full name, e.g. `data-dither`). Component properties can be bound to attribute values, so editors change copy and settings without touching the effect.

Defaults in **bold** are the locked settings (see the effects spec in the Starfish project). Leave an attribute off to get its default.

`#id` values refer to another element's ID (Webflow: Element settings → ID).

---

## 1. Dither engine — `data-dither`

| Value | What it is |
|---|---|
| `reveal` | Element is uncovered by a band of flipping tiles (headlines, media, buttons, rows). |
| `glyph` | 4×4 pixel glyph next to a headline, or a one-row label strip (`data-shape="strip"`). Drifts and bursts forever. |
| `hover` | Inside a button: tile wipe on hover (`data-style="wipe"`). |
| `field` | Ambient data stream (`data-preset="corner"`): footer, "More missions", menu contact side. |

### Common options

| Attribute | Values | Default | Notes |
|---|---|---|---|
| `data-cell` | px | **18** (reveal), 13 (strip), 16 (button) | Cell size. |
| `data-color` | hex | page bg | Cover colour (reveal), tile colour (glyph/field), wipe colour (hover). |
| `data-ink` | hex | — | Flip tile colour for `reveal`. |
| `data-dir` | `x` · `y` | `y` | Wave direction. Headlines use `x`. |
| `data-duration` | ms | **1350** (flip), **700** (media) | Total spread of the wave. |
| `data-flips` / `data-flipms` | n / ms | **8 / 65** | Flips per cell / ms per flip. |
| `data-delay` | ms | 0 | Used with `from:` triggers. |
| `data-fps` | n | 15 (30 for flip/field) | Frame-rate cap. |
| `data-seed` | n | random | Makes a strip/glyph pattern stable between visits. |

### `reveal` options

| Attribute | Values | Default | Notes |
|---|---|---|---|
| `data-style` | `flip` · `fade` · `flap` | `fade` | **Headlines and media use `flip`.** `flap` = split-flap letters. |
| `data-content` | `media` | — | Section mode: only media (img/video/svg, or `data-dither-ink` children) is covered; empty background has no effect. |
| `data-cover` | `none` | solid | No solid cover: tiles flip over whatever is behind (video, glass) and the content is wiped in behind them. Use over video/glass. |
| `data-bridge` | cells | 3 | Gaps up to this many cells (word spaces) are joined into one mask band. |
| `data-trigger` | see below | `view` | When it starts. |

### `data-trigger`

| Value | Starts… |
|---|---|
| `view` | When scrolled into view, and after its section frame has opened (see `data-frame`). |
| `manual` | Never by itself. Call `Dither.replay(el)`. |
| `after:#id` | When `#id` has finished revealing. |
| `with:#id` | When `#id`'s wave reaches this element. |
| `under:#id` | Sits under `#id`'s mask (glyph beside a headline). |
| `from:#id` | `data-delay` ms after `#id` **starts** (overlapping sequences). Invisible until then. |
| `media:#id` | Once that video/image has a frame to show. Add `data-wait="#id2"` to also wait for `#id2` to finish. |

### `glyph` options

| Attribute | Default | Notes |
|---|---|---|
| `data-pattern` | — | 16 brightness values 0..1, comma-separated (4×4). |
| `data-patterns` | — | Fixed set of formations, `|`-separated, instead of reshuffles. |
| `data-shape` | — | `strip` = one row (section label strip). |
| `data-idle` | **700** (glyph), **1600** (strip) | ms between slow drift ticks. |
| `data-burst` | **2600** (glyph), **6500** (strip) | ms between bursts (±30%). |

### `hover` options (buttons)

| Attribute | Default | Notes |
|---|---|---|
| `data-style` | corner | **`wipe`** for all buttons. |
| `data-rest` | — | Button colour after the wipe passes (hover colour). |
| `data-spread` | **210** | ms for the band to cross. |
| `data-host` | `a,button` | Element whose hover/focus triggers it. |

### `field` options (data stream)

| Attribute | Default | Notes |
|---|---|---|
| `data-preset` | — | **`corner`**. |
| `data-anchor` | `br` | `br` · `bl` · `bottom`. |
| `data-reach` | **.6** | Zone size, 0..1. Footer **.15**. |
| `data-activity` | **.8** | 0..1. Footer **.05**. |
| `data-life` | **600** | Mean ms a cell stays. |
| `data-quiet` / `data-quiet-every` | **900 / 6500** | Empty beat length / interval. `data-quiet="0"` turns it off. |
| `data-pointer` | false | `true` = also spawn around the cursor. |
| `data-radius` | — | Cursor radius px (**50**). |
| `data-pointer-activity` | 1.4 | Cursor area's own rate, 0..2 (**1.2**). |
| `data-host` | `section,footer` | Element that listens for the cursor. |

### Fades that follow a reveal

| Attribute | Notes |
|---|---|
| `data-dither-fade` | Plain opacity fade (body copy). Value = extra delay in ms. Fades when the parent reveal's wave reaches it. |
| `data-fade-with="#id"` | Fade together with any other reveal instead of a parent. |
| `data-dither-ink` | Marks a non-media child as "media" for `data-content="media"`. |

### Events and API

- Events (bubble): `dither:start`, `dither:revealed`.
- `Dither.init(root?)` (runs automatically; also picks up elements added later), `Dither.replay(el)`, `Dither.whenFramed(el, fn)`, `Dither.ticker(el, fn, fps)`, `Dither.reduced`.

---

## 2. Page behaviours (`starfish.core`)

| Attribute | On | What it does |
|---|---|---|
| `data-frame` | section | Held behind a curtain until its top passes 75% of the screen; a crosshair line opens it horizontally, then it fires `frame:open`. Everything inside that starts on view waits for it. |
| `data-open` | element | Adds `.is-open` once (CSS does the animation). Value: empty (on view), `from:#id` (+`data-open-delay` ms), or `after:#id`. Fires `dither:start` / `dither:revealed`. |
| `data-reveal` | element | Plain fade-in on view; with `data-count="2000"` (+`data-suffix="+"`) counts up. |
| `data-autopause` | video | Plays only while on screen. `data-start="5.5"` = first play starts at that second. `data-still` = time shown for reduced motion. |
| `data-carousel` | section | Capability carousel. Children: `[data-slide]` (one per item), `[data-tag="n"]` (anything that selects item n: globe labels, index numbers), `[data-prev]`, `[data-next]`, optional `[data-index]`, optional `[data-clip]` wrappers around one `<video>` each. With clips, each clip plays once then advances (after the last it goes back to the first). A new clip cross-fades in over the last (`data-duration` ms on the clip, default 900); give the clip `data-dither="reveal"` plus its dither settings and `data-trigger="manual"` to wipe it in with a dither flip instead; hovering the `[data-hold]` element (the card) holds it, and each `[data-progress][data-tag="n"]` gets `--p` (0..1) while clip n plays. |
| `data-navfx` | link | `frame` = corner-tick hover (top nav). `decode` = the title scrambles then locks in (menu rows; scrambles the row's `[data-menu-title]`). |
| `data-flapboard="from:#id"` | text | Split-flap text, `data-delay` ms after `#id` starts. |
| `data-intro` | overlay | Hero intro: crosshairs split from the centre and open a frame onto the page, then it fires `dither:revealed` (the hero video waits with `data-wait="#<its id>"`). Needs a `[data-intro-frame]` child. Skipped for reduced motion or when the page loads scrolled down. |
| `data-intro-xh` | crosshair | Rides a corner of the intro frame while it opens (fixed screen-corner crosshairs). |
| `data-past="#id"` | element | Adds `.is-past` while `#id`'s bottom edge is above **0.5** of the screen height (`data-past-at`, 0..1), so CSS can restyle it once that section has mostly scrolled away (the fixed crosshairs turn cyan past the hero). |
| `data-nav="from:#id"` | navbar | Held above the screen (`html.nav-wait`) until `#id` starts (the hero's glass panel), or the visitor scrolls. |
| `data-nav-shape` | navbar background | Cut to one glass outline: strip plus centred tab, rebuilt on resize. |
| `data-line="from:#id"` | hero | Its `[data-line-rule]` draws out from the centre and its `[data-line-xh]` crosshairs appear when `#id` (the headline) starts. |
| `data-shine` | text | Every 6–10 s an orange gradient slides through the letters, after its reveal. |
| `data-menu` | overlay | The menu. Opened by `[data-menu-toggle]` (gets `aria-expanded`). Parts: `[data-menu-title]` (row titles, flip in one by one), `[data-menu-num]` (row numbers, renumbered), glyph strips replay, field streams start. Layout parts by class: `.menu__panel`, `.menu__frame` (4 `.xh`), `.menu__contact`, `.menu__sub`, `.menu__plus`. |
| `data-menu-close` | link in menu | Closes the menu, then scrolls to the link's target. |
| `data-menu-future` | menu group | Future-state "Vehicles" group (hidden at launch; on with `?vehicles`). Replaces the item marked `data-menu-present`. A script can switch it with `menu.dispatchEvent(new CustomEvent("menu:future", {detail: true}))` on `[data-menu]` (the demo's preview switch does this). |

---

## 3. Heavy effects (loaded only when their markup is on the page)

### Orbit globe — `data-fx="globe"` (fx-globe, 2.3 KB gzip)

| Attribute | Default | Notes |
|---|---|---|
| `data-scale` | **.85** | Globe size within the box. |
| `data-shell` | **1.15** | Label shell, × globe radius. |
| `data-speed` / `data-ring-speed` | **.45 / .75** | rad/s. |
| `data-axis` | **12** | Spin-axis tilt, degrees. |
| `data-color` | — | Line colour. |
| Label children `.tag[data-a][data-phase]` | — | `data-a` = lane (−1..1), `data-phase` = start angle (deg). |

### Triangle tessellation — `data-fx="tess"` (fx-tess, 2.5 KB gzip)

`data-src` (image), `data-cols`, `data-rows`, `data-base` ("col,row" pairs shown at rest), `data-base-grid`, `data-gap`, `data-radius` (hover radius px @1440), `data-avoid` (selector kept clear on hover).

### ASCII Earth counter — `data-fx="ascii-earth"` (fx-earth, 4.1 KB gzip)

`data-counter="#id"` (element that counts to "2,000+"), `data-font` (px, 7).

### Otter ASCII — `data-otter-ascii` (fx-otter-ascii, 13.4 KB gzip)

`data-theme` (`dark`·`light`), `data-bg` / `data-ink` / `data-accent`, `data-avoid`, `data-pad`, `data-fit`, `data-fit-region`, `data-min-size`, `data-target-x` / `-y`, `data-hud`, `data-earth`, `data-earth-pos`, `data-orient`, `data-font`, `data-hud-font`, `data-block`, `data-fps`, `data-loop`, `data-worker`. Children marked `data-ascii-avoid` / `data-ascii-block` shape the layout.

Frames are drawn in a Web Worker on an OffscreenCanvas, so the animation costs the page's main thread almost nothing. It falls back to drawing on the main thread, with identical pixels, when the browser has no OffscreenCanvas 2D (Safari before 16.4), when the worker can't start or fails, when the canvas text smoothing can't be matched in the worker, and for reduced motion (one still frame). `data-worker="false"` forces the main thread.

After adding effect markup later (CMS load-more), call `Starfish.loadEffects()`.
