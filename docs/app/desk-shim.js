// Lets the extension's dashboard run as a normal web page: a minimal chrome.storage.local on top of
// IndexedDB (database "kibitz-desk", shared with app.js) and a few settings borrowed from the web app.
(() => {
  window.KB_WEB = true;
  const mem = {};
  const DB = new Promise((res) => {
    try {
      const r = indexedDB.open("kibitz-desk", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
  const rq = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const listeners = [];
  const lsUser = () => { try { return JSON.parse(localStorage.getItem("kb-user")) || ""; } catch { return ""; } };

  async function get(keys) {
    const db = await DB, out = {};
    const all = keys == null;
    const list = all ? null : typeof keys === "string" ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
    if (!db) { (list || Object.keys(mem)).forEach((k) => { if (k in mem) out[k] = mem[k]; }); }
    else {
      const s = db.transaction("kv").objectStore("kv");
      if (all) { const ks = await rq(s.getAllKeys()); for (const k of ks) out[k] = await rq(s.get(k)); }
      else for (const k of list) { const v = await rq(s.get(k)); if (v !== undefined) out[k] = v; }
    }
    if (all || list.includes("settings")) {
      const s = { ...(out.settings || {}) };
      if (!s.username && lsUser()) s.username = lsUser();
      if (!s.lang && localStorage.getItem("kb-lang")) s.lang = localStorage.getItem("kb-lang"); // else the browser language (i18n.js)
      out.settings = s;
    }
    return out;
  }
  async function set(obj) {
    const db = await DB, ch = {};
    for (const [k, v] of Object.entries(obj)) {
      ch[k] = { newValue: v };
      if (k === "settings" && v) {
        if (v.lang) localStorage.setItem("kb-lang", v.lang);
        if (v.username && v.username !== lsUser()) localStorage.setItem("kb-user", JSON.stringify(v.username));
      }
    }
    const back = Object.keys(obj).filter((k) => k.startsWith("rv:")).map((k) => k.slice(3)); // analysed again after it was deleted
    if (back.length) try { localStorage.setItem("kb-deleted", JSON.stringify(JSON.parse(localStorage.getItem("kb-deleted") || "[]").filter((id) => !back.includes(id)))); } catch { /* storage unavailable */ }
    if (!db) Object.assign(mem, obj);
    else {
      const t = db.transaction("kv", "readwrite"), s = t.objectStore("kv");
      for (const [k, v] of Object.entries(obj)) s.put(v, k);
      await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); });
    }
    listeners.forEach((f) => f(ch));
  }
  // The phone layout keeps its own copy of every analysis (database "kibitz") and would sync it back
  async function dropReviews(ids) {
    try { localStorage.setItem("kb-deleted", JSON.stringify([...new Set([...JSON.parse(localStorage.getItem("kb-deleted") || "[]"), ...ids])].slice(-2000))); } catch { /* storage unavailable */ }
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open("kibitz", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("games", { keyPath: "id" });
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    const t = db.transaction("games", "readwrite"); ids.forEach((id) => t.objectStore("games").delete(id));
    await new Promise((res) => (t.oncomplete = t.onerror = res)); db.close();
  }
  async function remove(keys) {
    const list = typeof keys === "string" ? [keys] : keys, db = await DB;
    if (!db) list.forEach((k) => delete mem[k]);
    else {
      const t = db.transaction("kv", "readwrite"), s = t.objectStore("kv");
      list.forEach((k) => s.delete(k));
      await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); });
      const ids = list.filter((k) => k.startsWith("rv:")).map((k) => k.slice(3));
      if (ids.length) await dropReviews(ids).catch(() => {});
    }
  }
  window.chrome = window.chrome || {};
  chrome.storage = { local: { get, set, remove }, onChanged: { addListener: (f) => listeners.push(f) } };
  chrome.runtime = { getManifest: () => ({ version: "web" }) };

  // ---------- The Rechess extension in this browser (bridge.js marks the page): analyses and the username both ways ----------
  // Same messages as the phone layout (app.js). The dashboard redraws itself when "games" changes (onChanged above).
  const pending = new Map(); let seq = 0;
  window.addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== window || !m || m.kb !== "ext") return;
    const r = pending.get(m.id); if (r) { pending.delete(m.id); r(m); }
  });
  const ask = (op, extra) => new Promise((res) => {
    const id = ++seq; pending.set(id, res);
    window.postMessage({ kb: "app", id, op, ...extra }, location.origin);
    setTimeout(() => { if (pending.delete(id)) res(null); }, 8000);
  });
  const deleted = () => { try { return JSON.parse(localStorage.getItem("kb-deleted") || "[]"); } catch { return []; } };
  let syncing = false;
  async function extSync() {
    if (syncing || !document.documentElement.dataset.kibitzExt) return;
    syncing = true;
    try {
      const mine = (await get("games")).games || {}, gone = deleted();
      const p = await ask("pull", { have: [...Object.keys(mine), ...gone] });
      if (!p || !p.ok) return;
      const theirs = p.games || {}, add = {}, games = { ...mine };
      for (const [id, rv] of Object.entries(p.reviews || {})) {
        if (mine[id] || gone.includes(id) || !theirs[id] || !rv || !rv.fens) continue;
        games[id] = theirs[id]; add["rv:" + id] = rv;
      }
      const s = (await get("settings")).settings || {};
      if (!s.username && p.username) add.settings = { ...s, username: p.username };
      if (Object.keys(add).length) await set(Object.keys(add).some((k) => k.startsWith("rv:")) ? { ...add, games } : add);
      // analyses only this page has go to the extension
      const out = Object.keys(mine).filter((id) => !theirs[id] && /^(\d{5,20}|[A-Za-z0-9]{8})$/.test(id));
      if (out.length) {
        const rvs = await get(out.map((id) => "rv:" + id)), g = {}, r = {};
        out.forEach((id) => { if (rvs["rv:" + id]) { g[id] = mine[id]; r[id] = rvs["rv:" + id]; } });
        if (Object.keys(g).length) await ask("push", { games: g, reviews: r });
      }
    } catch { /* the extension is optional */ }
    finally { syncing = false; }
  }
  window.KB_EXT = () => document.documentElement.dataset.kibitzExt || null;
  window.addEventListener("load", () => setTimeout(extSync, 300));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) extSync(); });
})();
