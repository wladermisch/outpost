// Offline shell for the Rechess web app. Bump VERSION when files change.
const VERSION = "kibitz-app-v92";
const FILES = [
  "./", "index.html", "app.css", "app.js", "early.js", "web-engine.js", "engines.js", "board.js", "puzzles.js", "lessons.js", "training.js", "training.css", "tour.js", "widgets.js", "ttt.js", "sync.js", "maia.js", "lib/maia-worker.js", "lib/ort/ort.wasm.min.js", "lib/ort/ort-wasm-simd-threaded.mjs", "core.js", "move.js", "openings.js", "pool.js", "i18n.js", "locales/de.js", "locales/app-de.js",
  "lib/chess.global.js", "lib/stockfish-19-lite-single.js", "lib/stockfish-19-lite-single.wasm", "lib/stockfish-19-single.js",
  "dash.html", "dashboard.js", "dashboard.css", "desk-shim.js", "desk-boot.js",
  "manifest.webmanifest", "icons/icon-192.png", "icons/apple-touch-icon.png",
  "../fonts/display.woff2", "../fonts/body.woff2", "../logo.svg", "../favicon.png",
  ...["w", "b"].flatMap((c) => [..."KQRBNP"].map((p) => `pieces/modern/${c}${p}.svg`)), // other sets are cached when they are used
  ...["move", "capture", "check"].map((n) => `sounds/wood/${n}.wav`),
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== "kibitz-engines").map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Same-origin files come from the cache right away and are refreshed in the background, so the app opens without waiting
// for the network; a changed file shows on the next visit. Every deploy also changes VERSION above: the browser then
// installs this worker anew and fills a fresh cache with all files. Everything else (chess.com, Lichess …) goes to the network.
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  // Cloudflare Pages answers dash.html with a redirect to /app/dash; a page may not be served from a redirected response,
  // so it is copied into a plain one (same body and headers) before it is stored or served
  const plain = async (r) => (r && r.redirected ? new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: r.headers }) : r);
  const page = req.mode === "navigate", p = url.pathname;
  // the names a file may be stored under: /app/ is index.html, /app/dash is dash.html
  const keys = page ? [url.origin + p, url.origin + (p.endsWith("/") ? p + "index.html" : p + ".html")] : [req];
  e.respondWith(caches.open(VERSION).then(async (c) => {
    let hit = null;
    for (const k of keys) { hit = await c.match(k, { ignoreSearch: true }); if (hit) break; }
    hit = await plain(hit);
    const code = page || /\.(html|js|css|json|webmanifest)$/.test(p) || p.endsWith("/");
    const net = () => fetch(code ? new Request(req.url, { cache: "no-cache", credentials: "same-origin" }) : req).then(plain)
      .then((r) => { if (r && r.ok) c.put(page ? new Request(url.origin + p) : req, r.clone()); return r; }).catch(() => null);
    if (hit) { if (code) e.waitUntil(net()); return hit; } // fonts, engine and pieces never change under one name
    return (await net()) || new Response("Offline", { status: 503 });
  }));
});
