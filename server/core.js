// Rechess sync server: the part shared by the Node.js server (node.js) and the Cloudflare Worker (cloudflare/worker.js).
//
// The server is a small store for encrypted data. The app makes up the account ID itself and never sends it:
// it sends a token derived from it (64 hex characters), the server keeps only a hash of that token, and every
// stored value is encrypted in the browser with a key that is also derived from the ID. So one ID works on every
// server, and no server can read what it stores.
//
// Storage is SQL (SQLite in Node, D1 on Cloudflare) behind a small adapter: db.get / db.all / db.run, all async.

export const VERSION = 1;

export const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS accounts (key TEXT PRIMARY KEY, created INTEGER NOT NULL, seen INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, rev INTEGER NOT NULL, updated INTEGER NOT NULL, data TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS items (key TEXT NOT NULL, item TEXT NOT NULL, rev INTEGER NOT NULL, updated INTEGER NOT NULL, size INTEGER NOT NULL, data TEXT, PRIMARY KEY (key, item))",
  "CREATE INDEX IF NOT EXISTS items_rev ON items (key, rev)",
  "CREATE TABLE IF NOT EXISTS newacc (ip TEXT NOT NULL, day INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (ip, day))",
];

// The least every server must offer, so Rechess works on all of them: settings are a few KB (packed and
// encrypted), one analysed game about 4 to 8 KB. Lower values in a host's settings are raised to these.
export const MIN = { settingsBytes: 64 * 1024, itemsBytes: 25 * 1024 * 1024, maxItems: 2000, deleteAfterDays: 90 };

// Everything a host can set. Values come from environment variables (see README.md).
export function config(env = {}) {
  const num = (k, d) => { const v = Number(env[k]); return Number.isFinite(v) && v >= 0 ? v : d; };
  const yes = (k, d) => (env[k] == null || env[k] === "" ? d : /^(1|true|yes|on)$/i.test(String(env[k])));
  return {
    name: String(env.RECHESS_NAME || "Rechess sync server"),
    operator: String(env.RECHESS_OPERATOR || ""),
    contact: String(env.RECHESS_CONTACT || ""),
    location: String(env.RECHESS_LOCATION || ""),
    note: String(env.RECHESS_NOTE || ""),
    analyses: yes("RECHESS_ANALYSES", false), // settings only, or settings and analyses
    settingsBytes: Math.max(MIN.settingsBytes, num("RECHESS_SETTINGS_KB", 256) * 1024),
    itemsBytes: Math.max(MIN.itemsBytes, num("RECHESS_ANALYSES_MB", 50) * 1024 * 1024),
    maxItems: Math.max(MIN.maxItems, num("RECHESS_MAX_ITEMS", 5000)),
    maxAccounts: num("RECHESS_MAX_ACCOUNTS", 0), // 0 = no limit
    newPerIpDay: num("RECHESS_NEW_PER_IP_DAY", 20),
    // 0 = keep; else accounts unused for so long are removed (never sooner than MIN.deleteAfterDays)
    deleteAfterDays: num("RECHESS_DELETE_AFTER_DAYS", 0) && Math.max(MIN.deleteAfterDays, num("RECHESS_DELETE_AFTER_DAYS", 0)),
  };
}

const CORS = {
  // no cookies, the token is sent in a header: any page may ask (the extension, the web app, a self-hosted copy)
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
  "X-Content-Type-Options": "nosniff",
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS } });
const fail = (status, error, extra = {}) => json({ error, ...extra }, status);
const B64 = /^[A-Za-z0-9+/]*={0,2}$/;
const ITEM = /^[A-Za-z0-9_-]{1,128}$/;

async function sha256hex(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function readJson(req, max) {
  const len = Number(req.headers.get("content-length") || 0);
  if (len > max) return { tooBig: true };
  const text = await req.text();
  if (text.length > max) return { tooBig: true };
  try { return { body: JSON.parse(text) }; } catch { return { bad: true }; }
}

export function info(cfg) {
  return {
    app: "rechess-sync", version: VERSION,
    name: cfg.name, operator: cfg.operator, contact: cfg.contact, location: cfg.location, note: cfg.note,
    capabilities: { settings: true, analyses: cfg.analyses },
    limits: { settingsBytes: cfg.settingsBytes, analysesBytes: cfg.analyses ? cfg.itemsBytes : 0, maxItems: cfg.analyses ? cfg.maxItems : 0, deleteAfterDays: cfg.deleteAfterDays },
  };
}

// The account behind the request's token, created when asked to (the first upload). null = no or a bad token.
async function account(req, db, cfg, ip, create) {
  const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get("authorization") || "");
  if (!m) return { err: fail(401, "token") };
  const key = await sha256hex("rechess-sync-store:" + m[1]), now = Date.now();
  const row = await db.get("SELECT seen FROM accounts WHERE key = ?", key);
  if (row) {
    // "last used" once a day is enough to know which accounts are abandoned, and saves a write on every sync
    if (row.seen < now - 86400000) await db.run("UPDATE accounts SET seen = ? WHERE key = ?", now, key);
    return { key };
  }
  if (!create) return { key, none: true };
  if (cfg.maxAccounts) {
    const c = await db.get("SELECT COUNT(*) AS n FROM accounts");
    if (c && c.n >= cfg.maxAccounts) return { err: fail(507, "full") };
  }
  if (cfg.newPerIpDay && ip) {
    const day = Math.floor(now / 86400000), ipKey = await sha256hex("rechess-sync-ip:" + ip);
    const r = await db.get("SELECT n FROM newacc WHERE ip = ? AND day = ?", ipKey, day);
    if (r && r.n >= cfg.newPerIpDay) return { err: fail(429, "new-accounts") };
    if (r) await db.run("UPDATE newacc SET n = n + 1 WHERE ip = ? AND day = ?", ipKey, day);
    else await db.run("INSERT INTO newacc (ip, day, n) VALUES (?, ?, 1)", ipKey, day);
    await db.run("DELETE FROM newacc WHERE day < ?", day - 2);
  }
  await db.run("INSERT INTO accounts (key, created, seen) VALUES (?, ?, ?)", key, now, now);
  return { key, created: true };
}

export async function handle(req, db, cfg, ip) {
  const url = new URL(req.url), path = url.pathname.replace(/\/+$/, "") || "/";
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    if (path === "/" && req.method === "GET") {
      return new Response(`${cfg.name}\n\nA sync server for Rechess (https://rechess.pages.dev/). It stores encrypted settings${cfg.analyses ? " and analyses" : ""}; it cannot read them.\nAbout this server: /api/info\n`, { headers: { "Content-Type": "text/plain; charset=utf-8", ...CORS } });
    }
    if (path === "/api/info" && req.method === "GET") return json(info(cfg));

    if (path === "/api/v1/settings") {
      if (req.method === "GET") {
        const a = await account(req, db, cfg, ip, false); if (a.err) return a.err;
        if (a.none) return fail(404, "none");
        const row = await db.get("SELECT rev, updated, data FROM settings WHERE key = ?", a.key);
        return row ? json(row) : fail(404, "none");
      }
      if (req.method === "PUT") {
        const r = await readJson(req, cfg.settingsBytes + 1024);
        if (r.tooBig) return fail(413, "too-big", { max: cfg.settingsBytes });
        const b = r.body;
        if (r.bad || !b || typeof b.data !== "string" || !B64.test(b.data) || !Number.isInteger(b.rev) || b.rev < 0) return fail(400, "body");
        if (b.data.length > cfg.settingsBytes) return fail(413, "too-big", { max: cfg.settingsBytes });
        const a = await account(req, db, cfg, ip, true); if (a.err) return a.err;
        const row = await db.get("SELECT rev, updated, data FROM settings WHERE key = ?", a.key);
        const cur = row ? row.rev : 0;
        if (b.rev !== cur) return fail(409, "conflict", row || { rev: 0 }); // changed on another device meanwhile: merge and send again
        const now = Date.now();
        if (row) await db.run("UPDATE settings SET rev = ?, updated = ?, data = ? WHERE key = ? AND rev = ?", cur + 1, now, b.data, a.key, cur);
        else await db.run("INSERT INTO settings (key, rev, updated, data) VALUES (?, 1, ?, ?)", a.key, now, b.data);
        return json({ rev: cur + 1, updated: now });
      }
    }

    // analyses: one encrypted item per game, the app asks only for what changed since its last sync
    if (path === "/api/v1/items") {
      if (!cfg.analyses) return fail(403, "no-analyses");
      if (req.method === "GET") {
        const a = await account(req, db, cfg, ip, false); if (a.err) return a.err;
        if (a.none) return json({ rev: 0, items: [] });
        const since = Math.max(0, parseInt(url.searchParams.get("since") || "0", 10) || 0);
        const items = await db.all("SELECT item, rev, updated, data FROM items WHERE key = ? AND rev > ? ORDER BY rev LIMIT 500", a.key, since);
        const top = await db.get("SELECT MAX(rev) AS rev FROM items WHERE key = ?", a.key);
        return json({ rev: (top && top.rev) || 0, items, more: items.length === 500 });
      }
      if (req.method === "PUT") {
        const r = await readJson(req, 5 * 1024 * 1024);
        if (r.tooBig) return fail(413, "too-big");
        const list = r.body && r.body.items;
        if (r.bad || !Array.isArray(list) || !list.length || list.length > 200) return fail(400, "body");
        for (const it of list) if (!it || !ITEM.test(it.item) || !(it.data === null || (typeof it.data === "string" && B64.test(it.data)))) return fail(400, "body");
        const a = await account(req, db, cfg, ip, true); if (a.err) return a.err;
        const use = await db.get("SELECT COALESCE(SUM(size), 0) AS bytes, COUNT(*) AS n, COALESCE(MAX(rev), 0) AS rev FROM items WHERE key = ?", a.key);
        let bytes = use.bytes, n = use.n, rev = use.rev;
        const now = Date.now();
        for (const it of list) {
          const old = await db.get("SELECT size FROM items WHERE key = ? AND item = ?", a.key, it.item);
          const size = it.data ? it.data.length : 0;
          bytes += size - (old ? old.size : 0); if (!old) n++;
          if (bytes > cfg.itemsBytes || n > cfg.maxItems) return fail(507, "quota", { maxBytes: cfg.itemsBytes, maxItems: cfg.maxItems });
          rev++;
          // a deleted analysis stays as an empty entry, so other devices learn of the deletion
          await db.run("INSERT INTO items (key, item, rev, updated, size, data) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (key, item) DO UPDATE SET rev = excluded.rev, updated = excluded.updated, size = excluded.size, data = excluded.data", a.key, it.item, rev, now, size, it.data);
        }
        return json({ rev });
      }
    }

    if (path === "/api/v1/account" && req.method === "DELETE") {
      const a = await account(req, db, cfg, ip, false); if (a.err) return a.err;
      if (!a.none) {
        await db.run("DELETE FROM items WHERE key = ?", a.key);
        await db.run("DELETE FROM settings WHERE key = ?", a.key);
        await db.run("DELETE FROM accounts WHERE key = ?", a.key);
      }
      return json({ deleted: true });
    }
    return fail(404, "not-found");
  } catch (e) {
    return fail(500, "server", { detail: String((e && e.message) || e).slice(0, 200) });
  }
}

// Accounts nobody used for a long time (only if the host asked for it)
export async function cleanup(db, cfg) {
  if (!cfg.deleteAfterDays) return 0;
  const old = await db.all("SELECT key FROM accounts WHERE seen < ?", Date.now() - cfg.deleteAfterDays * 86400000);
  for (const { key } of old) {
    await db.run("DELETE FROM items WHERE key = ?", key);
    await db.run("DELETE FROM settings WHERE key = ?", key);
    await db.run("DELETE FROM accounts WHERE key = ?", key);
  }
  return old.length;
}
