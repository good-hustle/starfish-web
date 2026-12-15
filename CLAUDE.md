# starfish-web

Effects package for the Starfish Space Webflow site. Read [README.md](README.md) and [docs/ATTRIBUTES.md](docs/ATTRIBUTES.md) first.

`demo/index.html` is the approved prototype. It must keep looking and behaving the same after every change.

## Rules

- **Locked settings don't change without asking.** The defaults shown in bold in `docs/ATTRIBUTES.md` are locked effect settings. Don't change them, or the behaviour they produce, without asking first.
- **No IntersectionObserver `rootMargin` for timing.** Browsers ignore `rootMargin` when the page runs in a cross-origin iframe (the Webflow Designer preview). Measure positions with `getBoundingClientRect` instead.
- **Configure everything with data attributes**, so every setting maps to a Webflow custom attribute (Element settings → Custom attributes). No fixed IDs, no config objects that only code can set. Document every attribute in `docs/ATTRIBUTES.md`.
- **Check every change in the demo before committing**: `npm run build`, `npm run demo`, then look at desktop widths 1440, 990 and 762 and a phone at 390. The page must look and behave as before, with no console errors.
- **Release**: bump `version` in `package.json`, `npm run build`, commit `dist/`, tag `vX.Y.Z`, push the tag. (Then the Webflow embed tag is updated to the new version and the site published.)
