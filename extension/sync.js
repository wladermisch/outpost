// Sync of settings between devices through a Rechess sync server (see server/README.md).
//
// The account ID (rechess-XXXX-…) is made up here and never leaves the device. From it come a token, which the
// server knows the account by, and a key, which encrypts everything before it is sent. So the ID works on every
// server and no server can read what it keeps. The ID ends in two check characters, so a typo is noticed.
(() => {
  const ALPH = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32: no I, L, O, U
  const OFFICIAL = { url: "https://rechess-sync.ermisch-wlad.workers.dev", name: "Rechess (official)", operator: "wladermisch", location: "Cloudflare, worldwide", official: true };
  const LIST_URL = "https://rechess.pages.dev/sync-servers.json";
  const te = new TextEncoder(), td = new TextDecoder();

  const b32 = (bytes, n) => { let bits = 0, v = 0, out = ""; for (const b of bytes) { v = (v << 8) | b; bits += 8; while (bits >= 5) { out += ALPH[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) out += ALPH[(v << (5 - bits)) & 31]; return out.slice(0, n); };
  const sha = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode(s)));
  const check = async (body) => b32(await sha("rechess-id:" + body), 2);
  const fmt = (body) => "rechess-" + body.match(/.{1,4}/g).join("-");

  async function newId() {
    const body = b32(crypto.getRandomValues(new Uint8Array(16)), 26); // 128 bits of chance
    return fmt(body + (await check(body)));
  }
  // the ID in a text (typed, pasted or the account file), tolerant of case, spaces and O/0, I/L/1 → "rechess-…" or null
  async function parseId(text) {
    // every place "rechess" is followed by 28 letters and digits: plain words after it ("Rechess sync account …")
    // fail the check characters, the real ID passes
    for (const m of String(text || "").matchAll(/rechess[ \t_-]*((?:[0-9a-z][ \t-]*){28})/gi)) {
      const body = m[1].toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
      if (/^[0-9A-HJKMNP-TV-Z]{28}$/.test(body) && (await check(body.slice(0, 26))) === body.slice(26)) return fmt(body);
    }
    return null;
  }
  const bodyOf = (id) => id.replace(/^rechess-/, "").replace(/-/g, "");

  // token for the server, AES key for the data; both from the ID, nothing of it is stored on the server
  const KEYS = new Map();
  async function keys(id) {
    if (KEYS.has(id)) return KEYS.get(id);
    const base = await crypto.subtle.importKey("raw", te.encode("rechess:" + bodyOf(id)), "HKDF", false, ["deriveBits", "deriveKey"]);
    const salt = te.encode("rechess-sync-v1");
    const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: te.encode("token") }, base, 256);
    const token = [...new Uint8Array(bits)].map((x) => x.toString(16).padStart(2, "0")).join("");
    const aes = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: te.encode("data") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const k = { token, aes }; KEYS.set(id, k); return k;
  }
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  const toB64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function seal(obj, aes) {
    const plain = await pipe(te.encode(JSON.stringify(obj)), new CompressionStream("gzip"));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, plain));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
    return toB64(out);
  }
  async function unseal(b64, aes) {
    const all = fromB64(b64);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.subarray(0, 12) }, aes, all.subarray(12));
    return JSON.parse(td.decode(await pipe(new Uint8Array(plain), new DecompressionStream("gzip"))));
  }

  // ---------- servers ----------
  function normUrl(u) {
    let s = String(u || "").trim();
    if (!s) return "";
    if (!/^[a-z]+:\/\//i.test(s)) s = "https://" + s;
    try {
      const x = new URL(s);
      const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(x.hostname);
      if (x.protocol !== "https:" && !(local && x.protocol === "http:")) return "";
      return (x.origin + x.pathname).replace(/\/+$/, "");
    } catch { return ""; }
  }
  const timed = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
  async function info(url) {
    const r = await fetch(normUrl(url) + "/api/info", { signal: timed(7000), cache: "no-store" });
    const j = await r.json();
    if (!j || j.app !== "rechess-sync") throw new Error("not-a-server");
    return j;
  }
  // the list in the repository (docs/sync-servers.json); the official server is always on it
  async function servers() {
    let list = [];
    try { const r = await fetch(LIST_URL, { signal: timed(6000), cache: "no-cache" }); const j = await r.json(); if (Array.isArray(j.servers)) list = j.servers; } catch {}
    list = list.map((s) => ({ ...s, url: normUrl(s.url) })).filter((s) => s.url && s.name);
    if (!list.some((s) => s.url === OFFICIAL.url)) list.unshift(OFFICIAL);
    return list;
  }

  class SyncError extends Error { constructor(code, status, extra) { super(code); this.code = code; this.status = status; this.extra = extra || {}; } }
  async function api(acc, method, path, body) {
    const { token } = await keys(acc.id);
    let r;
    try {
      r = await fetch(normUrl(acc.url) + path, { method, signal: timed(15000), cache: "no-store", headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    } catch { throw new SyncError("offline", 0); }
    let j = null; try { j = await r.json(); } catch {}
    if (r.ok) return j;
    throw new SyncError((j && j.error) || "http", r.status, j);
  }

  // ---------- merging: per setting, what changed since the last sync wins; changed on both sides: this device ----------
  const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((y) => [y, x[y]])) : x));
  const eq = (a, b) => stable(a) === stable(b);
  function merge(base, local, remote) {
    const pick = (b, l, r) => (eq(l, r) ? l : eq(l, b) ? r : l);
    const B = (base && base.settings) || {}, L = local.settings || {}, R = remote.settings || {};
    const settings = {};
    new Set([...Object.keys(B), ...Object.keys(L), ...Object.keys(R)]).forEach((k) => { const v = pick(B[k], L[k], R[k]); if (v !== undefined) settings[k] = v; });
    return { v: 1, settings, board: pick(base && base.board, local.board, remote.board), recent: pick(base && base.recent, local.recent, remote.recent) };
  }

  // One round: fetch, merge, store here, send. -> { doc, rev, changed (something came from another device) }
  // base: the state of the last sync (null the first time). first: "remote" lets the server's copy win (joining an
  // existing account on a new device), "local" this device's.
  async function run(acc, local, base, first) {
    const { aes } = await keys(acc.id);
    for (let i = 0; i < 4; i++) {
      let remote = null, rev = 0;
      try { const r = await api(acc, "GET", "/api/v1/settings"); rev = r.rev; remote = await unseal(r.data, aes); }
      catch (e) { if (!(e instanceof SyncError && e.status === 404)) throw e.name === "OperationError" ? new SyncError("decrypt", 0) : e; }
      const b = base || (first === "remote" ? local : null);
      const doc = remote ? merge(b, local, remote) : local;
      if (remote && eq(doc, remote)) return { doc, rev, changed: !eq(doc, local) };
      try {
        const r = await api(acc, "PUT", "/api/v1/settings", { rev, data: await seal(doc, aes) });
        return { doc, rev: r.rev, changed: !eq(doc, local) };
      } catch (e) {
        if (e instanceof SyncError && e.status === 409) continue; // another device was faster: once more with its state
        throw e;
      }
    }
    throw new SyncError("busy", 409);
  }
  const remove = (acc) => api(acc, "DELETE", "/api/v1/account");

  window.KBSync = { OFFICIAL, newId, parseId, normUrl, info, servers, run, remove, eq, SyncError };
})();
