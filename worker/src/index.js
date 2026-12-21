// Rechess user counter: stores only a SHA-256 hash of the lower-cased chess.com username
// plus first/last seen timestamps and a visit count. No IP addresses, no names in clear text.
const ORIGINS = ["https://wladermisch.github.io", "https://outpostchess.pages.dev", "https://rechess.pages.dev"];
const NAME = /^[a-z0-9_-]{3,25}$/;

const cors = (req) => {
  const o = req.headers.get("Origin");
  return {
    "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0],
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
};
const json = (req, body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors(req) } });

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("kibitz:" + text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });

    if (url.pathname === "/stats" && req.method === "GET") {
      const now = Date.now(), day = 86400e3;
      const r = await env.DB.prepare(
        "SELECT COUNT(*) AS total, SUM(last_seen > ?1) AS d7, SUM(last_seen > ?2) AS d30 FROM users"
      ).bind(now - 7 * day, now - 30 * day).first();
      return json(req, { users: r.total || 0, active7d: r.d7 || 0, active30d: r.d30 || 0 });
    }

    if (url.pathname === "/hello" && req.method === "POST") {
      const o = req.headers.get("Origin");
      if (!ORIGINS.includes(o)) return json(req, { ok: false }, 403);
      let body; try { body = await req.json(); } catch { return json(req, { ok: false }, 400); }
      const name = String((body && body.u) || "").trim().toLowerCase();
      if (!NAME.test(name)) return json(req, { ok: false }, 400);
      const h = await sha256(name), now = Date.now();
      const known = await env.DB.prepare("SELECT 1 FROM users WHERE h = ?1").bind(h).first();
      if (known) {
        await env.DB.prepare("UPDATE users SET last_seen = ?2, visits = visits + 1 WHERE h = ?1").bind(h, now).run();
        return json(req, { ok: true, new: false });
      }
      // only count names that really exist on chess.com
      const r = await fetch("https://api.chess.com/pub/player/" + encodeURIComponent(name), { headers: { "User-Agent": "kibitz-counter" } });
      if (!r.ok) return json(req, { ok: false }, 404);
      await env.DB.prepare("INSERT OR IGNORE INTO users (h, first_seen, last_seen) VALUES (?1, ?2, ?2)").bind(h, now).run();
      return json(req, { ok: true, new: true });
    }
    // Take Take Take pages for the web app (the site can't be read from other sites): only a game page or a profile page,
    // only for Rechess's own pages, kept 5 minutes. Nothing is stored about who asked.
    if (url.pathname === "/ttt" && req.method === "GET") {
      if (!ORIGINS.includes(req.headers.get("Origin"))) return json(req, { ok: false }, 403);
      const p = url.searchParams.get("p") || "";
      if (!/^(games\/[a-z0-9]{32}|users\/[A-Za-z0-9_-]{2,30})$/.test(p)) return json(req, { ok: false }, 400);
      const key = new Request("https://ttt-cache.outpost/" + p);
      let r = await caches.default.match(key);
      if (!r) {
        const up = await fetch("https://taketaketake.com/" + p, { headers: { "User-Agent": "Mozilla/5.0 (compatible; Rechess chess review)" } });
        if (!up.ok) return json(req, { ok: false }, up.status === 404 ? 404 : 502);
        r = new Response(await up.text(), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" } });
        await caches.default.put(key, r.clone());
      }
      return new Response(r.body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...cors(req) } });
    }
    return json(req, { ok: false }, 404);
  },
};
