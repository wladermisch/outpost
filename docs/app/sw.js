// Offline shell for the Rechess web app. Bump VERSION when files change.
const VERSION = "kibitz-app-v83";
const FILES = [
  "./", "index.html", "app.css", "app.js", "early.js", "web-engine.js", "engines.js", "board.js", "puzzles.js", "lessons.js", "training.js", "training.css", "tour.js", "widgets.js", "ttt.js", "maia.js", "lib/maia-worker.js", "lib/ort/ort.wasm.min.js", "lib/ort/ort-wasm-simd-threaded.mjs", "core.js", "move.js", "openings.js", "pool.js", "i18n.js", "locales/de.js", "locales/app-de.js",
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
// Same-origin files: cache first, refreshed in the background. Everything else (chess.com API) goes to the network.
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  // Cloudflare Pages answers dash.html with a redirect to /app/dash; a page may not be served from a redirected response,
  // so it is copied into a plain one (same body and headers) before it is stored or served
  const plain = async (r) => (r && r.redirected ? new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: r.headers }) : r);
  e.respondWith(caches.open(VERSION).then(async (c) => {
    const hit = await plain(await c.match(req, { ignoreSearch: true }));
    // pages and code: network first so a new version shows up right away; fonts, engine and icons: cache first
    const fresh = req.mode === "navigate" || /\.(html|js|css)$/.test(url.pathname) || url.pathname.endsWith("/");
    // "no-cache" asks the server whether the file changed, instead of using the browser's copy (GitHub Pages lets it keep one for 10 minutes)
    const net = fetch(fresh ? new Request(req.url, { cache: "no-cache", credentials: "same-origin" }) : req).then(plain).then((r) => { if (r.ok) c.put(req.mode === "navigate" ? new Request(url.origin + url.pathname) : req, r.clone()); return r; }).catch(() => null);
    if (fresh) return (await net) || hit || new Response("Offline", { status: 503 });
    return hit || (await net) || new Response("Offline", { status: 503 });
  }));
});
