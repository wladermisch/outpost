// Copies the shared code from the extension into the web app (docs/app).
// Run after changing extension/core.js, i18n.js, locales/de.js, lib/*, dashboard.*:  node scripts/sync-app.mjs
import { copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = [
  "core.js", "openings.js", "pool.js", "board.js", "puzzles.js", "lessons.js", "training.js", "training.css", "i18n.js", "locales/de.js", "dashboard.js", "tour.js", "ttt.js", "sync.js", "engines.js", "maia.js", "lib/maia-worker.js", "lib/ort/ort.wasm.min.js", "lib/ort/ort-wasm-simd-threaded.mjs",
  "lib/chess.global.js", "lib/stockfish-19-lite-single.js", "lib/stockfish-19-lite-single.wasm", "lib/stockfish-19-single.js", "lib/STOCKFISH-LICENSE-GPLv3.txt",
];
for (const f of files) {
  const dest = join(root, "docs", "app", f);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(join(root, "extension", f), dest);
  console.log("copied", f);
}
for (const d of ["pieces", "sounds"]) cpSync(join(root, "extension", d), join(root, "docs", "app", d), { recursive: true });
// Dashboard for desktop browsers without the extension: same page and styles, different asset paths and scripts
const ext = (f) => readFileSync(join(root, "extension", f), "utf8");
writeFileSync(join(root, "docs", "app", "dashboard.css"), ext("dashboard.css").replaceAll("url(fonts/", "url(../fonts/"));
let html = ext("dashboard.html")
  .replace('href="icons/icon32.png"', 'href="icons/icon-192.png"')
  .replaceAll('src="icons/logo.svg"', 'src="../logo.svg"')
  .replace(/<script src="i18n\.js"><\/script>[\s\S]*<script src="dashboard\.js"><\/script>/,
    ["desk-shim.js", "i18n.js", "locales/de.js", "locales/app-de.js", "lib/chess.global.js", "core.js", "move.js", "openings.js", "engines.js", "board.js", "puzzles.js", "lessons.js", "training.js", "maia.js", "pool.js", "web-engine.js", "desk-boot.js", "tour.js", "ttt.js", "sync.js", "dashboard.js"].map((s) => `<script src="${s}"></script>`).join("\n"))
  .replace(/(<a href="https:\/\/ko-fi\.com\/wladermisch"[^>]*>Ko-fi<\/a>)/, '$1 · <a href="index.html?view=mobile#/" data-i18n="Switch to the phone layout">Switch to the phone layout</a>')
  .replace('<meta charset="utf-8">', (x) => x + "\n" + /<meta http-equiv="Content-Security-Policy"[^\n]*/.exec(readFileSync(join(root, "docs", "app", "index.html"), "utf8"))[0]) // same policy as the phone layout
  .replace("</head>", '<link rel="manifest" href="manifest.webmanifest">\n</head>')
  .replace('<link rel="stylesheet" href="dashboard.css">', '<link rel="preload" href="../fonts/display.woff2" as="font" type="font/woff2" crossorigin>\n<link rel="preload" href="../fonts/body.woff2" as="font" type="font/woff2" crossorigin>\n<link rel="stylesheet" href="dashboard.css">'); // the fonts start loading before the styles ask for them
writeFileSync(join(root, "docs", "app", "dash.html"), html);
console.log("generated dash.html, dashboard.css");
