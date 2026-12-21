// Rechess (formerly Outpost) lives at rechess.pages.dev. On the old addresses (GitHub Pages, outpostchess.pages.dev) this sends every visitor to the new one,
// the first time with their data: settings, training progress and saved analyses travel in the link (after the #,
// so they reach no server) and app/move.html on the new address takes them over. Browser data belongs to one address,
// without this it would stay behind. Loaded right after core.js (FGRCore.packShare packs the analyses).
(() => {
  const ON = true; // switch on once the new address is live and tested
  const OLD = ["wladermisch.github.io", "outpostchess.pages.dev"], NEW = "https://rechess.pages.dev/";
  if (!ON || !OLD.includes(location.hostname)) return;
  document.documentElement.classList.add("kb-pre"); // the old page stays hidden (early.js style)
  const rest = location.pathname.replace(/^\/(outpost|lookout|rechess|kibitz)\//, "").replace(/^\//, "") + location.search + location.hash; // e.g. app/#/s/…
  const go = (code) => location.replace(code ? `${NEW}app/move.html#${code}|${encodeURIComponent(rest)}` : NEW + rest);
  const KEYS = ["kb-user", "kb-lichess", "kb-settings", "kb-lang", "kb-tour", "kb-recent-players", "kb-deleted", "kb-board", "kb-sound", "kb-model", "kb-maia", "kb-train"];
  const MAX = 600000; // characters: long links are fine in current browsers, but not without end
  const open = (name, store, key) => new Promise((res) => {
    try {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(store, key ? { keyPath: key } : undefined);
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    } catch { res(null); }
  });
  const req = (r) => new Promise((res) => { r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
  const b64u = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  async function pack(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream !== "function") return "j" + b64u(bytes);
    return "z" + b64u(new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()));
  }
  async function collect() {
    const ls = {};
    KEYS.forEach((k) => { const v = localStorage.getItem(k); if (v != null) ls[k] = v; });
    const desk = {}, recs = [], seen = new Set();
    const d = await open("kibitz-desk", "kv");
    if (d) {
      const s = d.transaction("kv").objectStore("kv");
      for (const k of ["settings", "train"]) { const v = await req(s.get(k)); if (v != null) desk[k] = v; }
    }
    // analyses of the phone layout, then those only the desktop dashboard has; newest first
    const g = await open("kibitz", "games", "id");
    const rows = g ? (await req(g.transaction("games").objectStore("games").getAll())) || [] : [];
    if (d) {
      const s = d.transaction("kv").objectStore("kv"), games = (await req(s.get("games"))) || {};
      for (const id of Object.keys(games)) {
        if (rows.some((r) => r.id === id)) continue;
        const rv = await req(d.transaction("kv").objectStore("kv").get("rv:" + id));
        if (rv && rv.moves && rv.pos) rows.push({ id, kind: games[id].kind, ts: games[id].ts, depth: games[id].depth, headers: rv.headers || { White: games[id].white, Black: games[id].black, Result: games[id].result, Date: games[id].date }, moves: rv.moves, pos: rv.pos });
      }
    }
    rows.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    let size = 0;
    for (const r of rows) {
      if (seen.has(r.id) || !r.moves || !r.pos) continue;
      seen.add(r.id);
      try {
        const c = await FGRCore.packShare(r);
        if ((size += c.length + 60) > MAX) break;
        recs.push({ id: r.id, k: r.kind || "live", t: r.ts || Date.now(), d: r.depth || null, c });
      } catch { /* an analysis that cannot be packed stays behind */ }
    }
    return pack({ v: 1, ls, desk, recs });
  }
  (async () => {
    // only when the new address answers (an unknown pages.dev name does not resolve)
    try { await fetch(NEW + "app/move.html", { mode: "no-cors", cache: "no-store" }); } catch { document.documentElement.classList.remove("kb-pre"); return; }
    if (localStorage.getItem("kb-moved")) return go("");
    let code = "";
    try { code = await collect(); } catch { code = ""; }
    if (code) try { localStorage.setItem("kb-moved", "1"); } catch {} // a failed packing is tried again next time
    go(code);
  })();
})();
