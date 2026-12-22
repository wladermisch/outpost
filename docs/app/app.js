// Rechess web app: load games from chess.com's public data, analyse them with Stockfish in the browser, review them.
(() => {
  "use strict";
  if (document.documentElement.classList.contains("kb-go")) return; // early.js is already moving on to the dashboard
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const Chess = window.__Chess;

  // ---------- Move classes (same colours as the extension) ----------
  const cls = (name, sym, col) => ({ get name() { return t(name); }, sym, col });
  const CLS = {
    brilliant: cls("Brilliant", "!!", "#26c2a3"), great: cls("Great", "!", "#749bbf"),
    best: cls("Best", `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M12 2.8l2.8 5.9 6.4.9-4.7 4.5 1.2 6.4L12 17.400 6.300 20.500l1.200-6.400L2.800 9.600l6.400-.9z"/></svg>`, "#81b64c"), excellent: cls("Excellent", `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M2.500 10.200h4V21h-4zM8 10.200l3.700-6.600c1.600-.2 2.700 1.100 2.400 2.600l-.7 3.200h5.800a2 2 0 011.900 2.600l-2 6.800A2 2 0 0117.200 20.200H8z"/></svg>`, "#a3c96b"),
    good: cls("Good", `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="#fff" stroke-width="3.400" stroke-linecap="round" stroke-linejoin="round" d="M5 12.500l4.700 4.700L19 7.300"/></svg>`, "#95b776"), tricky: cls("Tricky", "!?", "#a46bd8"), book: cls("Theory", `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M2.800 5.200C6 4 9.300 4.400 12 6.400c2.700-2 6-2.400 9.200-1.200V19c-3.200-1.200-6.500-.8-9.200 1.200C9.300 18.200 6 17.800 2.800 19z"/><path stroke="#a88865" stroke-width="1.600" d="M12 7v12.500"/></svg>`, "#a88865"),
    inaccuracy: cls("Inaccuracy", "?!", "#f7c631"), mistake: cls("Mistake", "?", "#ffa459"),
    miss: cls("Miss", `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="#fff" stroke-width="3.400" stroke-linecap="round" d="M6.500 6.500l11 11M17.500 6.500l-11 11"/></svg>`, "#ff7769"), blunder: cls("Blunder", "??", "#fa412d"),
  };
  const ORDER = Object.keys(CLS);
  const BADGE = ["brilliant", "great", "tricky", "inaccuracy", "mistake", "miss", "blunder"];
  const BAD = ["inaccuracy", "mistake", "miss", "blunder"];
  const lc = (s) => String(s || "").toLowerCase();
  const DRAWS = ["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"];

  // ---------- Storage ----------
  const LS = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
  };
  let SET = { depth: 12, speed: "balanced", ...LS.get("kb-settings", {}) };
  let USER = LS.get("kb-user", ""); // chess.com name
  let LIU = LS.get("kb-lichess", ""); // Lichess name: either account alone, or both together
  const ME = () => USER || LIU;
  const isMe = (n) => { const x = String(n || "").toLowerCase(); return !!x && (x === USER.toLowerCase() || x === LIU.toLowerCase()); };
  const saveSet = () => LS.set("kb-settings", SET);
  if (SET.sound === false) { KBBoard.setSound(false); delete SET.sound; saveSet(); } // the switch moved to "Board & sound"

  // Saved analyses live in IndexedDB; falls back to memory when it is unavailable (private mode)
  const MEM = new Map();
  const dbP = new Promise((res) => {
    try {
      const r = indexedDB.open("kibitz", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("games", { keyPath: "id" });
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
  async function store(mode, fn) {
    const d = await dbP;
    if (!d) return null;
    return new Promise((res) => {
      let out;
      const trx = d.transaction("games", mode);
      out = fn(trx.objectStore("games"));
      trx.oncomplete = () => res(out && "result" in out ? out.result : null);
      trx.onerror = () => res(null);
    });
  }
  const dbPut = async (rec) => { MEM.set(rec.id, rec); await store("readwrite", (s) => s.put(rec)); };
  const dbGet = async (id) => (await store("readonly", (s) => s.get(id))) || MEM.get(id) || null;
  // Deleted analyses are remembered, otherwise the desktop dashboard or the extension would bring them back at the next sync
  const gone = () => new Set(LS.get("kb-deleted", []));
  const setGone = (s) => LS.set("kb-deleted", [...s].slice(-2000));
  const forget = async (ids) => { const s = gone(); ids.forEach((id) => s.add(String(id))); setGone(s); await deskDel(ids).catch(() => {}); };
  const dbDel = async (id) => { MEM.delete(id); await store("readwrite", (s) => s.delete(id)); await forget([id]); };
  const dbAll = async () => {
    const rows = (await store("readonly", (s) => s.getAll())) || [...MEM.values()];
    return rows.sort((a, b) => b.ts - a.ts);
  };
  const dbClear = async () => { const ids = (await dbAll()).map((r) => r.id); MEM.clear(); await store("readwrite", (s) => s.clear()); await forget(ids); };

  // ---------- Small helpers ----------
  let toastTimer;
  function toast(text) {
    const e = $("#toast"); e.textContent = text; e.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => (e.hidden = true), 2400);
  }
  const f1 = (v) => (v == null ? "–" : v.toFixed(1));
  const fmtDate = (ts) => new Date(ts).toLocaleDateString(KB_I18N.locale(), { day: "numeric", month: "short", year: "numeric" });
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  async function getJson(url) {
    const r = await fetch(url);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("chess.com: HTTP " + r.status);
    return r.json();
  }
  const apiUser = () => encodeURIComponent(USER.toLowerCase());

  // ---------- Views ----------
  let current = "home", backTo = "#/", countNext = true; // countNext: the ratings count up when the home page comes into view
  // numbers count up from zero (once per visit of a page), unless reduced motion is asked for
  function countUp(root) {
    if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    root.querySelectorAll("b").forEach((el) => {
      const m = /^(\d+)$/.exec(el.textContent.trim()); if (!m) return;
      const end = +m[1], t0 = performance.now(), dur = 650;
      const step = (now) => { const k = Math.min(1, (now - t0) / dur); el.textContent = String(Math.round(end * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }
  function show(name) {
    current = name;
    if (name !== "view") backTo = name === "player" ? location.hash : "#/"; // "Back" in a review returns to the player it was opened from
    if (name === "home") countNext = true;
    ["onboard", "home", "training", "games", "player", "view", "settings"].forEach((v) => ($("#v-" + v).hidden = v !== name));
    document.body.classList.toggle("onboarding", name === "onboard");
    document.body.classList.toggle("reviewing", name === "view");
    syncDeskClass();
    document.documentElement.classList.toggle("kb-lock", name === "view" && !document.body.classList.contains("deskmode"));
    if (name !== "view") { stopPlay(); closeVarEngine(); }
    document.body.classList.remove("sheet-open");
    document.querySelectorAll(".tabs a").forEach((a) => a.classList.toggle("on", a.dataset.tab === name));
    window.scrollTo(0, 0);
  }
  // Desktop browsers get the dashboard (dash.html, the extension's dashboard) instead of the phone layout
  localStorage.removeItem("kb-view"); // older versions kept the choice forever; now it only lasts for the visit
  const qv = new URLSearchParams(location.search).get("view");
  if (qv === "mobile" || qv === "desktop") { sessionStorage.setItem("kb-view", qv); history.replaceState(null, "", location.pathname + location.hash); }
  // by device type only: touch screens on Windows laptops report a coarse pointer, so pointer media queries are not reliable
  function isDesktop() { return !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform)); }
  function wantDash() { return isDesktop() && sessionStorage.getItem("kb-view") !== "mobile"; }
  // a tablet held sideways has room for the computer review (board as high as the screen, panel beside it), with the app's own header
  function tabletWide() { return !wantDash() && current === "view" && matchMedia("(min-width: 1000px) and (orientation: landscape)").matches; }
  function syncDeskClass() {
    const tab = tabletWide();
    document.body.classList.toggle("deskmode", wantDash() || tab);
    document.body.classList.toggle("tablet", tab);
  }
  syncDeskClass(); // right away: early.js keeps the page hidden until the layout is known
  function route() {
    const h = location.hash;
    syncDeskClass();
    if (TRAINING.isOpen()) TRAINING.close(true); // back button while a puzzle is open
    if (!h.startsWith("#/training")) TRAINING.stopBackground();
    // a game opens without an account too (a Lichess game from the computer dashboard, an imported PGN)
    const sh = /^#\/s\/([A-Za-z0-9_-]+)(?:\.(\d+)(b?))?$/.exec(h);
    if (sh) { openShared(sh[1], +sh[2] || 0, sh[3] === "b"); return; }
    const pm = /^#\/player\/(cc|li)\/([^/]+)$/.exec(h);
    if (pm) { stopRun(); let n; try { n = decodeURIComponent(pm[2]); } catch { n = pm[2]; } show("player"); renderPlayer(pm[1], n); return; }
    const m = /^#\/game\/(.+)$/.exec(h);
    if (m) {
      let id; try { id = decodeURIComponent(m[1]); } catch { id = m[1]; }
      if (run && run.id === id) { show("view"); return; }
      dbGet(id).then((rec) => { if (location.hash !== h) return; if (rec) openRecord(rec); else { history.replaceState(null, "", "#/"); route(); } });
      return;
    }
    if (!ME()) { stopRun(); show("onboard"); return; }
    stopRun();
    // back to the dashboard page the review was opened from (desk-boot.js remembers it)
    if (wantDash() && !/[?&](url|text|title)=/.test(location.search)) { location.replace(/^dash\.html(#[\w/-]*)?$/.test(sessionStorage.getItem("kb-ret") || "") ? sessionStorage.getItem("kb-ret") : "dash.html"); return; }
    if (h.startsWith("#/settings")) { show("settings"); renderSettings(); }
    else if (h.startsWith("#/training")) { show("training"); renderTraining(h.split("/")[2]); }
    else if (h === "#/games") { show("games"); renderGamesView(); }
    else { show("home"); renderHome(); }
  }

  // ---------- Account data (cached, refreshed every time the app opens) ----------
  let PROFILE = LS.get("kb-profile", null), LIST = LS.get("kb-games", []);
  let ARCH = [], AIDX = 0, shown = 30, refreshing = false, lastRefresh = 0, refreshErr = "";
  let LIP = LS.get("kb-liprofile", null), LIUNTIL = 0, LIMORE = false; // Lichess profile; paging through its games
  async function liGet(url, accept) {
    const r = await fetch(url, { headers: { Accept: accept || "application/json" } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error("Lichess: HTTP " + r.status);
    return accept === "application/x-ndjson" ? r.text() : r.json();
  }
  const LI_SPEED = { ultraBullet: "bullet", bullet: "bullet", blitz: "blitz", rapid: "rapid", classical: "classical", correspondence: "daily" };
  function liItem(g, who) {
    if (!g || g.variant !== "standard" || !g.pgn || ["aborted", "noStart", "created", "started"].includes(g.status)) return null;
    const P = g.players || {}, wn = P.white && P.white.user && P.white.user.name, isW = who ? String(wn || "").toLowerCase() === who.toLowerCase() : isMe(wn);
    const me = isW ? P.white : P.black, opp = isW ? P.black : P.white;
    if (!me || !opp) return null;
    return {
      id: g.id, kind: "lichess", src: "li", pgn: g.pgn, ts: g.lastMoveAt || g.createdAt, tc: LI_SPEED[g.speed] || g.speed,
      color: isW ? "w" : "b", opp: opp.user ? opp.user.name : opp.aiLevel ? t("Stockfish level {n}", { n: opp.aiLevel }) : t("Anonymous"), oR: opp.rating, me: me.rating,
      res: !g.winner ? "d" : g.winner === (isW ? "white" : "black") ? "w" : "l",
      acc: me.analysis && me.analysis.accuracy != null ? me.analysis.accuracy : null,
    };
  }
  // the next page of Lichess games, newest first (one JSON line per game)
  async function liGames(max) {
    const txt = await liGet(`https://lichess.org/api/games/user/${encodeURIComponent(LIU)}?max=${max}${LIUNTIL ? "&until=" + LIUNTIL : ""}&pgnInJson=true&accuracy=true&clocks=false&evals=false&opening=true`, "application/x-ndjson");
    const rows = String(txt || "").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
    LIMORE = rows.length === max;
    if (rows.length) LIUNTIL = Math.min(...rows.map((g) => g.createdAt)) - 1;
    return rows.map((g) => liItem(g)).filter(Boolean);
  }
  const savedIds = async () => new Set((await dbAll()).map((r) => r.id));
  function toItem(g, who = USER) {
    if (!g || !g.white || !g.black || g.rules !== "chess" || !g.pgn) return null;
    const isW = (g.white.username || "").toLowerCase() === who.toLowerCase();
    const me = isW ? g.white : g.black, opp = isW ? g.black : g.white;
    if (me.result === "aborted" || opp.result === "aborted") return null;
    const url = String(g.url);
    return {
      id: url.split("/").pop(), kind: url.includes("/daily/") ? "daily" : "live", pgn: g.pgn, ts: g.end_time * 1000, tc: g.time_class,
      color: isW ? "w" : "b", opp: opp.username, oR: opp.rating, me: me.rating,
      res: me.result === "win" ? "w" : DRAWS.includes(me.result) ? "d" : "l",
      acc: g.accuracies ? (isW ? g.accuracies.white : g.accuracies.black) : null,
    };
  }
  // ---------- The overview widgets (widgets.js): your games of the period they need (90 days or more), as short records ----------
  // kept with the account names, so a switched account never shows the old games
  const histKey = () => lc(USER) + "|" + lc(LIU);
  let histLoading = false;
  const histNow = () => { const h = LS.get("kb-hist", null); return h && h.k === histKey() && Array.isArray(h.games) ? h.games : []; };
  const LI_HOW = { mate: "checkmated", resign: "resigned", outoftime: "timeout", timeout: "abandoned", stalemate: "stalemate", draw: "agreed" };
  function openingFrom(pgn) {
    const slug = (/\[ECOUrl "([^"]+)"\]/.exec(pgn || "") || [])[1];
    try {
      const body = String(pgn || "").replace(/^\[.*\]\s*$/gm, "").replace(/\{[^}]*\}/g, " ").replace(/\([^)]*\)/g, " ");
      const sans = body.split(/\s+/).filter((w) => w && !/^\d+\.+$/.test(w) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(w)).slice(0, 30);
      const c = new window.__Chess(), fens = [c.fen()];
      for (const x of sans) { if (!c.move(x)) break; fens.push(c.fen()); }
      const o = window.KBOpenings && KBOpenings.find(fens);
      if (o) return o.name.split(":")[0];
    } catch {}
    if (!slug) return "";
    const words = slug.split("/").pop().split("-"), cut = words.findIndex((w) => /\d/.test(w)), w = (cut >= 0 ? words.slice(0, cut) : words).slice(0, 3);
    return w.join(" ");
  }
  async function loadHist() {
    if (histLoading) return;
    histLoading = true;
    try {
      const days = window.KBWidgets ? KBWidgets.need() : 90;
      const since = Date.now() / 1000 - days * 86400, d = new Date(since * 1000), first = d.getUTCFullYear() * 100 + d.getUTCMonth() + 1, out = [];
      if (USER) for (const url of ARCH.filter((u) => { const m = /(\d{4})\/(\d{2})$/.exec(u); return m && +m[1] * 100 + +m[2] >= first; })) {
        const data = await getJson(url);
        ((data && data.games) || []).forEach((g) => {
          if (!g.white || !g.black || g.rules !== "chess" || g.end_time < since) return;
          const isW = lc(g.white.username) === lc(USER), me = isW ? g.white : g.black, opp = isW ? g.black : g.white;
          if (me.result === "aborted" || opp.result === "aborted") return;
          const res = me.result === "win" ? "w" : DRAWS.includes(me.result) ? "d" : "l";
          out.push({ src: "cc", t: g.end_time, res, how: res === "w" ? opp.result : me.result, tc: g.time_class, c: isW ? "w" : "b", me: me.rating, oR: opp.rating, opp: opp.username,
            acc: g.accuracies ? (isW ? g.accuracies.white : g.accuracies.black) : null, op: openingFrom(g.pgn), mv: Math.max(0, ...[...String(g.pgn || "").matchAll(/\b(\d+)\.(?=\s)/g)].map((m) => +m[1])) });
        });
      }
      if (LIU) {
        const txt = await liGet(`https://lichess.org/api/games/user/${encodeURIComponent(LIU)}?since=${Math.round(since * 1000)}&max=${days > 90 ? 600 : 300}&moves=true&accuracy=true&clocks=false&evals=false&opening=true`, "application/x-ndjson");
        String(txt || "").split("\n").filter((l) => l.trim()).forEach((l) => {
          let g; try { g = JSON.parse(l); } catch { return; }
          if (!g || g.variant !== "standard" || ["aborted", "noStart", "created", "started"].includes(g.status)) return;
          const P = g.players || {}, isW = lc(P.white && P.white.user && P.white.user.name) === lc(LIU), me = isW ? P.white : P.black, opp = isW ? P.black : P.white;
          if (!me || !opp) return;
          const res = !g.winner ? "d" : g.winner === (isW ? "white" : "black") ? "w" : "l";
          out.push({ src: "li", t: Math.round((g.lastMoveAt || g.createdAt) / 1000), res, how: res === "d" ? (g.status === "stalemate" ? "stalemate" : "agreed") : LI_HOW[g.status] || g.status, tc: LI_SPEED[g.speed] || g.speed, c: isW ? "w" : "b", me: me.rating, oR: opp.rating,
            opp: opp.user ? opp.user.name : "AI", acc: me.analysis ? me.analysis.accuracy : null, op: g.opening && g.opening.name ? g.opening.name.split(":")[0] : "", mv: Math.ceil(String(g.moves || "").split(" ").filter(Boolean).length / 2) });
        });
      }
      LS.set("kb-hist", { k: histKey(), days, games: out.sort((a, b) => b.t - a.t) });
    } catch {} // the widgets keep the last loaded games
    histLoading = false;
  }
  function renderWidgets() {
    const box = $("#widgets");
    if (!box || !window.KBWidgets) return;
    const names = { rapid: t("Rapid"), blitz: t("Blitz"), bullet: t("Bullet"), daily: t("Daily"), classical: t("Classical") }, bothAcc = !!(USER && LIU), ratings = [];
    if (USER) Object.entries((PROFILE && PROFILE.ratings) || {}).forEach(([k, r]) => ratings.push({ key: "cc:" + k, name: (names[k] || k) + (bothAcc ? " · chess.com" : ""), r }));
    if (LIU) Object.entries((LIP && LIP.ratings) || {}).forEach(([k, r]) => ratings.push({ key: "li:" + k, name: (names[k] || k) + (bothAcc ? " · Lichess" : ""), r }));
    // a widget or the period now wants older games than loaded: fetch them, then draw again
    const onNeed = (days) => {
      const h = LS.get("kb-hist", null), key = histKey() + "|" + days;
      if (h && h.k === histKey() && (h.days || 90) >= days) return;
      if (histLoading || renderWidgets.tried === key) return; // tried already: no loop when loading fails
      renderWidgets.tried = key;
      loadHist().then(() => current === "home" && renderWidgets());
    };
    // what is new in 2.0, once, above the overview
    let nb = $("#mnews");
    if (!nb) { nb = document.createElement("div"); nb.id = "mnews"; box.before(nb); }
    nb.innerHTML = LS.get("kb-news", "") === "2.0" ? "" : `<section class="card m-news"><div class="m-news-num" aria-hidden="true">2.0</div>
      <div><small class="muted">${t("New in Rechess")}</small><h2>${t("The overview, like on the computer")}</h2>
      <ul>${[t("All widgets of the computer dashboard, with their settings."), t("Customise right on the widgets: drag them by their bar, hide them, set them up."), t("Each widget can have its own period, up to a year."), t("On the computer: sync your settings between devices.")].map((x) => `<li>${x}</li>`).join("")}</ul>
      <button class="btn small primary" data-mnews>${t("Got it")}</button></div></section>`;
    const nx = nb.querySelector("[data-mnews]"); if (nx) nx.onclick = () => { LS.set("kb-news", "2.0"); nb.innerHTML = ""; };
    KBWidgets.render(box, { games: histNow(), ratings, loading: histLoading || refreshing, onNeed, toast });
    onNeed(KBWidgets.need());
  }
  async function loadGames(reset) {
    if (reset) {
      ARCH = []; AIDX = 0; shown = 30; LIUNTIL = 0; LIMORE = !!LIU;
      if (USER) {
        const a = await getJson(`https://api.chess.com/pub/player/${apiUser()}/games/archives`);
        if (!a) throw new Error(t("Account “{u}” not found", { u: USER }));
        ARCH = (a.archives || []).slice().reverse();
      }
    }
    const fresh = [];
    let added = 0, months = 0;
    while (USER && AIDX < ARCH.length && added < 12 && months < 4) {
      const data = await getJson(ARCH[AIDX++]);
      months++;
      const items = ((data && data.games) || []).map((g) => toItem(g)).filter(Boolean);
      fresh.push(...items); added += items.length;
    }
    if (LIU && LIMORE) fresh.push(...(await liGames(20)));
    // both accounts: one list, newest first
    if (reset) LIST = fresh; else LIST.push(...fresh);
    LIST.sort((x, y) => y.ts - x.ts);
    if (reset) LS.set("kb-games", LIST.slice(0, 30));
  }
  async function refresh(manual) {
    if (!ME() || refreshing) return;
    refreshing = true; refreshErr = "";
    document.body.classList.add("refreshing");
    try {
      if (USER) {
        const u = apiUser();
        const [player, stats] = await Promise.all([getJson(`https://api.chess.com/pub/player/${u}`), getJson(`https://api.chess.com/pub/player/${u}/stats`)]);
        if (!player) throw new Error(t("Account “{u}” not found", { u: USER }));
        const ratings = {};
        ["rapid", "blitz", "bullet", "daily"].forEach((k) => { const s = stats && stats["chess_" + k]; if (s && s.last) ratings[k] = s.last.rating; });
        PROFILE = { username: player.username || USER, avatar: player.avatar || "", title: player.title || "", ratings };
        LS.set("kb-profile", PROFILE);
      }
      if (LIU) {
        const p = await liGet(`https://lichess.org/api/user/${encodeURIComponent(LIU)}`);
        if (!p || p.disabled) throw new Error(t("Lichess account “{u}” not found", { u: LIU }));
        const ratings = {};
        Object.entries({ rapid: "rapid", blitz: "blitz", bullet: "bullet", classical: "classical", correspondence: "daily" }).forEach(([pk, k]) => { const f = p.perfs && p.perfs[pk]; if (f && f.games && !f.prov) ratings[k] = f.rating; });
        LIP = { username: p.username || LIU, title: p.title || "", ratings };
        LS.set("kb-liprofile", LIP);
      }
      await loadGames(true);
      lastRefresh = Date.now();
      loadHist().then(() => current === "home" && renderWidgets());
      countMe();
      if (manual) toast(t("Up to date"));
    } catch (e) {
      refreshErr = e instanceof TypeError ? t("Could not load games. Check your connection.") : e.message;
    }
    refreshing = false;
    document.body.classList.remove("refreshing");
    renderChip();
    if (current === "home") renderHome();
    if (current === "games") renderGamesView();
    // optional: analyse the newest game on its own
    if (SET.auto && !refreshErr && LIST[0] && !run && current !== "view" && !(await savedIds()).has(LIST[0].id)) startGame(LIST[0]);
  }
  // Anonymous user counter: once a day, a one-way hash of the name is stored (see Privacy in the docs)
  function countMe() {
    const day = new Date().toISOString().slice(0, 10), key = "kb-count";
    const who = ME().toLowerCase();
    if (LS.get(key, "") === who + "|" + day || !["wladermisch.github.io", "outpostchess.pages.dev", "rechess.pages.dev"].includes(location.hostname)) return;
    fetch("https://kibitz-users.ermisch-wlad.workers.dev/hello", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ u: who }) })
      .then((r) => r.ok && LS.set(key, who + "|" + day)).catch(() => {});
  }
  function renderChip() {
    const c = $("#chip"), name = ME(); c.hidden = !name;
    if (!name) return;
    const av = USER && PROFILE && PROFILE.avatar;
    $("#chipAv").innerHTML = av ? `<img src="${esc(av)}" alt="">` : esc(name[0].toUpperCase());
    const img = $("#chipAv img"); if (img) img.addEventListener("error", () => ($("#chipAv").textContent = name[0].toUpperCase()));
    $("#chipName").textContent = name;
    $("#dName").textContent = name; $("#dAv").innerHTML = $("#chipAv").innerHTML;
  }
  const ago = (ts) => {
    const s = Math.max(0, (Date.now() - ts) / 1000), rtf = new Intl.RelativeTimeFormat(KB_I18N.locale(), { numeric: "auto" });
    if (s < 3600) return rtf.format(-Math.max(1, Math.round(s / 60)), "minute");
    if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour");
    return rtf.format(-Math.round(s / 86400), "day");
  };
  const RES = () => ({ w: t("Win"), l: t("Loss"), d: t("Draw") });
  function itemHtml(g, i, saved, other) {
    const done = saved.has(g.id);
    return `<li><button class="item" data-i="${i}"><span class="res ${g.res}">${RES()[g.res]}</span>
      <span class="main"><span class="nm"><b>${esc(g.opp)}</b> <small>(${g.oR || "?"})</small></span><small class="sub">${esc(g.tc)} · ${ago(g.ts)} · ${g.color === "w" ? t("White") : t("Black")}${g.acc != null ? " · " + t(g.src === "li" ? "Lichess accuracy {n}" : "chess.com accuracy {n}", { n: f1(g.acc) }) : ""}${USER && LIU && !other ? ` <span class="src-tag">${g.src === "li" ? "Lichess" : "chess.com"}</span>` : ""}</small></span>
      <span class="go${done ? " done" : ""}">${done ? t("View") : t("Analyse")}</span></button></li>`;
  }
  const bindItems = (root) => root.querySelectorAll(".item[data-i]").forEach((b) => (b.onclick = () => startGame(LIST[+b.dataset.i])));

  // ---------- Home ----------
  async function renderHome() {
    renderChip();
    if (!$("#pName").value) $("#pSrc").value = LIU && !USER ? "li" : "cc";
    renderRecent();
    const saved = await savedIds();
    const P = (USER ? PROFILE : LIP) || {}, name = ME(), bothAcc = !!(USER && LIU);
    $("#profile").innerHTML = `<span class="av big">${USER && P.avatar ? `<img src="${esc(P.avatar)}" alt="">` : esc(name[0].toUpperCase())}</span>
      <div><h1>${P.title ? `<span class="title-badge">${esc(P.title)}</span> ` : ""}${esc(P.username || name)}${!USER ? ` <span class="src-tag">Lichess</span>` : ""}</h1>
      <p class="muted">${bothAcc ? esc(t("Lichess: {name}", { name: (LIP && LIP.username) || LIU })) + " · " : ""}${refreshing ? t("Updating …") : refreshErr ? esc(refreshErr) : lastRefresh ? t("Up to date") : ""}</p></div>`;
    const pi = $("#profile img"); if (pi) pi.addEventListener("error", () => pi.remove());
    const names = { rapid: t("Rapid"), blitz: t("Blitz"), bullet: t("Bullet"), daily: t("Daily"), classical: t("Classical") };
    // ratings of both sites stay apart: Lichess numbers run higher
    const rows = [];
    if (USER) { const rt = (PROFILE && PROFILE.ratings) || {}; Object.keys(names).forEach((k) => rt[k] && rows.push([names[k], rt[k], bothAcc ? "chess.com" : ""])); }
    if (LIU) { const rt = (LIP && LIP.ratings) || {}; Object.keys(names).forEach((k) => rt[k] && rows.push([names[k], rt[k], bothAcc ? "Lichess" : ""])); }
    const firstPaint = countNext; countNext = false;
    $("#ratings").innerHTML = rows.map(([n, r, src]) => `<div class="rate"><small>${n}${src ? ` <span class="src-tag">${src}</span>` : ""}</small><b>${r}</b></div>`).join("");
    // latest game: the thing you most likely opened the app for
    const g = LIST[0], box = $("#latest");
    if (!g) { box.innerHTML = refreshing ? `<div class="skel big" role="status" aria-label="${t("Loading your games …")}"></div>` : ""; }
    else {
      const done = saved.has(g.id);
      box.innerHTML = `<div class="latest-card${done ? " done" : ""}"><small>${t("Your latest game")}</small>
        <div class="l-main"><span class="res ${g.res}">${RES()[g.res]}</span><div><b>${t("vs {opp}", { opp: esc(g.opp) })}</b> <small>(${g.oR || "?"})</small><small class="sub">${esc(g.tc)} · ${ago(g.ts)}</small></div></div>
        <button class="btn primary big" data-latest>${done ? t("View analysis") : t("Analyse now")}</button></div>`;
      box.querySelector("[data-latest]").onclick = () => startGame(g);
    }
    await TRAINING.load();
    $("#dailyTile").innerHTML = `<h2>${t("Daily puzzle")}</h2>${TRAINING.dailyTile()}`;
    $("#dailyTile [data-daily-tile]").onclick = () => { if (TRAINING.dailyDone()) goTraining("daily"); else TRAINING.openDaily(); };
    renderStats();
    renderWidgets();
    $("#deskHome").hidden = !isDesktop();
    if (firstPaint) countUp($("#ratings"));
    maybeTour();
  }
  // ---------- First visit: a short guided tour (tour.js) ----------
  function startTour() {
    KBTour.start([
      { title: t("Welcome to Rechess"), text: t("Rechess reviews your games with Stockfish on this device. A quick tour of the most important places – it takes half a minute.") },
      { sel: "#latest [data-latest]", title: t("Analyse your latest game"), text: t("One tap and every move is rated: best, mistake, blunder, with the better move, an evaluation bar and your accuracy.") },
      { sel: '.tabs a[data-tab="games"]', title: t("All your games"), text: t("Analyse any of them, several at once, or paste a PGN or a game link.") },
      { sel: '.tabs a[data-tab="training"]', title: t("Training"), text: t("A daily puzzle, a coach to play against, your own mistakes as exercises, openings and endgames.") },
      { sel: "#pSearch", title: t("Look at other players"), text: t("Ratings, statistics and games of any chess.com or Lichess player. Their games can be analysed like yours.") },
      { title: t("In the analysis"), text: t("Tap a move to jump there, or move the pieces yourself: your own moves are rated too. The share button at the top sends the analysis as a link that opens without an account.") },
    ], { onDone: () => LS.set("kb-tour", 1) });
  }
  function maybeTour() {
    if (LS.get("kb-tour", 0) || !window.KBTour || KBTour.isOpen() || current !== "home") return;
    setTimeout(() => { if (current === "home" && !LS.get("kb-tour", 0) && !KBTour.isOpen()) startTour(); }, 900);
  }

  async function renderStats() {
    const games = LIST.slice(0, 30);
    const rows = (await dbAll()).filter((r) => r.cnt && r.headers && [r.headers.White, r.headers.Black].some(isMe));
    const out = [];
    if (games.length) {
      const w = games.filter((g) => g.res === "w").length, d = games.filter((g) => g.res === "d").length, l = games.length - w - d;
      out.push([t("Last {n} games", { n: games.length }), `<span class="g">${w}</span> / <span>${d}</span> / <span class="r">${l}</span>`, t("Wins / draws / losses")]);
      const acc = games.filter((g) => g.acc != null);
      const site = acc.every((g) => g.src === "li") ? t("Lichess accuracy") : acc.some((g) => g.src === "li") ? t("Site accuracy") : t("chess.com accuracy");
      if (acc.length) out.push([site, f1(acc.reduce((s, g) => s + g.acc, 0) / acc.length), t("Average of {n} games", { n: acc.length })]);
    }
    if (rows.length) {
      let acc = 0, bl = 0, mi = 0, ina = 0, best = 0, mv = 0;
      rows.forEach((r) => {
        const side = isMe(r.headers.White) ? "w" : "b", c = (r.cnt && r.cnt[side]) || {};
        acc += r.acc[side]; bl += c.blunder || 0; mi += (c.mistake || 0) + (c.miss || 0); ina += c.inaccuracy || 0; best += (c.best || 0) + (c.brilliant || 0) + (c.great || 0);
        mv += Object.values(c).reduce((s, n) => s + n, 0);
      });
      const n = rows.length, per = (x) => f1(x / n);
      out.push([t("Rechess accuracy"), f1(acc / n), t("Average of {n} analysed games", { n })]);
      out.push([t("Blunders per game"), per(bl), t("Mistakes and misses: {m}", { m: per(mi) })]);
      out.push([t("Inaccuracies per game"), per(ina), ""]);
      out.push([t("Best moves"), mv ? Math.round((100 * best) / mv) + " %" : "–", t("Share of your moves")]);
    }
    $("#statsWrap").hidden = !out.length;
    $("#stats").innerHTML = out.map(([k, v, s]) => `<div class="stat"><small>${k}</small><b>${v}</b><small>${s}</small></div>`).join("");
    $("#statsNote").textContent = rows.length ? "" : t("Analyse some of your games to see mistakes and accuracy here.");
  }

  // ---------- Another player: profile, ratings and games, only kept while the page is open ----------
  let PL = null; // { src, name, key, profile, items, arch, aidx, until, more, loading, err }
  const plKey = (src, name) => src + ":" + name.toLowerCase();
  // the players you looked at last (shared with the desktop dashboard, same key)
  const recentPlayers = () => LS.get("kb-recent-players", []).filter((r) => r && (r.src === "cc" || r.src === "li") && /^[A-Za-z0-9_-]{2,30}$/.test(r.name));
  const addRecent = (src, name) => LS.set("kb-recent-players", [{ src, name }, ...recentPlayers().filter((r) => plKey(r.src, r.name) !== plKey(src, name))].slice(0, 8));
  function renderRecent() {
    const R = recentPlayers().slice(0, 6), box = $("#pRecent");
    box.innerHTML = R.length ? `<small>${t("Recently viewed")}</small>${R.map((r) => `<a class="chip-link" href="#/player/${r.src}/${encodeURIComponent(r.name)}">${esc(r.name)}<span>${r.src === "li" ? "Lichess" : "chess.com"}</span></a>`).join("")}` : "";
  }
  async function plLoad(first) {
    const p = PL;
    p.loading = true; p.err = ""; paintPlayer();
    try {
      if (p.src === "cc") {
        const u = encodeURIComponent(p.name.toLowerCase());
        if (first) {
          const [player, stats, a] = await Promise.all([getJson(`https://api.chess.com/pub/player/${u}`), getJson(`https://api.chess.com/pub/player/${u}/stats`), getJson(`https://api.chess.com/pub/player/${u}/games/archives`)]);
          if (!player) throw new Error(t("Account “{u}” not found", { u: p.name }));
          const ratings = {};
          ["rapid", "blitz", "bullet", "daily"].forEach((k) => { const s = stats && stats["chess_" + k]; if (s && s.last) ratings[k] = s.last.rating; });
          p.profile = { username: player.username || p.name, avatar: player.avatar || "", title: player.title || "", ratings, url: "https://www.chess.com/member/" + (player.username || p.name) };
          p.name = p.profile.username; addRecent(p.src, p.name);
          p.arch = ((a && a.archives) || []).slice().reverse(); p.aidx = 0;
        }
        let added = 0, months = 0;
        while (p.aidx < p.arch.length && added < 20 && months < 3) {
          const data = await getJson(p.arch[p.aidx++]); months++;
          const items = ((data && data.games) || []).map((g) => toItem(g, p.name)).filter(Boolean).sort((x, y) => y.ts - x.ts);
          p.items.push(...items); added += items.length;
        }
        p.more = p.aidx < p.arch.length;
      } else {
        if (first) {
          const pr = await liGet(`https://lichess.org/api/user/${encodeURIComponent(p.name)}`);
          if (!pr || pr.disabled) throw new Error(t("Lichess account “{u}” not found", { u: p.name }));
          const ratings = {};
          Object.entries({ rapid: "rapid", blitz: "blitz", bullet: "bullet", classical: "classical", correspondence: "daily" }).forEach(([pk, k]) => { const f = pr.perfs && pr.perfs[pk]; if (f && f.games && !f.prov) ratings[k] = f.rating; });
          p.profile = { username: pr.username || p.name, title: pr.title || "", ratings, url: "https://lichess.org/@/" + (pr.username || p.name) };
          p.name = p.profile.username; addRecent(p.src, p.name);
        }
        const max = 30;
        const txt = await liGet(`https://lichess.org/api/games/user/${encodeURIComponent(p.name)}?max=${max}${p.until ? "&until=" + p.until : ""}&pgnInJson=true&accuracy=true&clocks=false&evals=false&opening=true`, "application/x-ndjson");
        const rows = String(txt || "").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
        p.more = rows.length === max;
        if (rows.length) p.until = Math.min(...rows.map((g) => g.createdAt)) - 1;
        p.items.push(...rows.map((g) => liItem(g, p.name)).filter(Boolean));
      }
    } catch (e) { p.err = e instanceof TypeError ? t("Could not load games. Check your connection.") : e.message; }
    p.loading = false;
    if (PL === p) paintPlayer();
  }
  function renderPlayer(src, name) {
    if (!PL || PL.key !== plKey(src, name)) { PL = { src, name, key: plKey(src, name), profile: null, items: [], shown: 30, arch: [], aidx: 0, until: 0, more: false, loading: false, err: "" }; plLoad(true); }
    else paintPlayer();
  }
  async function paintPlayer() {
    if (current !== "player" || !PL) return;
    const p = PL, P = p.profile || {}, name = P.username || p.name, site = p.src === "li" ? "Lichess" : "chess.com";
    $("#pProfile").innerHTML = `<span class="av big">${P.avatar ? `<img src="${esc(P.avatar)}" alt="">` : esc(name[0].toUpperCase())}</span>
      <div><h1>${P.title ? `<span class="title-badge">${esc(P.title)}</span> ` : ""}${esc(name)} <span class="src-tag">${site}</span></h1>
      <p class="muted">${P.url ? `<a href="${esc(P.url)}" target="_blank" rel="noopener">${t("Profile on {site}", { site })} ↗</a>` : ""}</p></div>`;
    const pi = $("#pProfile img"); if (pi) pi.addEventListener("error", () => pi.remove());
    const names = { rapid: t("Rapid"), blitz: t("Blitz"), bullet: t("Bullet"), daily: t("Daily"), classical: t("Classical") }, rt = P.ratings || {};
    $("#pRatings").innerHTML = Object.keys(names).filter((k) => rt[k]).map((k) => `<div class="rate"><small>${names[k]}</small><b>${rt[k]}</b></div>`).join("");
    const L = p.items, out = [];
    if (L.length) {
      const w = L.filter((g) => g.res === "w").length, d = L.filter((g) => g.res === "d").length, acc = L.filter((g) => g.acc != null);
      out.push([t("Last {n} games", { n: L.length }), `<span class="g">${w}</span> / <span>${d}</span> / <span class="r">${L.length - w - d}</span>`, t("Wins / draws / losses")]);
      if (acc.length) out.push([t(p.src === "li" ? "Lichess accuracy" : "chess.com accuracy"), f1(acc.reduce((s, g) => s + g.acc, 0) / acc.length), t("Average of {n} games", { n: acc.length })]);
      const opp = L.filter((g) => g.oR); if (opp.length) out.push([t("Avg. opponent"), Math.round(opp.reduce((s, g) => s + g.oR, 0) / opp.length), t("rating of the opponents")]);
    }
    $("#pStats").innerHTML = out.map(([k, v, s]) => `<div class="stat"><small>${k}</small><b>${v}</b><small>${s}</small></div>`).join("");
    $("#pStatus").textContent = p.err || (p.loading ? t("Loading games of {u} …", { u: name }) : !L.length ? t("No games found.") : "");
    if (p.loading && !L.length) { $("#pGames").innerHTML = '<li class="skel"></li>'.repeat(5); $("#pMore").hidden = true; return; }
    const saved = await savedIds();
    if (PL !== p) return;
    $("#pGames").innerHTML = L.slice(0, p.shown).map((g, i) => itemHtml(g, i, saved, true)).join(""); // a busy player has hundreds of games a month
    $("#pGames").querySelectorAll(".item[data-i]").forEach((b) => (b.onclick = () => startGame(p.items[+b.dataset.i])));
    $("#pMore").hidden = !(p.more || L.length > p.shown) || p.loading;
  }

  // ---------- Shared analyses (a link with the whole review after the #) ----------
  let SHARED = null; // the code of the shared analysis that is open
  async function openShared(code, ply, black) {
    stopRun();
    show("view");
    $("#review").hidden = true; $("#viewErr").textContent = "";
    $("#vTitle").textContent = t("Shared analysis"); $("#vSub").textContent = "";
    try {
      const r = await FGRCore.unpackShare(code);
      if (!location.hash.includes(code)) return;
      const id = "s-" + hash(code), have = await dbGet(id);
      SHARED = { code, id, saved: !!have };
      startPly = Math.min(ply, r.moves.length);
      openRecord({ id, kind: "shared", ts: Date.now(), depth: (r.extra && r.extra.d) || null, shared: true, ...r, flip: black });
    } catch (e) {
      SHARED = null;
      $("#vTitle").textContent = t("Shared analysis");
      $("#viewErr").textContent = /this browser/.test(e && e.message) ? t("This browser cannot open shared analyses. Try a current Chrome, Edge, Firefox or Safari.") : t("This link is incomplete or broken. Ask for the link again.");
    }
  }
  // the link is made when a review opens: sharing on iPhone only works right after the tap
  async function prepareShare() {
    const rec = V && V.rec;
    $("#shareBtn").hidden = $("#pgnBtn").hidden = !rec;
    if (!rec || rec._share) return;
    try { rec._share = await FGRCore.packShare(rec, { d: rec.depth || undefined }); } catch { rec._share = null; }
  }
  const SHARE_BASE = location.origin + location.pathname.replace(/[^/]*$/, ""); // the app's folder on whichever address it runs (old links are forwarded)
  async function shareNow() {
    const rec = V && V.rec;
    if (!rec) return;
    if (!rec._share) await prepareShare();
    if (!rec._share) { toast(t("The link could not be made.")); return; }
    const ply = V.vr ? V.vr.base : V.ply, url = `${SHARE_BASE}#/s/${rec._share}${ply || V.flipped ? "." + ply + (V.flipped ? "b" : "") : ""}`;
    const H = rec.headers || {}, title = `${H.White || "?"} – ${H.Black || "?"} · Rechess`;
    if (navigator.share && !isDesktop()) { try { await navigator.share({ title, url }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(url); toast(t("Link copied. Anyone with it sees this analysis, no account needed.")); }
    catch { prompt(t("Copy the link:"), url); }
  }
  // the game with its analysis as PGN, for chess.com, Lichess or ChessBase
  async function copyPgn() {
    const rec = V && V.rec; if (!rec) return;
    const pgn = FGRCore.toPgn(rec, (san) => t("Better was {move}", { move: san }));
    try { await navigator.clipboard.writeText(pgn); toast(t("PGN copied, with evaluations")); }
    catch {
      const H = rec.headers || {}, a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([pgn], { type: "application/x-chess-pgn" }));
      a.download = `${H.White || "white"}-${H.Black || "black"}.pgn`.replace(/[^\w.-]+/g, "_"); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
  }
  async function saveShared() {
    const rec = V && V.rec;
    if (!rec || !rec.shared || !SHARED) return;
    const { shared, flip, extra, _share, _run, _op, ...keep } = rec;
    await dbPut({ ...keep, kind: "shared", ts: Date.now() });
    SHARED.saved = true; paintShared();
    toast(t("Saved to your analyses"));
  }
  function paintShared() {
    const b = $("#saveShared"), on = !!(V && V.rec && V.rec.shared && SHARED);
    b.hidden = !on || !ME();
    if (on) { b.disabled = SHARED.saved; b.textContent = SHARED.saved ? t("Saved") : t("Save"); }
  }

  // ---------- Training (training.js, shared with the dashboard) ----------
  let MINE = []; // key moments of the saved analyses, own moves only
  const SAVED = new Set(), FAILED = new Set(); // ids analysed on this device / games that could not be analysed in the background
  let bgEngine = null;
  const bgTodo = () => LIST.filter((g) => g.pgn && !SAVED.has(g.id) && !FAILED.has(g.id) && !gone().has(String(g.id)));
  // Training analyses more of your games while you train (one engine, kind to the battery)
  const background = {
    pending: () => bgTodo().length,
    start: async () => {},
    async next(onProgress, isCancelled) {
      const g = bgTodo()[0];
      if (!g) return null;
      onProgress(0, g.opp);
      try {
        if (!bgEngine) bgEngine = await openWebEngine({ ...engineCfg(), workers: 1 });
        await analyseAndSave(g, bgEngine, engineCfg().model, (p) => onProgress(p, g.opp), isCancelled);
      } catch (e) { if (isCancelled()) throw e; FAILED.add(g.id); if (/^engine:/.test(e.message)) throw e; } // an unreadable game is skipped
      await loadMine();
      return { label: g.opp };
    },
    stop: () => { if (bgEngine) bgEngine.close(); bgEngine = null; },
  };
  const TRAINING = KBTraining.create({
    cls: CLS, user: ME, toast, moments: () => MINE,
    engine: () => ({ model: "lite", depth: 12 }), open: (cfg) => openWebEngine(cfg),
    rating: () => { const r = (USER ? PROFILE && PROFILE.ratings : LIP && LIP.ratings) || {}; return r.rapid || r.blitz || r.daily || r.bullet || r.classical || 0; },
    maia: () => localStorage.getItem("kb-maia") !== "0",
    storage: {
      get: async () => { const db = await DESK; return db ? dreq(db.transaction("kv").objectStore("kv").get("train")) : LS.get("kb-train", null); },
      set: async (v) => { const db = await DESK; if (db) db.transaction("kv", "readwrite").objectStore("kv").put(v, "train"); else LS.set("kb-train", v); },
    },
    go: (sub) => goTraining(sub),
    noMistakes: () => `<a class="btn primary" href="#/games">${t("Go to your games")}</a>`,
    background,
  });
  function goTraining(sub) { const h = "#/training/" + sub; if (location.hash === h) renderTraining(sub); else location.hash = h; }
  async function loadMine() {
    const all = await dbAll();
    all.forEach((r) => SAVED.add(r.id));
    MINE = all.flatMap((r) => {
      const H = r.headers || {}, c = isMe(H.White) ? "w" : isMe(H.Black) ? "b" : null;
      if (!c) return [];
      const d = H.Date ? Date.parse(H.Date.replace(/\./g, "-")) : NaN;
      return (r.moments || []).filter((m) => m.c === c).map((m) => ({ ...m, id: r.id, color: c, opp: c === "w" ? H.Black : H.White, ts: (d || r.ts) / 1000 }));
    });
  }
  async function renderTraining(sub) {
    await loadMine();
    await TRAINING.load();
    const y = window.scrollY;
    $("#training").innerHTML = TRAINING.view(sub); TRAINING.bind($("#training"));
    window.scrollTo(0, y);
  }

  // ---------- Games tab ----------
  // ---------- Analyse several games at once (one after the other, the screen stays on) ----------
  let bulk = null;
  function renderBulk() {
    if (!$("#bulk")) return;
    const todo = bgTodo().length;
    $("#bulk").hidden = !ME() || (!todo && !bulk);
    $("#bulkForm").hidden = !!bulk; $("#bulkRun").hidden = !bulk;
    $("#bulkInfo").textContent = bulk ? "" : t("{n} games not analysed yet.", { n: todo });
    if (!bulk) {
      const keep = $("#bulkN").value;
      $("#bulkN").innerHTML = [3, 5, 10, 20, 50].filter((n) => n < todo).map((n) => `<option value="${n}">${t("Latest {n}", { n })}</option>`).join("") + `<option value="all">${t("All {n} unanalysed", { n: todo })}</option>`;
      $("#bulkN").value = [...$("#bulkN").options].some((o) => o.value === keep) ? keep : todo <= 5 ? "all" : "5";
    }
  }
  function bulkProgress(done, total, p, opp) {
    $("#bulkBar").style.width = (((done + p) / total) * 100).toFixed(1) + "%";
    $("#bulkText").textContent = t("Game {i} of {n}: vs {opp} …", { i: done + 1, n: total, opp: opp || "?" });
  }
  async function runBulk() {
    if (bulk) return;
    const n = $("#bulkN").value, todo = n === "all" ? bgTodo() : bgTodo().slice(0, +n);
    if (!todo.length) return;
    const my = (bulk = { cancel: false }); renderBulk();
    let eng = null, done = 0, lock = null;
    try { lock = navigator.wakeLock ? await navigator.wakeLock.request("screen") : null; } catch { /* not allowed: analyses only while the app is open anyway */ }
    try {
      const cfg = engineCfg();
      eng = await openWebEngine(cfg);
      for (const g of todo) {
        if (my.cancel) break;
        bulkProgress(done, todo.length, 0, g.opp);
        try { await analyseAndSave(g, eng, cfg.model, (p) => bulkProgress(done, todo.length, p, g.opp), () => my.cancel); done++; }
        catch (e) { if (my.cancel) break; if (/^engine:/.test(e.message)) throw e; FAILED.add(g.id); } // an unreadable game is skipped
      }
      if (!my.cancel) toast(t("Done: {n} games analysed.", { n: done }));
    } catch { toast(t("The analysis failed.")); }
    finally {
      if (eng) eng.close();
      if (lock) lock.release().catch(() => {});
      bulk = null; renderBulk();
      if (current === "games") renderGamesView(); else if (current === "home") renderHome();
    }
  }
  async function renderGamesView() {
    const saved = await savedIds();
    saved.forEach((id) => SAVED.add(id)); renderBulk();
    $("#gamesStatus").textContent = refreshErr || (LIST.length || refreshing ? (refreshing && !LIST.length ? t("Loading games …") : "") : t("No games found for this account."));
    $("#games").innerHTML = LIST.slice(0, shown).map((g, i) => itemHtml(g, i, saved)).join("");
    bindItems($("#games"));
    $("#moreBtn").hidden = !LIST.length || (shown >= LIST.length && AIDX >= ARCH.length && !LIMORE);
    renderSaved();
  }
  async function renderSaved() {
    const inList = new Set(LIST.map((g) => String(g.id)));
    const rows = (await dbAll()).filter((r) => !inList.has(String(r.id)));
    $("#savedWrap").hidden = !rows.length;
    $("#saved").innerHTML = rows.map((r) => {
      const H = r.headers || {};
      return `<li class="saved-row"><button class="item" data-id="${esc(r.id)}"><span class="main"><span class="nm"><b>${esc(H.White || "?")} – ${esc(H.Black || "?")}</b></span>
        <small class="sub">${esc(H.Date ? H.Date.replace(/\./g, "-") : fmtDate(r.ts))} · ${t("Accuracy")} ${f1(r.acc.w)} / ${f1(r.acc.b)}</small></span><span class="go done">${t("View")}</span></button>
        <button class="x" data-del="${esc(r.id)}" aria-label="${t("Delete")}">×</button></li>`;
    }).join("");
    $("#saved").querySelectorAll(".item").forEach((b) => (b.onclick = () => { history.pushState(null, "", "#/game/" + encodeURIComponent(b.dataset.id)); route(); }));
    $("#saved").querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => { await dbDel(b.dataset.del); renderGamesView(); toast(t("Deleted")); }));
  }

  // ---------- Import (PGN or link) ----------
  function validPgn(pgn) {
    try { const c = new Chess(); c.loadPgn(pgn); return c.history().length > 0; } catch { return false; }
  }
  // who: the player whose archive holds the game (another player's game from the dashboard), ts: when it ended (its month)
  async function findById(id, who, ts) {
    who = who || USER;
    if (!who) throw new Error(t("Sign in first."));
    let arch = ARCH;
    if (who !== USER || !arch.length) {
      const a = await getJson(`https://api.chess.com/pub/player/${encodeURIComponent(who.toLowerCase())}/games/archives`);
      if (!a) throw new Error(t("Account “{u}” not found", { u: who }));
      arch = (a.archives || []).slice().reverse();
      if (who === USER) ARCH = arch;
    }
    if (ts) { const d = new Date(ts * 1000), k = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`; arch = [...arch.filter((u) => u.endsWith(k)), ...arch.filter((u) => !u.endsWith(k))]; }
    for (let i = 0; i < Math.min(arch.length, 36); i++) {
      $("#importErr").textContent = t("Searching the archive … {n}", { n: arch[i].split("/").slice(-2).join("/") });
      const data = await getJson(arch[i]);
      const g = ((data && data.games) || []).find((x) => String(x.url).endsWith("/" + id));
      if (g) { $("#importErr").textContent = ""; return toItem(g, who) || { id, kind: String(g.url).includes("/daily/") ? "daily" : "live", pgn: g.pgn, ts: g.end_time * 1000 }; }
    }
    throw new Error(t("Game not found in your last 36 months. Check the username."));
  }
  async function runImport() {
    const err = $("#importErr");
    let text = $("#importText").value.trim();
    err.textContent = "";
    if (!text) { err.textContent = t("Paste a PGN or a game link first."); return; }
    try {
      // a Take Take Take game is a Lichess game: its link becomes the Lichess link
      if (window.KBTTT && KBTTT.GAME.test(text)) { err.textContent = t("Looking the game up on Lichess …"); text = "https://lichess.org/" + (await KBTTT.lichessGame(text)); err.textContent = ""; }
      if (/^\s*\[|\b1\.\s*\S/.test(text) && !/^https?:\/\//i.test(text)) {
        if (!validPgn(text)) throw new Error(t("This PGN could not be read."));
        startGame({ id: "pgn-" + hash(text), pgn: text, ts: Date.now() });
        return;
      }
      // a Lichess link: lichess.org/ID (8 characters, a longer one names the side), its PGN is public
      const li = /lichess\.org\/(?:game\/export\/)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4})?\b/i.exec(text);
      if (li) {
        const known = await dbGet(li[1]);
        if (known) { startGame({ id: li[1] }); return; }
        const r = await fetch(`https://lichess.org/game/export/${li[1]}?clocks=false&evals=false&literate=false`, { headers: { Accept: "application/x-chess-pgn" } });
        if (!r.ok) throw new Error(r.status === 404 ? t("Game not found") : t("Lichess answered with error {n}", { n: r.status }));
        const pgn = await r.text();
        if (!validPgn(pgn)) throw new Error(t("This PGN could not be read."));
        startGame({ id: li[1], kind: "lichess", pgn, ts: Date.now() });
        return;
      }
      const m = /chess\.com\/.*?(?:game\/)?(?:live|daily)\/(\d+)/i.exec(text) || /(\d{7,})/.exec(text);
      if (!m) throw new Error(t("This is neither a PGN nor a chess.com, Lichess or Take Take Take game link."));
      const known = await dbGet(m[1]);
      startGame(known ? { id: m[1] } : await findById(m[1], LAUNCH.u, LAUNCH.t));
    } catch (e) { err.textContent = e.message; }
  }

  // ---------- Analysis ----------
  const CACHE = {};
  let run = null;
  function engineCfg() {
    const c = navigator.hardwareConcurrency || 4;
    const workers = SET.speed === "light" ? 1 : SET.speed === "fast" ? Math.max(1, Math.min(8, c - 1)) : Math.max(1, Math.min(4, Math.ceil(c / 2)));
    return { workers, model: isDesktop() ? localStorage.getItem("kb-model") || "lite" : "lite", quick: true, quickDepth: 8, decisive: 1500 };
  }
  function stopRun() { if (run) { run.cancel = true; run.abort && run.abort(); run = null; } }
  // Analyses one game and saves it everywhere (this device, the desktop layout, the extension)
  async function analyseAndSave(g, engine, model, onProgress, isCancelled) {
    const r = await FGRCore.analyseGame({ pgn: g.pgn, engine, depth: SET.depth, model, cache: CACHE, isCancelled, onProgress });
    const rec = { id: g.id, kind: g.kind || "live", ts: Date.now(), depth: SET.depth, ...r };
    const s = gone(); if (s.delete(String(g.id))) setGone(s); // analysed again after it was deleted
    await dbPut(rec); SAVED.add(rec.id);
    deskPush([rec]).catch(() => {});
    if (EXT && numericId(rec.id)) ask("push", { games: { [rec.id]: toExt(rec) }, reviews: { [rec.id]: packRec(rec) } });
    return rec;
  }
  async function startGame(g) {
    const have = await dbGet(g.id);
    if (have) { history.pushState(null, "", "#/game/" + encodeURIComponent(g.id)); route(); return; }
    stopRun();
    const my = (run = { id: g.id, cancel: false });
    history.pushState(null, "", "#/game/" + encodeURIComponent(g.id));
    show("view");
    $("#review").hidden = true; $("#viewErr").textContent = "";
    $("#vTitle").textContent = g.opp ? t("vs {opp}", { opp: g.opp }) : t("Your game");
    $("#vSub").textContent = t("Depth {n}", { n: SET.depth });
    $("#progress").hidden = false; setProgress(0);
    let engine;
    try {
      const cfg = engineCfg();
      engine = await openWebEngine(cfg);
      if (my.cancel) return; // left while the engine was starting
      const cancelled = new Promise((_, rej) => (my.abort = () => rej(new Error("cancel"))));
      const rec = await Promise.race([analyseAndSave(g, engine, cfg.model, (p) => !my.cancel && setProgress(p), () => my.cancel), cancelled]);
      if (run === my) { run = null; $("#progress").hidden = true; openRecord(rec); }
    } catch (e) {
      if (my.cancel) return;
      run = null; $("#progress").hidden = true;
      $("#viewErr").textContent = (e && e.message) || t("The analysis failed.");
    } finally { if (engine) engine.close(); }
  }
  function setProgress(p) {
    $("#progBar").style.width = (p * 100).toFixed(1) + "%";
    $("#progText").textContent = t("Analysing … {n}%", { n: Math.round(p * 100) });
  }

  // ---------- Review ----------
  let V = null; // { rec, ply, flipped, best }
  // On computers board and side panel fill the window height exactly: measured, because the header and the
  // title above the board change their height (long names, zoom)
  // Phones: the review is one fixed screen. In Safari with its address bar there is less height than in the installed app,
  // so the board gets smaller until the coach bubble and the button bar fit below it.
  function fitPhone() {
    const col = $(".board-col"), board = $("#board"), bot = $("#pbBot"), bar = $(".actbar"), coach = $(".coach");
    if (!col || !board || col.offsetParent === null) return;
    const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    col.style.removeProperty("--pb");
    const top = board.getBoundingClientRect().top + (window.scrollY || 0);
    const bub = $("#bubble"), bh = bub ? parseFloat(getComputedStyle(bub).minHeight) || 92 : 92; // the bubble's fixed room: move line and two lines of text
    const below = bot.offsetHeight + (coach ? parseFloat(getComputedStyle(coach).marginTop) || 0 : 0) + bh + 6 + (bar ? bar.offsetHeight : 72);
    const size = Math.floor(Math.min(window.innerWidth, h - top - below));
    if (size < window.innerWidth) col.style.setProperty("--pb", Math.max(240, size) + "px");
  }
  function fitDesk() {
    if (!document.body.classList.contains("deskmode") && current === "view" && window.innerWidth < 760) return fitPhone();
    if (!document.body.classList.contains("deskmode") || current !== "view") return;
    const grid = $(".review-grid"), col = $(".board-col"), top = $("#pbTop");
    if (!grid || !col || !top || grid.offsetParent === null) return;
    const y = col.getBoundingClientRect().top + window.scrollY, bars = 2 * top.offsetHeight + 4;
    const bw = Math.floor(Math.max(260, Math.min(window.innerHeight - y - bars - 14, window.innerWidth - 600, 900)));
    grid.style.setProperty("--bw", bw + "px");
  }
  const relayout = () => requestAnimationFrame(() => {
    // turning a tablet switches between the phone and the computer review
    const was = document.body.classList.contains("deskmode");
    syncDeskClass();
    if (V && current === "view" && was !== document.body.classList.contains("deskmode")) { show("view"); renderInfo(); }
    fitDesk();
  });
  window.addEventListener("resize", relayout);
  matchMedia("(min-width: 1000px) and (orientation: landscape)").addEventListener("change", relayout);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", () => requestAnimationFrame(fitDesk));
  function openRecord(rec) {
    show("view");
    $("#progress").hidden = true; $("#viewErr").textContent = "";
    const H = rec.headers || {};
    // a game of another player (from the player view or the dashboard) is shown from that player's side
    const other = (PL && PL.name) || LAUNCH.u || "", plBlack = !!other && String(H.Black || "").toLowerCase() === other.toLowerCase() && !isMe(H.White);
    V = { rec, ply: 0, vr: null, flipped: rec.flip != null ? !!rec.flip : isMe(H.Black) || plBlack, best: V ? V.best : true };
    if (!rec.shared) SHARED = null;
    $("#backBtn").setAttribute("href", backTo);
    applyBest();
    paintShared(); prepareShare();
    renderReview();
    go(startPly); startPly = 0;
    requestAnimationFrame(fitDesk);
  }
  function applyBest() {
    ["#cBest", "#sBest"].forEach((s) => { $(s).classList.toggle("on", V.best); $(s).setAttribute("aria-pressed", String(V.best)); });
    const ideas = SET.ideas !== false;
    ["#cIdeas", "#sIdeas"].map((s) => $(s)).filter(Boolean).forEach((b) => { b.classList.toggle("on", ideas); b.setAttribute("aria-pressed", String(ideas)); });
  }
  const FIG = { K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘" };
  const fig = (san) => san.replace(/^[KQRBN]/, (m) => FIG[m] + "\uFE0E");
  function renderBars() {
    const { rec, flipped } = V, H = rec.headers || {};
    const side = (c) => {
      const name = c === "w" ? H.White : H.Black, elo = c === "w" ? H.WhiteElo : H.BlackElo, acc = rec.acc[c];
      return `<span class="sw ${c}"></span><b class="pn">${esc(name || (c === "w" ? t("White") : t("Black")))}</b>${elo ? `<small>(${esc(elo)})</small>` : ""}<span class="pacc" data-c="${c}"><small>${t("Accuracy")}</small> <b>${f1(acc)}</b></span>`;
    };
    $("#pbTop").innerHTML = side(flipped ? "w" : "b");
    $("#pbBot").innerHTML = side(flipped ? "b" : "w");
  }
  function nextKey() {
    const ps = V.rec.moments.filter((m) => BADGE.includes(m.cls)).map((m) => m.p).sort((a, b) => a - b);
    if (!ps.length) return;
    go(ps.find((p) => p > V.ply) || ps[0]);
  }
  const evalText = (i) => evalOf(V.rec.fens[i], V.rec.pos[i]);
  function evalOf(fen, p) {
    if (!p) return "";
    const stm = fen.split(" ")[1];
    if (p.terminal) return p.mate ? (stm === "w" ? "0-1" : "1-0") : "½";
    const l = p.lines[0]; if (!l) return "";
    const s = stm === "w" ? 1 : -1;
    if (l.mate !== undefined) return (s * l.mate > 0 ? "+" : "-") + "M" + Math.abs(l.mate);
    const v = (s * l.cp) / 100;
    return (v > 0 ? "+" : "") + v.toFixed(1);
  }
  const sanOf = (fen, uci) => {
    try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return uci; }
  };
  function renderReview() {
    const { rec } = V, H = rec.headers || {};
    $("#review").hidden = false;
    $("#vTitle").textContent = `${H.White || "?"} – ${H.Black || "?"}`;
    rec._op = rec._op === undefined ? (window.KBOpenings && KBOpenings.find(rec.fens)) || null : rec._op;
    $("#vSub").textContent = [H.Date ? H.Date.replace(/\./g, "-") : fmtDate(rec.ts), H.Result, rec._op && rec._op.name, rec.depth && t("Depth {n}", { n: rec.depth }), rec.shared && t("Shared analysis")].filter(Boolean).join(" · ");
    $("#vSub").title = rec._op ? `${rec._op.eco} · ${rec._op.name}` : "";
    renderBars();
    // graph
    const n = rec.graph.length, X = (i) => (n > 1 ? (i / (n - 1)) * 400 : 0), Y = (v) => 60 - (v / 100) * 60;
    $("#gArea").setAttribute("points", `0,60 ${rec.graph.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")} 400,60`);
    // counts table
    const rows = ORDER.filter((k) => (rec.cnt.w[k] || 0) + (rec.cnt.b[k] || 0));
    // on computers folded away (the moves get the room), on phones open in the options sheet
    $("#chips").innerHTML = `<details class="qual"${document.body.classList.contains("deskmode") ? "" : " open"}><summary>${t("Move quality")}</summary><table><thead><tr><th></th><th>${esc(H.White || t("White"))}</th><th>${esc(H.Black || t("Black"))}</th></tr></thead><tbody>${rows.map((k) => `<tr><td><i style="background:${CLS[k].col}"></i>${CLS[k].name}</td><td>${rec.cnt.w[k] || 0}</td><td>${rec.cnt.b[k] || 0}</td></tr>`).join("")}</tbody></table></details>`;
    // key moments
    const mm = rec.moments.filter((m) => BADGE.includes(m.cls));
    $("#moments").innerHTML = mm.length ? mm.map((m) => {
      const info = CLS[m.cls], bad = BAD.includes(m.cls);
      return `<li><button data-ply="${m.p}"><i class="dot" style="background:${info.col}"></i><span><b>${Math.ceil(m.p / 2)}${m.c === "w" ? "." : "…"} ${esc(m.san)}</b> ${info.name}${bad ? ` <small>${t("−{n}% win chance", { n: m.loss })}</small>` : ""}</span></button></li>`;
    }).join("") : `<li class="muted">${t("No standout moments.")}</li>`;
    // moves
    let mv = "";
    for (let i = 0; i < rec.moves.length; i += 2) {
      const b = (j) => {
        const m = rec.moves[j]; if (!m) return "<span></span>";
        const c = rec.cls[j], dot = BADGE.includes(c) ? `<i class="dot" style="background:${CLS[c].col}"></i>` : "";
        return `<button data-ply="${j + 1}" class="mv">${dot}${esc(m.san)}</button>`;
      };
      mv += `<li><span class="n">${i / 2 + 1}.</span>${b(i)}${b(i + 1)}</li>`;
    }
    $("#moves").innerHTML = mv;
    let st = "";
    rec.moves.forEach((m, i) => {
      const c = rec.cls[i], dot = BADGE.includes(c) ? `<i class="dot" style="background:${CLS[c].col}"></i>` : "";
      st += `${i % 2 === 0 ? `<span class="n">${i / 2 + 1}.</span>` : ""}<button data-ply="${i + 1}" class="mv">${dot}${esc(fig(m.san))}</button>`;
    });
    $("#strip").innerHTML = st;
    document.querySelectorAll("#review [data-ply]").forEach((b) => (b.onclick = () => { go(+b.dataset.ply); document.body.classList.remove("sheet-open"); }));
  }
  // accuracy up to the current move (same formula as the core), so the number moves with the game
  function runAcc(rec) {
    if (rec._run) return rec._run;
    const run = { w: [], b: [] }, per = { w: [], b: [] }, out = [{ w: null, b: null }];
    try {
      rec.moves.forEach((m, i) => {
        const wpB = FGRCore.wpStm(rec.pos, i), wpA = 1 - FGRCore.wpStm(rec.pos, i + 1), d = Math.max(0, (wpB - wpA) * 100);
        const col = m.color || (i % 2 ? "b" : "w");
        per[col].push(Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.1112 * Math.pow(d, 0.8)) - 3.1669)));
        const mean = (arr) => arr.length ? (arr.reduce((x, y) => x + y, 0) / arr.length + arr.length / arr.reduce((s, x) => s + 1 / Math.max(x, 1), 0)) / 2 : null;
        out.push({ w: mean(per.w), b: mean(per.b) });
      });
    } catch { return (rec._run = null); }
    return (rec._run = out);
  }
  let playTimer = null;
  const playIcons = (on) => ["#cPlay", "#sPlay"].map((s) => $(s)).filter(Boolean).forEach((b) => { b.querySelector(".i-play").hidden = on; b.querySelector(".i-pause").hidden = !on; const l = b.querySelector("span"); if (l) l.textContent = t(on ? "Pause" : "Play"); });
  function stopPlay() {
    clearInterval(playTimer); playTimer = null;
    playIcons(false);
  }
  function togglePlay() {
    if (playTimer) { stopPlay(); return; }
    if (!V) return;
    if (V.ply >= V.rec.moves.length) go(0);
    playIcons(true);
    playTimer = setInterval(() => { if (!V || V.ply >= V.rec.moves.length) { stopPlay(); return; } go(V.ply + 1); }, 1000);
  }
  // Maia 3: how likely would a human of this rating have played each move (only if downloaded)
  let maiaSeq = 0;
  const PHONE = matchMedia("(max-width: 759px)");
  PHONE.addEventListener("change", () => { if (V && current === "view" && !V.vr) maiaUpdate(); });
  async function maiaUpdate() {
    const box = $("#maiaBox"), { rec, ply } = V, mySeq = ++maiaSeq;
    if (PHONE.matches && !document.body.classList.contains("deskmode")) { box.hidden = true; return; } // no room on phones (CSS hides it too); computed again when the screen gets wider
    if (localStorage.getItem("kb-maia") === "0" || !(await KBEngines.installed("maia"))) { box.hidden = true; return; }
    if (mySeq !== maiaSeq) return;
    // the box keeps its place while the next result is computed
    box.hidden = false;
    if (ply === 0) { box.classList.remove("busy"); box.innerHTML = `<div class="mh">Maia</div><div class="mrow"><span class="mm">–</span></div>`; return; }
    const fen = rec.fens[ply - 1], white = fen.split(" ")[1] === "w", H = rec.headers || {};
    const rate = (k) => +H[k] || 1500;
    const mv = rec.moves[ply - 1], played = mv.from + mv.to + (mv.promotion || "");
    const best = rec.pos[ply - 1] && rec.pos[ply - 1].lines[0] && rec.pos[ply - 1].lines[0].uci;
    const self = white ? rate("WhiteElo") : rate("BlackElo"), opp = white ? rate("BlackElo") : rate("WhiteElo");
    box.classList.add("busy");
    try {
      const r = await KBMaia.predict(fen, self, opp);
      if (mySeq !== maiaSeq) return;
      const pc = (p) => (p < 0.01 ? "<1" : Math.round(p * 100)) + " %";
      const top = r.moves.slice(0, 3), mine = r.moves.find((m) => m.uci === played);
      const list = mine && !top.includes(mine) ? [...top, mine] : top;
      box.innerHTML = `<div class="mh">Maia · Elo ${self}</div><div class="mrow">${list.map((m) => `<span class="mm${m.uci === played ? " me" : ""}" title="${m.uci === played ? esc(t("The move that was played")) : ""}${m.uci === best ? " ★ " + esc(t("Stockfish's best move")) : ""}"><b>${esc(m.san)}</b> ${pc(m.p)}${m.uci === best ? " ★" : ""}</span>`).join("")}</div>`;
    } catch { if (mySeq === maiaSeq) box.hidden = true; }
    if (mySeq === maiaSeq) box.classList.remove("busy");
  }
  function go(p, anim = true) {
    if (!V) return;
    if (V.vr) { V.vr = null; V.ply = Math.max(0, Math.min(V.rec.moves.length, p)); renderBoard(0); renderInfo(); return; } // jumping leaves your own line
    const from = V.ply;
    V.ply = Math.max(0, Math.min(V.rec.moves.length, p));
    const step = V.ply - from;
    renderBoard(Math.abs(step) === 1 ? step : 0, anim); renderInfo();
    if (Math.abs(step) === 1) { const m = V.rec.moves[step > 0 ? V.ply - 1 : from - 1]; KBBoard.sound(KBBoard.sndFor(m, /[+#]/.test(m.san))); }
  }
  // ---------- Board (board.js, shared with Training) ----------
  let BOARD = null, boardOf = null;
  // saved moves only hold from/to; the board also needs captures, castling and promotion
  function fullMove(rec, i) {
    const m = rec.moves[i];
    try { return new Chess(rec.fens[i]).move({ from: m.from, to: m.to, promotion: m.promotion || undefined }); } catch { return null; }
  }
  // step: 1 / -1 = one move forward / back (animated), 0 = jump
  const uciOf = (m) => m.from + m.to + (m.promotion || "");
  // What is on the board right now: a position of the game or of your own side line
  function view() {
    const { rec, ply, vr } = V;
    if (vr) {
      const i = vr.i;
      return { fen: vr.fens[i], before: vr.fens[i - 1], mv: vr.moves[i - 1], cls: vr.cls[i - 1], pos: vr.pos[i], posBefore: vr.pos[i - 1], next: null, ply: vr.base + i, fens: rec.fens.slice(0, vr.base + 1).concat(vr.fens.slice(1, i + 1)) };
    }
    return { fen: rec.fens[ply], before: ply ? rec.fens[ply - 1] : null, mv: ply ? rec.moves[ply - 1] : null, cls: ply ? rec.cls[ply - 1] : null, pos: rec.pos[ply], posBefore: ply ? rec.pos[ply - 1] : null, next: rec.moves[ply], ply, fens: rec.fens };
  }
  function makeBoard() {
    BOARD = KBBoard.create($("#board"), {
      enabled: () => !!V && current === "view" && !run,
      canSelect: (q) => { const g = new Chess(view().fen), p = g.get(q); return !!p && p.color === g.turn(); },
      legal: (q) => new Chess(view().fen).moves({ square: q, verbose: true }).map((x) => x.to),
      onMove: userMove,
    });
  }
  // step: 1 / -1 = one move forward / back (animated), 0 = jump
  function renderBoard(step, anim = true, flipAnim = false) {
    const { rec, ply, flipped } = V;
    if (!BOARD) makeBoard();
    if (BOARD.flipped !== flipped) BOARD.setFlipped(flipped, flipAnim);
    if (!flipAnim) {
      const full = step && boardOf === rec ? fullMove(rec, step > 0 ? ply - 1 : ply) : null;
      if (full && step > 0) BOARD.applyMove(full, anim); else if (full) BOARD.undoMove(full); else BOARD.setPosition(view().fen);
    }
    boardOf = rec;
    renderDecor();
    fitDesk(); // cheap, and right after the review appears the first measurement can come too early
  }
  // last move, symbol, green arrow and yellow idea arrows of the position on the board
  function renderDecor() {
    const s = view(), mv = s.mv;
    BOARD.setLast(mv && mv.from, mv && mv.to);
    if (mv && s.cls && CLS[s.cls]) BOARD.setBadge(mv.to, CLS[s.cls].sym, CLS[s.cls].col); else BOARD.setBadge(null);
    if (BOARD.showMate) BOARD.showMate(s.pos && s.pos.terminal && s.pos.mate ? s.fen : ""); // checkmate: the mated king tips over
    // like on chess.com: the arrow shows the better move *before* it is your turn, "next" then plays what happened in the game.
    // In your own line it simply shows the best move.
    const best = V.best && s.pos && s.pos.lines && s.pos.lines[0];
    BOARD.setHint(best && (V.vr ? true : s.next && best.uci !== uciOf(s.next)) ? best.uci : null);
    // yellow arrows: what the move that was just played does (check it blocks, piece it defends or attacks)
    V.idea = mv && SET.ideas !== false ? FGRCore.ideas(s.before, uciOf(mv)) : null;
    BOARD.setIdeas(V.idea ? V.idea.arrows : []);
  }

  // ---------- Your own moves on the review board: a side line, checked by the engine (like on chess.com) ----------
  // V.vr = { base: game ply it starts from, moves: chess.js moves, fens / pos: position i (0 = base), cls: per move, i: shown position }
  let varEng = null, startPly = 0;
  const varEngine = () => (varEng = varEng || openWebEngine({ ...engineCfg(), workers: 1 }).catch((e) => { varEng = null; throw e; }));
  function closeVarEngine() { if (varEng) { varEng.then((e) => e.close()).catch(() => {}); varEng = null; } }
  function userMove(from, to, dropped) {
    if (!V) return;
    const fen = view().fen;
    let mv; try { mv = new Chess(fen).move({ from, to, promotion: "q" }); } catch { return; }
    if (!mv) return;
    stopPlay();
    if (!V.vr) {
      const nx = V.rec.moves[V.ply];
      if (nx && uciOf(nx) === uciOf(mv)) { go(V.ply + 1, !dropped); return; } // the move of the game: just go on
      V.vr = { base: V.ply, moves: [], fens: [fen], pos: [V.rec.pos[V.ply]], cls: [], i: 0 };
    }
    const vr = V.vr;
    if (vr.moves[vr.i] && uciOf(vr.moves[vr.i]) === uciOf(mv)) { goVar(vr.i + 1, !dropped); return; }
    vr.moves.length = vr.i; vr.fens.length = vr.i + 1; vr.pos.length = vr.i + 1; vr.cls.length = vr.i;
    vr.moves.push(mv); vr.fens.push(mv.after); vr.pos.push(null);
    goVar(vr.i + 1, !dropped);
    evalVar(vr);
  }
  function goVar(i, anim = true) {
    const vr = V && V.vr; if (!vr) return;
    i = Math.max(0, Math.min(vr.moves.length, i));
    const d = i - vr.i; vr.i = i;
    if (d === 1) BOARD.applyMove(vr.moves[i - 1], anim);
    else if (d === -1) BOARD.undoMove(vr.moves[i]);
    else if (d) BOARD.setPosition(vr.fens[i]);
    if (Math.abs(d) === 1) { const m = vr.moves[d > 0 ? i - 1 : i]; KBBoard.sound(KBBoard.sndFor(m, /[+#]/.test(m.san))); }
    if (i === 0) V.vr = null; // back at the game position
    renderDecor(); renderInfo();
  }
  const stepPrev = () => (V.vr ? goVar(V.vr.i - 1) : go(V.ply - 1));
  const stepNext = () => (V.vr ? goVar(V.vr.i + 1) : go(V.ply + 1));
  function leaveVar() { if (!V || !V.vr) return; V.vr = null; renderBoard(0); renderInfo(); }
  // Engine lines for every position of the line that has none yet, one after the other
  async function evalVar(vr) {
    if (vr.busy) return;
    vr.busy = true;
    try {
      for (let k = 0; k < vr.fens.length; k++) {
        if (vr.pos[k]) continue;
        const fen = vr.fens[k], g = new Chess(fen);
        let p;
        if (g.isGameOver()) p = { terminal: true, mate: g.isCheckmate(), lines: [] };
        else {
          const cfg = engineCfg(), d = FGRCore.needDepth(fen, SET.depth);
          let lines = FGRCore.cacheGet(CACHE, fen, d, cfg.model);
          if (!lines) { lines = await (await varEngine()).analyse(fen, d); FGRCore.cachePut(CACHE, fen, d, cfg.model, lines); }
          p = { terminal: false, mate: false, lines };
        }
        if (vr.fens[k] !== fen) { k--; continue; } // the line was changed meanwhile: look at this place again
        vr.pos[k] = p;
        classifyVar(vr);
        if (V && V.vr === vr) { renderDecor(); renderInfo(); }
      }
    } catch { if (V && V.vr === vr) toast(t("The analysis failed.")); }
    finally { vr.busy = false; }
  }
  // Same labels as the review; "Book" only where the position is in the opening list
  function classifyVar(vr) {
    vr.moves.forEach((m, j) => {
      if (vr.cls[j] || !vr.pos[j] || !vr.pos[j + 1] || !(vr.pos[j].lines || []).length) return;
      let c = FGRCore.classify([m], [vr.pos[j], vr.pos[j + 1]]).cls[0];
      const known = window.KBOpenings && KBOpenings.at(vr.fens[j + 1]);
      if (c === "book" && !known) c = uciOf(m) === vr.pos[j].lines[0].uci ? "best" : "excellent";
      else if (known && ["best", "excellent"].includes(c)) c = "book";
      vr.cls[j] = c;
    });
  }
  function wOf(fen, p) { // white's winning chance 0..1, null while unknown
    if (!p || (!p.terminal && !(p.lines || []).length)) return null;
    const x = FGRCore.wpStm([p], 0);
    return fen.split(" ")[1] === "w" ? x : 1 - x;
  }
  function renderInfo() {
    const { rec, ply } = V, s = view(), mv = s.mv, c = s.cls;
    // eval bar (in your own line it keeps its last value until the engine is done)
    const w = V.vr ? (V.vr.w = wOf(s.fen, s.pos) ?? V.vr.w ?? rec.graph[ply] / 100) : rec.graph[ply] / 100, txt = evalOf(s.fen, s.pos);
    const bar = $(".evalbar");
    bar.classList.toggle("flipped", V.flipped);
    $("#evalFill").style.height = (w * 100).toFixed(1) + "%";
    const atBottom = (w >= 0.5) !== V.flipped;
    const et = $("#evalTxt");
    et.textContent = txt.replace("+", "");
    et.className = (atBottom ? "bottom " : "top ") + (w >= 0.5 ? "on-light" : "on-dark");
    // coach
    let html;
    if (!mv) html = `<span class="muted">${t("Starting position. Use the arrows or tap a move.")}</span>`;
    else if (V.vr) {
      const vr = V.vr, info = c ? CLS[c] : null, pb = s.posBefore, best = pb && pb.lines && pb.lines[0];
      const n = V.idea && V.idea.note, idea = n ? t(n.key, n.vars ? { piece: t("the " + n.vars.piece), sq: n.vars.sq } : undefined) : "";
      const better = c && best && best.uci !== uciOf(mv) && !["book", "best", "brilliant", "great"].includes(c) ? t("Better was {move}", { move: `<b>${esc(sanOf(s.before, best.uci))}</b>`}) : "";
      const sub = idea || better ? `<div class="sub">${[idea && `<span class="idea">${esc(idea)}</span>`, better].filter(Boolean).join(" · ")}</div>` : "";
      const line = vr.moves.map((m, k) => { const p = vr.base + k, num = m.color === "w" ? `${Math.floor(p / 2) + 1}. ` : k === 0 ? `${Math.floor(p / 2) + 1}… ` : ""; return `<button type="button" data-vi="${k + 1}"${k + 1 === vr.i ? ' class="on"' : ""}>${num}${esc(m.san)}</button>`; }).join("");
      html = `<div><b>${esc(mv.san)}</b>${info ? ` <span class="tag" style="background:${info.col}">${info.name}</span>` : s.pos ? "" : ` <span class="calc">${t("Calculating …")}</span>`}${txt ? ` <span class="pill">${esc(txt.replace("+", ""))}</span>` : ""}</div>${sub}<div class="varline"><span class="vl">${t("Your line")}:</span>${line}<button type="button" class="varback">${t("Back to game")}</button></div>`;
    } else {
      const info = c ? CLS[c] : null;
      let sub = "";
      const best = rec.pos[ply - 1].lines[0], played = mv.from + mv.to + (mv.promotion || "");
      const n = V.idea && V.idea.note, idea = n ? t(n.key, n.vars ? { piece: t("the " + n.vars.piece), sq: n.vars.sq } : undefined) : "";
      const better = best && best.uci !== played ? t("Better was {move}", { move: `<b>${esc(sanOf(rec.fens[ply - 1], best.uci))}</b>` }) : "";
      // theory moves show the name of the opening reached so far instead
      const op = c === "book" && !document.body.classList.contains("deskmode") && window.KBOpenings ? KBOpenings.find(rec.fens, ply) : null; // computers show it above the moves
      if (op) sub = `<div class="sub op">${esc(op.name)}</div>`;
      else if (idea || better) sub = `<div class="sub">${[idea && `<span class="idea">${esc(idea)}</span>`, better].filter(Boolean).join(" · ")}</div>`;
      // the result stands at the right of the move line, so the bubble keeps its height at the last move
      const res = ply === rec.moves.length && (rec.headers || {}).Result ? `<span class="res">${esc(rec.headers.Result)}</span>` : "";
      html = `<div>${res}<b>${esc(mv.san)}</b>${info ? ` <span class="tag" style="background:${info.col}">${info.name}</span>` : ""}${txt ? ` <span class="pill">${esc(txt.replace("+", ""))}</span>` : ""}</div>${sub}`;
    }
    $("#bubble").innerHTML = html;
    $("#bubble").querySelectorAll("[data-vi]").forEach((b) => (b.onclick = () => goVar(+b.dataset.vi)));
    const vb = $("#bubble .varback"); if (vb) vb.onclick = leaveVar;
    // like chess.com: the opening reached so far stands above the moves and follows every move
    const op = s.ply && window.KBOpenings ? KBOpenings.find(s.fens, s.ply) : null;
    $("#opLine").textContent = op ? op.name : s.ply ? t("Moves") : t("Starting position");
    $("#opLine").title = op ? `${op.eco} · ${op.name}` : "";
    if (!V.vr) maiaUpdate();
    // graph cursor, active move
    const n = rec.graph.length, x = n > 1 ? (ply / (n - 1)) * 400 : 0;
    $("#gCur").setAttribute("x1", x); $("#gCur").setAttribute("x2", x);
    document.querySelectorAll("#moves .mv, #strip .mv").forEach((b) => b.classList.toggle("on", +b.dataset.ply === ply));
    const hb = $(".hbar"); hb.classList.toggle("flipped", V.flipped);
    $("#hFill").style.width = (w * 100).toFixed(1) + "%";
    $("#hTxt").textContent = txt.replace("+", "");
    // text sits on the larger side; dark on the light fill, light on the dark rest
    const fillLeft = !V.flipped, onFill = w >= 0.5, txtLeft = onFill === fillLeft;
    $("#hTxt").className = (txtLeft ? "left " : "right ") + (onFill ? "on-light" : "on-dark");
    const so = $("#strip .mv.on"), sb = $("#strip");
    // measured on screen: offsetLeft/offsetTop count from the nearest positioned parent, not from the list itself
    const centre = (box, el, x) => { const b = box.getBoundingClientRect(), r = el.getBoundingClientRect(); if (x) box.scrollLeft += r.left - b.left - box.clientWidth / 2 + r.width / 2; else box.scrollTop += r.top - b.top - box.clientHeight / 2 + r.height / 2; };
    if (so) centre(sb, so, true);
    const ra = runAcc(rec);
    document.querySelectorAll(".pacc[data-c]").forEach((e) => { const v = ra ? ra[ply][e.dataset.c] : rec.acc[e.dataset.c]; e.querySelector("b").textContent = v == null ? "–" : f1(v); });
    const atStart = !V.vr && ply === 0, atEnd = V.vr ? V.vr.i === V.vr.moves.length : ply === rec.moves.length;
    $("#aPrev").disabled = atStart; $("#aNext").disabled = atEnd;
    const on = $("#moves .mv.on"), box = $("#moves");
    if (on) centre(box, on, false);
    $("#cFirst").disabled = $("#cPrev").disabled = atStart;
    $("#cNext").disabled = atEnd; $("#cLast").disabled = !V.vr && ply === rec.moves.length;
  }

  // ---------- Settings ----------
  async function renderSettings() {
    const langs = KB_I18N.languages();
    $("#sLang").innerHTML = langs.map((l) => `<option value="${l.code}" ${KB_I18N.current() === l.code ? "selected" : ""}>${esc(l.name)}</option>`).join("");
    $("#sDepth").value = SET.depth; $("#sDepthV").textContent = SET.depth;
    $("#sSpeed").value = SET.speed;
    renderExtNote();
    $("#deskRow").hidden = !isDesktop();
    $("#acctName").textContent = [USER && "chess.com: " + USER, LIU && "Lichess: " + LIU].filter(Boolean).join(" · ");
    $("#sChess").value = USER; $("#sLichess").value = LIU; $("#acctErr").textContent = "";
    $("#sAuto").checked = !!SET.auto;
    KBBoard.settings($("#boardPrefs"), toast);
    const n = (await dbAll()).length;
    KBEngines.box("maia", $("#sMaia"), { t, toast: (m) => toast(m) });
    $("#sMaiaOn").checked = localStorage.getItem("kb-maia") !== "0";
    $("#dataInfo").textContent = t(n === 1 ? "{n} saved analysis on this device." : "{n} saved analyses on this device.", { n });
  }

  // Settings tabs: every card names its tab in data-st
  function setTab(name) {
    document.querySelectorAll("#v-settings [data-st]").forEach((c) => (c.hidden = c.dataset.st !== name));
    document.querySelectorAll("#setTabs button").forEach((b) => { const on = b.dataset.settab === name; b.classList.toggle("on", on); b.setAttribute("aria-selected", String(on)); });
  }

  // ---------- Rechess extension bridge (desktop browsers with the extension installed) ----------
  let EXT = document.documentElement.dataset.kibitzExt || null;
  const pendingAsk = new Map(); let askSeq = 0;
  window.addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== window || !m || m.kb !== "ext") return;
    const r = pendingAsk.get(m.id);
    if (r) { pendingAsk.delete(m.id); r(m); }
  });
  const ask = (op, extra) => new Promise((res) => {
    const id = ++askSeq; pendingAsk.set(id, res);
    window.postMessage({ kb: "app", id, op, ...extra }, location.origin);
    setTimeout(() => { if (pendingAsk.delete(id)) res(null); }, 5000);
  });
  const numericId = (id) => /^(\d{5,}|[A-Za-z0-9]{8})$/.test(id); // a game of chess.com (number) or Lichess (8 characters), not an imported PGN
  const packRec = (r) => ({ headers: r.headers, cls: r.cls, fens: r.fens, moves: r.moves, pos: r.pos });
  const toExt = (r) => {
    const H = r.headers || {};
    return { id: r.id, kind: r.kind || "live", white: H.White, black: H.Black, result: H.Result, date: H.Date, tc: H.TimeControl, eco: H.ECO,
      plies: r.plies, acc: r.acc, cnt: r.cnt, depth: r.depth, preset: "web", model: "lite", ts: r.ts, graph: r.graph, moments: r.moments, phase: r.phase };
  };
  const fromExt = (g, rv) => ({ ...g, headers: rv.headers || { White: g.white, Black: g.black, Result: g.result, Date: g.date }, cls: rv.cls, fens: rv.fens, moves: rv.moves, pos: rv.pos });
  // ---------- Shared storage with the desktop dashboard (dash.html uses the same IndexedDB "kibitz-desk") ----------
  const DESK = new Promise((res) => {
    try {
      const r = indexedDB.open("kibitz-desk", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  });
  const dreq = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function deskPush(recs) {
    const db = await DESK; recs = recs.filter((r) => numericId(r.id));
    if (!db || !recs.length) return;
    const games = (await dreq(db.transaction("kv").objectStore("kv").get("games"))) || {};
    const tx = db.transaction("kv", "readwrite"), s = tx.objectStore("kv");
    recs.forEach((r) => { games[r.id] = toExt(r); s.put(packRec(r), "rv:" + r.id); });
    s.put(games, "games");
    await new Promise((res) => (tx.oncomplete = res));
  }
  async function deskDel(ids) {
    const db = await DESK; if (!db || !ids.length) return;
    const games = (await dreq(db.transaction("kv").objectStore("kv").get("games"))) || {};
    const tx = db.transaction("kv", "readwrite"), s = tx.objectStore("kv");
    ids.forEach((id) => { delete games[id]; s.delete("rv:" + id); });
    s.put(games, "games");
    await new Promise((res) => (tx.oncomplete = tx.onerror = res));
  }
  async function deskPull() {
    const db = await DESK; if (!db) return false;
    const s = db.transaction("kv").objectStore("kv");
    const games = (await dreq(s.get("games"))) || {}, local = await dbAll(), have = new Set([...local.map((r) => r.id), ...gone()]);
    let pulled = false;
    for (const id of Object.keys(games)) {
      if (have.has(id)) continue;
      const rv = await dreq(db.transaction("kv").objectStore("kv").get("rv:" + id));
      if (rv && rv.fens) { await dbPut(fromExt(games[id], rv)); pulled = true; }
    }
    const missing = local.filter((r) => numericId(r.id) && !games[r.id]);
    if (missing.length) await deskPush(missing);
    return pulled;
  }
  function renderExtNote() {
    const e = $("#extNote"); if (!e) return;
    e.textContent = EXT ? t("Connected to the Rechess extension (version {v}). Analyses and your username are shared both ways.", { v: EXT })
      : t("On a computer with the Rechess extension installed, analyses and your username are shared with this app automatically.");
  }
  async function syncExt() {
    EXT = document.documentElement.dataset.kibitzExt || null;
    if (!EXT) return;
    const local = await dbAll(), have = new Set([...local.map((r) => r.id), ...gone()]);
    const p = await ask("pull", { have: [...have] });
    if (!p || !p.ok) return;
    if (!USER && p.username) { USER = p.username; LS.set("kb-user", USER); }
    let pulled = 0;
    for (const [id, rv] of Object.entries(p.reviews || {})) {
      if (have.has(id) || !p.games[id] || !rv.fens) continue;
      await dbPut(fromExt(p.games[id], rv)); pulled++;
    }
    const games = {}, reviews = {};
    local.forEach((r) => { if (numericId(r.id) && !p.games[r.id]) { games[r.id] = toExt(r); reviews[r.id] = packRec(r); } });
    if (Object.keys(games).length) await ask("push", { games, reviews });
    if (pulled) { if (current === "home") renderHome(); if (current === "games") renderGamesView(); }
    renderExtNote();
  }

  // checks a name on chess.com or Lichess and keeps it (empty: that account is removed)
  async function setAccount(src, v) {
    if (v && window.KBTTT && KBTTT.USER.test(v)) { src = "li"; v = await KBTTT.lichessUser(v); } // Take Take Take plays on Lichess
    if (src === "li") {
      let name = "";
      if (v) { const p = await liGet(`https://lichess.org/api/user/${encodeURIComponent(v)}`); if (!p || p.disabled) throw new Error(t("Lichess account “{u}” not found", { u: v })); name = p.username || v; }
      LIU = name; LIP = null; LS.set("kb-lichess", LIU); localStorage.removeItem("kb-liprofile");
    } else {
      let name = "";
      if (v) { const p = await getJson(`https://api.chess.com/pub/player/${encodeURIComponent(v.toLowerCase())}`); if (!p) throw new Error(t("Account “{u}” not found", { u: v })); name = p.username || v; }
      USER = name; PROFILE = null; LS.set("kb-user", USER); localStorage.removeItem("kb-profile");
    }
    LIST = []; ARCH = []; localStorage.removeItem("kb-games"); renderChip();
  }

  // ---------- Wiring ----------
  function bind() {
    $("#userForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const v = $("#user").value.trim(), err = $("#userErr"), btn = $("#userForm button.primary"), li = $("#srcSeg .on").dataset.src === "li";
      if (!v) return;
      err.textContent = ""; btn.disabled = true;
      try {
        await setAccount(li ? "li" : "cc", v);
        history.replaceState(null, "", "#/"); route(); refresh();
      } catch (ex) { err.textContent = ex instanceof TypeError ? t("Could not load games. Check your connection.") : ex.message; }
      btn.disabled = false;
    });
    $("#srcSeg").querySelectorAll("button").forEach((b) => (b.onclick = () => {
      $("#srcSeg").querySelectorAll("button").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", String(x === b)); });
      $("#userLbl").textContent = b.dataset.src === "li" ? t("Lichess username") : t("chess.com username");
      $("#user").placeholder = b.dataset.src === "li" ? t("e.g. {name}", { name: "DrNykterstein" }) : t("e.g. hikaru");
      $("#userErr").textContent = "";
    }));
    // the settings: change, add or remove one of the two accounts (one is needed)
    const acctField = (sel, src) => ($(sel).onchange = async (e) => {
      const v = e.target.value.trim(), err = $("#acctErr");
      err.textContent = "";
      if (!v && !(src === "li" ? USER : LIU)) { e.target.value = src === "li" ? LIU : USER; err.textContent = t("One account is needed."); return; }
      try { await setAccount(src, v); toast(t("Account saved")); renderSettings(); refresh(); }
      catch (ex) { err.textContent = ex instanceof TypeError ? t("Could not load games. Check your connection.") : ex.message; e.target.value = src === "li" ? LIU : USER; }
    });
    acctField("#sChess", "cc"); acctField("#sLichess", "li");
    $("#refreshBtn").onclick = () => refresh(true);
    $("#pSearch").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (window.KBTTT && KBTTT.USER.test($("#pName").value)) { // a Take Take Take profile: the player's Lichess account
        try { toast(t("Looking the player up on Lichess …")); const n = await KBTTT.lichessUser($("#pName").value); $("#pName").value = ""; $("#pName").blur(); location.hash = `#/player/li/${encodeURIComponent(n)}`; }
        catch (ex) { toast(ex instanceof TypeError ? t("Could not load games. Check your connection.") : ex.message); }
        return;
      }
      const n = $("#pName").value.trim().replace(/^@/, "").replace(/^.*\/(?:member|@)\/([^/?#]+).*$/i, "$1"); // a profile link works too
      if (!/^[A-Za-z0-9_-]{2,30}$/.test(n)) { toast(t("Enter a username.")); return; }
      $("#pName").value = ""; $("#pName").blur();
      location.hash = `#/player/${$("#pSrc").value}/${encodeURIComponent(n)}`;
    });
    $("#pMore").onclick = () => {
      if (!PL || PL.loading) return;
      PL.shown += 30;
      if (PL.items.length < PL.shown && PL.more) plLoad(false); else paintPlayer();
    };
    $("#shareBtn").onclick = shareNow;
    $("#pgnBtn").onclick = copyPgn;
    $("#tourBtn").onclick = () => { history.pushState(null, "", "#/"); route(); setTimeout(startTour, 400); };
    $("#saveShared").onclick = saveShared;
    $("#refreshTxt").onclick = () => refresh(true);
    $("#signOut").onclick = () => {
      if (!confirm(t("Switch account? Saved analyses stay on this device."))) return;
      USER = ""; LIU = ""; PROFILE = null; LIP = null; LIST = []; ARCH = [];
      ["kb-user", "kb-lichess", "kb-profile", "kb-liprofile", "kb-games"].forEach((k) => localStorage.removeItem(k));
      renderChip(); history.replaceState(null, "", "#/"); route();
    };
    $("#sAuto").onchange = (e) => { SET.auto = e.target.checked; saveSet(); toast(t("Saved")); };
    $("#moreBtn").onclick = async () => {
      $("#moreBtn").disabled = true;
      try { if (shown >= LIST.length) await loadGames(false); shown += 30; } catch { toast(t("Could not load games. Check your connection.")); }
      renderGamesView(); $("#moreBtn").disabled = false;
    };
    $("#importGo").onclick = runImport;
    $("#bulkGo").onclick = runBulk;
    $("#bulkStop").onclick = () => { if (bulk) { bulk.cancel = true; $("#bulkText").textContent = t("Stopping …"); } };
    $("#importFile").onchange = async (e) => { const f = e.target.files[0]; if (f) { $("#importText").value = await f.text(); runImport(); } e.target.value = ""; };
    $("#cancelBtn").onclick = () => { stopRun(); history.pushState(null, "", "#/"); route(); };
    $("#cFirst").onclick = () => go(0);
    $("#cPrev").onclick = stepPrev;
    $("#cNext").onclick = stepNext;
    $("#cLast").onclick = () => go(V.rec.moves.length);
    const flip = () => { V.flipped = !V.flipped; renderBars(); renderBoard(0, true, true); renderInfo(); };
    $("#cFlip").onclick = flip; $("#sFlip").onclick = flip;
    $("#aPrev").onclick = stepPrev; $("#aNext").onclick = stepNext; $("#aKey").onclick = nextKey;
    $("#aOpt").onclick = () => document.body.classList.toggle("sheet-open");
    $("#sClose").onclick = () => document.body.classList.remove("sheet-open");
    const best = () => { V.best = !V.best; applyBest(); renderBoard(); };
    const ideas = () => { SET.ideas = SET.ideas === false; saveSet(); applyBest(); renderBoard(); renderInfo(); };
    ["#cIdeas", "#sIdeas"].forEach((id) => { const b = $(id); if (b) b.onclick = ideas; }); // an older cached page may not have them yet
    $("#cBest").onclick = best; $("#sBest").onclick = best;
    $("#graph").addEventListener("click", (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      go(Math.round(((e.clientX - r.left) / r.width) * V.rec.moves.length));
    });
    $("#cPlay").onclick = () => togglePlay();
    if ($("#cKey")) $("#cKey").onclick = () => { stopPlay(); nextKey(); };
    // options sheet on phones: play, start, end (the sheet closes so the board can be seen)
    const sheetDo = (f) => () => { document.body.classList.remove("sheet-open"); f(); };
    const sb = (id, f) => { const b = $(id); if (b) b.onclick = sheetDo(f); };
    sb("#sFirst", () => { stopPlay(); go(0); }); sb("#sLast", () => { stopPlay(); go(V.rec.moves.length); }); sb("#sPlay", togglePlay);
    // iOS: no scrolling of the page during the review (the strip of moves and the sheet still scroll), no zoom on a double tap
    document.addEventListener("touchmove", (e) => {
      if (!document.documentElement.classList.contains("kb-lock") || e.touches.length > 1) return;
      if (!e.target.closest(".strip, .detail")) e.preventDefault();
    }, { passive: false });
    // Safari zooms on two quick taps (picking a piece and its target square counts), and the board blocks the pinch back out:
    // a second tap that comes quickly is kept from zooming everywhere; buttons and links still get their click
    let lastTap = 0, tx = 0, ty = 0;
    document.addEventListener("touchstart", (e) => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
    document.addEventListener("touchend", (e) => {
      if (e.touches.length || e.changedTouches.length > 1 || e.target.closest("input, select, textarea, [contenteditable]")) { lastTap = 0; return; }
      const now = Date.now();
      if (now - lastTap < 500) {
        e.preventDefault();
        const p = e.changedTouches[0]; // the click the browser now leaves out is sent by hand, so quick taps on Forward each step a move
        if (Math.hypot(p.clientX - tx, p.clientY - ty) < 12) e.target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window, clientX: p.clientX, clientY: p.clientY }));
      }
      lastTap = now;
    }, { passive: false });
    // if the page got zoomed in anyway, it snaps back once the fingers are off (there is no other way out on the board)
    if (window.visualViewport) {
      const meta = document.querySelector('meta[name="viewport"]'), base = meta && meta.content;
      let fixing = false;
      const unzoom = () => {
        if (!meta || fixing || window.visualViewport.scale <= 1.01) return;
        fixing = true; meta.content = base + ", maximum-scale=1";
        setTimeout(() => { meta.content = base; fixing = false; }, 400);
      };
      document.addEventListener("touchend", (e) => { if (!e.touches.length) setTimeout(unzoom, 300); }, { passive: true });
    }
    document.addEventListener("keydown", (e) => {
      if (current !== "view" || !V || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === " " && !/BUTTON|A/.test(e.target.tagName)) { e.preventDefault(); togglePlay(); return; }
      if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey) { flip(); return; }
      if (e.key.startsWith("Arrow") || e.key === "Home" || e.key === "End") stopPlay();
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); (e.key === "ArrowLeft" ? stepPrev : stepNext)(); return; }
      if (e.key === "Escape" && V.vr) { leaveVar(); return; }
      const k = { Home: 0, End: V.rec.moves.length }[e.key];
      if (k !== undefined) { e.preventDefault(); go(k); }
    });
    let sx = null;
    const board = $("#board");
    // swiping changes the move, but not while a piece is being dragged or was just picked up
    board.addEventListener("touchstart", (e) => (sx = BOARD && (BOARD.drag || BOARD.sel) ? null : e.touches[0].clientX), { passive: true });
    board.addEventListener("touchend", (e) => {
      if (sx == null || !V) return;
      const dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) > 40) (dx < 0 ? stepNext : stepPrev)();
    });
    document.querySelectorAll("#setTabs button").forEach((b) => (b.onclick = () => setTab(b.dataset.settab)));
    setTab("general");
    $("#sLang").onchange = (e) => { KB_I18N.setLang(e.target.value); localStorage.setItem("kb-lang", KB_I18N.current()); rerender(); };
    $("#sDepth").oninput = (e) => { SET.depth = +e.target.value; $("#sDepthV").textContent = SET.depth; };
    $("#sDepth").onchange = () => { saveSet(); toast(t("Saved")); };
    $("#sMaiaOn").onchange = (e) => { localStorage.setItem("kb-maia", e.target.checked ? "1" : "0"); toast(t("Saved")); };
    $("#sSpeed").onchange = (e) => { SET.speed = e.target.value; saveSet(); toast(t("Saved")); };
    $("#clearBtn").onclick = async () => { if (confirm(t("Delete all saved analyses on this device?"))) { await dbClear(); renderSettings(); toast(t("Deleted")); } };
    window.addEventListener("hashchange", route);
    window.addEventListener("popstate", route);

    // Install prompt (Android / desktop Chrome and Edge) or a hint for iOS
    const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    let deferred = null;
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; if (!standalone) $("#installBox").hidden = false; });
    $("#installBtn").onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $("#installBox").hidden = true; };
    window.addEventListener("appinstalled", () => ($("#installBox").hidden = true));
    if (!standalone && /iPad|iPhone|iPod/.test(navigator.userAgent)) {
      $("#installBox").hidden = false; $("#installBtn").hidden = true;
      $("#installBox p").textContent = t("Tap the Share button, then “Add to Home Screen” to open Rechess like an app.");
      $("#installBox p").removeAttribute("data-i18n");
    }
  }
  function rerender() {
    KB_I18N.applyDom();
    if (current === "settings") renderSettings();
    else if (current === "view" && V && !run) renderReview(), go(V.ply);
    else if (current === "home") renderHome();
    else if (current === "games") renderGamesView();
    else if (current === "training") renderTraining();
  }

  // Share target / pasted link when opened from another app
  const LAUNCH = {};
  function handleLaunch() {
    const q = new URLSearchParams(location.search);
    LAUNCH.u = q.get("u") || ""; LAUNCH.t = +q.get("t") || 0; // a game of another player, opened from the dashboard
    const text = ["text", "url", "title"].map((k) => q.get(k)).filter(Boolean).join("\n").trim();
    if (!text) return;
    startPly = Math.max(0, parseInt(q.get("ply"), 10) || 0); // opened at a move (key moments in the dashboard)
    history.replaceState(null, "", location.pathname + location.hash);
    if (ME() && !wantDash()) { history.replaceState(null, "", "#/games"); route(); }
    $("#importText").value = text; $("#importer").open = true;
    if (/\[|1\./.test(text) || USER || LAUNCH.u || /lichess\.org\//i.test(text)) runImport();
  }

  KB_I18N.ready.then(() => {
    // i18n.js runs before the locale files are loaded, so the saved language has to be applied here
    KB_I18N.setLang(localStorage.getItem("kb-lang") || (KB_I18N.browserLang ? KB_I18N.browserLang() : "en")); // the browser language until the user picks one
    KB_I18N.applyDom();
    bind();
    renderChip();
    deskPull().catch(() => {}).then(() => syncExt()).finally(() => {
      route(); handleLaunch();
      if (ME()) refresh();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return;
      syncExt();
      if (ME() && Date.now() - lastRefresh > 30000) refresh();
    });
  });

  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
