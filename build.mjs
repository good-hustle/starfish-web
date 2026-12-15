import * as esbuild from "esbuild";
import { statSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const banner = { js: `/*! Starfish Space site effects v${pkg.version} */` };
const common = { bundle: true, minify: true, format: "iife", target: ["es2018"], legalComments: "none", banner };
const entries = {
  "starfish.core": "src/core.js",
  "fx-globe": "src/fx/globe.js",
  "fx-tess": "src/fx/tess.js",
  "fx-earth": "src/fx/earth.js",
  "fx-otter-ascii": "src/fx/otter-ascii.js",
};
function size(out) {
  const raw = readFileSync(out);
  console.log(`${out.padEnd(28)} ${(raw.length / 1024).toFixed(1).padStart(6)} KB  ${(gzipSync(raw).length / 1024).toFixed(1).padStart(5)} KB gzip`);
}
for (const [name, entry] of Object.entries(entries)) {
  const out = `dist/${name}.min.js`;
  await esbuild.build({ ...common, entryPoints: [entry], outfile: out });
  size(out);
}
// behaviour styles: states, curtains, generated elements (Webflow carries only layout)
await esbuild.build({ entryPoints: ["src/starfish.css"], outfile: "dist/starfish.min.css", bundle: true, minify: true,
  target: ["chrome90", "safari14", "firefox90"], legalComments: "none", banner: { css: banner.js } });
size("dist/starfish.min.css");
