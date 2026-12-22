// Lets the Rechess web app (rechess.pages.dev/app/, earlier outpostchess.pages.dev and wladermisch.github.io) share analyses and the username with this extension.
// Only runs on that page. The page talks to us with window.postMessage; nothing leaves the browser.
(() => {
  const V = chrome.runtime.getManifest().version;
  document.documentElement.dataset.kibitzExt = V;
  const reply = (id, payload) => window.postMessage({ kb: "ext", id, ok: true, version: V, ...payload }, location.origin);
  const okId = (k) => /^(\d{5,20}|[A-Za-z0-9]{8})$/.test(k); // chess.com numbers, Lichess ids

  // The dashboard builds HTML from these records, so only plain, well-formed values are taken over from the page
  const CLS = ["brilliant", "great", "best", "excellent", "good", "tricky", "book", "inaccuracy", "mistake", "miss", "blunder"];
  const str = (v, n = 120) => (typeof v === "string" ? v.replace(/[<>]/g, "").slice(0, n) : undefined);
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const FEN = /^[1-8pnbrqkPNBRQK/]{15,80} [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \d+ \d+$/, UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/, SAN = /^[\w+#=-]{2,10}$/;
  const list = (v, n, f) => (Array.isArray(v) ? v.slice(0, n).map(f) : []);
  const two = (o, f) => ({ w: f((o || {}).w), b: f((o || {}).b) });
  function cleanGame(id, g) {
    return {
      id, kind: g.kind === "daily" ? "daily" : g.kind === "lichess" ? "lichess" : "live", white: str(g.white), black: str(g.black), result: str(g.result, 10), date: str(g.date, 12), tc: str(g.tc, 20), eco: str(g.eco, 5),
      plies: num(g.plies) || 0, acc: two(g.acc, num), cnt: two(g.cnt, (c) => Object.fromEntries(CLS.filter((k) => num((c || {})[k])).map((k) => [k, num(c[k])]))),
      depth: num(g.depth), preset: "web", model: g.model === "full" ? "full" : "lite", ts: num(g.ts) || Date.now(), graph: list(g.graph, 1200, (v) => num(v) || 0),
      moments: list(g.moments, 40, (m) => m || {}).filter((m) => CLS.includes(m.cls) && FEN.test(m.fen) && UCI.test(m.uci) && SAN.test(m.san) && (m.c === "w" || m.c === "b") && num(m.p))
        .map((m) => ({ p: m.p, c: m.c, cls: m.cls, san: m.san, fen: m.fen, uci: m.uci, best: UCI.test(m.best) ? m.best : null, bestSan: SAN.test(m.bestSan) ? m.bestSan : null, loss: num(m.loss) || 0 })),
      phase: two(g.phase, (p) => ({ o: num((p || {}).o), m: num((p || {}).m), e: num((p || {}).e) })),
    };
  }
  const okReview = (r) => r && Array.isArray(r.fens) && r.fens.length < 1500 && r.fens.every((f) => FEN.test(f)) && Array.isArray(r.moves) && r.moves.every((m) => m && SAN.test(m.san) && UCI.test(m.from + m.to)) && Array.isArray(r.pos) && Array.isArray(r.cls);

  window.addEventListener("message", async (e) => {
    const m = e.data;
    if (e.source !== window || e.origin !== location.origin || !m || m.kb !== "app") return;
    try {
      if (m.op === "hello") return reply(m.id, {});
      if (m.op === "pull") {
        const all = await chrome.storage.local.get(["settings", "account", "games"]), games = all.games || {};
        // only the reviews the page does not have yet (older versions of the page send no list and get everything)
        const have = new Set(Array.isArray(m.have) ? m.have : []), want = Object.keys(games).filter((id) => !have.has(id));
        const rows = want.length ? await chrome.storage.local.get(want.map((id) => "rv:" + id)) : {};
        return reply(m.id, {
          username: ((all.settings && all.settings.username) || (all.account && all.account.username) || "").trim(),
          games, reviews: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k.slice(3), v])),
        });
      }
      if (m.op === "push") {
        const { games = {}, deleted = [] } = await chrome.storage.local.get(["games", "deleted"]); // deleted in the dashboard: do not bring them back
        const add = {};
        for (const [id, rec] of Object.entries(m.games || {}).slice(0, 2000)) {
          if (!okId(id) || !rec || typeof rec !== "object" || games[id] || deleted.includes(id)) continue;
          games[id] = cleanGame(id, rec);
          const rv = m.reviews && m.reviews[id];
          // the headers are shown in the review: only plain text
          if (okReview(rv)) add["rv:" + id] = { ...rv, headers: Object.fromEntries(Object.entries(rv.headers && typeof rv.headers === "object" ? rv.headers : {}).slice(0, 40).filter(([k]) => /^\w{1,30}$/.test(k)).map(([k, v]) => [k, str(String(v), 200)])) };
        }
        await chrome.storage.local.set({ games, ...add });
        return reply(m.id, { added: Object.keys(add).length });
      }
    } catch (err) {
      window.postMessage({ kb: "ext", id: m.id, ok: false, error: String(err) }, location.origin);
    }
  });
})();
