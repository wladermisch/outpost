#!/usr/bin/env node
// Rechess sync server for Node.js 22.13 or newer (Windows, Linux, macOS). No packages to install:
// SQLite comes with Node (node:sqlite). Start: node node.js   (settings: environment variables, see README.md)
import { createServer } from "node:http";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SCHEMA, config, handle, cleanup, info } from "./core.js";

const env = process.env;
const cfg = config(env);
const port = Number(env.PORT || 8787), host = env.HOST || "0.0.0.0";
const file = resolve(env.RECHESS_DB || "./data/rechess-sync.db");
const trustProxy = /^(1|true|yes|on)$/i.test(env.RECHESS_TRUST_PROXY || ""); // behind Caddy, nginx … : the client's address comes from X-Forwarded-For

mkdirSync(dirname(file), { recursive: true });
const sql = new DatabaseSync(file);
sql.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
SCHEMA.forEach((s) => sql.exec(s));
const stmts = new Map();
const prep = (q) => { let s = stmts.get(q); if (!s) stmts.set(q, (s = sql.prepare(q))); return s; };
const db = {
  get: async (q, ...p) => prep(q).get(...p) ?? null,
  all: async (q, ...p) => prep(q).all(...p),
  run: async (q, ...p) => prep(q).run(...p),
};

// a simple limit per address: 120 requests a minute
const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();
const tooMany = (ip) => { const n = (hits.get(ip) || 0) + 1; hits.set(ip, n); return n > 120; };

const server = createServer(async (req, res) => {
  const ip = (trustProxy && String(req.headers["x-forwarded-for"] || "").split(",")[0].trim()) || req.socket.remoteAddress || "";
  try {
    if (tooMany(ip)) { res.writeHead(429, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Retry-After": "60" }); res.end('{"error":"rate"}'); return; }
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 6 * 1024 * 1024) { res.writeHead(413); res.end(); req.destroy(); return; } chunks.push(c); }
    const proto = trustProxy && req.headers["x-forwarded-proto"] ? req.headers["x-forwarded-proto"] : "http";
    const request = new Request(`${proto}://${req.headers.host || "localhost"}${req.url}`, {
      method: req.method, headers: req.headers, body: ["GET", "HEAD", "OPTIONS"].includes(req.method) ? undefined : Buffer.concat(chunks),
    });
    const out = await handle(request, db, cfg, ip);
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  } catch (e) {
    res.writeHead(500, { "Content-Type": "application/json" }); res.end('{"error":"server"}');
    console.error(e);
  }
});
server.listen(port, host, () => {
  const i = info(cfg);
  console.log(`Rechess sync server "${i.name}" on http://${host}:${port}  ·  ${i.capabilities.analyses ? "settings and analyses" : "settings only"}  ·  data: ${file}`);
});
const daily = async () => { try { const n = await cleanup(db, cfg); if (n) console.log(`removed ${n} unused accounts`); } catch (e) { console.error(e); } };
daily(); setInterval(daily, 86400000).unref();
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { server.close(); sql.close(); process.exit(0); });
