// Kostenlose Game Review direkt in der chess.com-Seite.
// Das native Brett (Animationen, Sound, Theme) bleibt unverändert; wir lesen nur die aktuelle
// Position mit und legen Bewertungsleiste, Zug-Symbole, Pfeil und ein Panel in der Seitenleiste darüber.
(() => {
  const Chess = window.__Chess;
  const cls = (name, sym, col) => ({ get name() { return t(name); }, sym, col });
  const CLS = {
    brilliant: cls("Brilliant", "!!", "#26c2a3"),
    great: cls("Great", "!", "#749bbf"),
    best: cls("Best", window.FGRCore.ICON.best, "#81b64c"),
    excellent: cls("Excellent", window.FGRCore.ICON.excellent, "#81b64c"),
    good: cls("Good", window.FGRCore.ICON.good, "#95b776"),
    tricky: cls("Tricky", "!?", "#a46bd8"),
    book: cls("Theory", window.FGRCore.ICON.book, "#a88865"),
    inaccuracy: cls("Inaccuracy", "?!", "#f7c631"),
    mistake: cls("Mistake", "?", "#ffa459"),
    miss: cls("Miss", window.FGRCore.ICON.miss, "#ff7769"),
    blunder: cls("Blunder", "??", "#fa412d"),
  };
  const ORDER = ["brilliant", "great", "best", "excellent", "good", "tricky", "book", "inaccuracy", "mistake", "miss", "blunder"];

  const S = { active: false, moves: [], fens: [], headers: {}, pos: [], cls: [], acc: {}, cur: -1, token: 0, run: 0, depth: 14, status: "" };
  let ui = null; // { host, shadow, overlay, ... }
  let engine = null;
  let timer = null;

  // ---------- Hilfen ----------
  const alive = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch { return false; } }; // false after the extension was reloaded
  const bg = (msg) => new Promise((res) => { try { chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime.lastError; res(r); }); } catch { res(undefined); } }); // lastError read: a page put into the back/forward cache closes the channel, which is fine
  async function jget(url) {
    const r = await bg({ type: "fetch-json", url });
    if (!r || !r.ok) throw new Error((r && r.error) || t("Network error"));
    return r.data;
  }
  const { effCp, wp, cacheGet, cachePut, cacheTrim, needDepth } = FGRCore;
  const stm = (fen) => fen.split(" ")[1];
  function wpStm(i) {
    const p = S.pos[i];
    if (p.terminal) return p.mate ? 0 : 0.5;
    return wp(effCp(p.lines[0]));
  }
  const hasEval = (i) => S.pos[i] && (S.pos[i].terminal || S.pos[i].lines.length);
  const wpWhite = (i) => (stm(S.fens[i]) === "w" ? wpStm(i) : 1 - wpStm(i));
  // the same for any position (also those of your own line)
  const posHas = (p) => !!p && (p.terminal || (p.lines && p.lines.length > 0));
  const posWhite = (p) => { const x = p.terminal ? (p.mate ? 0 : 0.5) : wp(effCp(p.lines[0])); return stm(p.fen) === "w" ? x : 1 - x; };
  const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

  // chess.com's compact move list: two characters per move (from, to), promotions use codes above 63
  function decodeMoveList(list) {
    const ALPHA = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,*+=";
    const sq = (n) => "abcdefgh"[n % 8] + (Math.floor(n / 8) + 1);
    const g = new Chess(), out = [];
    for (let i = 0; i + 1 < list.length; i += 2) {
      const f = ALPHA.indexOf(list[i]), t2 = ALPHA.indexOf(list[i + 1]);
      if (f < 0 || t2 < 0) throw new Error("bad move list");
      let to, promotion;
      if (t2 > 63) {
        const k = t2 - 64;
        promotion = "qnrbkp"[Math.floor(k / 3)];
        to = "abcdefgh"[(f % 8) + (k % 3) - 1] + (Math.floor(f / 8) === 6 ? "8" : "1");
      } else to = sq(t2);
      const m = g.move({ from: sq(f), to, promotion });
      if (!m) throw new Error("illegal move");
      out.push(m.san);
    }
    return out;
  }
  // ---------- Partie laden ----------
  // the PGN of the game on this page, from the board itself (detect-main.js in the page's world)
  function pagePgn() {
    return new Promise((res) => {
      const on = (e) => { clearTimeout(to); document.removeEventListener("fgr-pgn", on); res(String(e.detail || "")); };
      const to = setTimeout(() => { document.removeEventListener("fgr-pgn", on); res(""); }, 1500);
      document.addEventListener("fgr-pgn", on);
      document.dispatchEvent(new CustomEvent("fgr-get-pgn"));
    });
  }
  async function loadPgn(id, kind) {
    // games against the coach or a bot: not in the public data (the same number is a different live game there)
    if (kind === "coach" || kind === "computer") {
      for (let i = 0; i < 10; i++) {
        if (location.pathname.includes(id)) {
          const pgn = await pagePgn(), cut = pgn.indexOf("\n\n");
          if (cut > 0 && /\d\./.test(pgn.slice(cut))) {
            // only the game itself: drop comments and side lines explored on the board
            let body = pgn.slice(cut).replace(/\{[^}]*\}/g, "");
            while (/\([^()]*\)/.test(body)) body = body.replace(/\([^()]*\)/g, "");
            return pgn.slice(0, cut) + body;
          }
        }
        await new Promise((r) => setTimeout(r, 500)); // the board fills in after the page loads
      }
      throw new Error(t("Game not found"));
    }
    let info = null;
    for (const k of kind ? [kind] : ["live", "daily"]) {
      try { info = await jget(`https://www.chess.com/callback/${k}/game/${id}`); break; } catch {}
    }
    if (!info) throw new Error(t("Game not found"));
    const h = (info.game && info.game.pgnHeaders) || {};
    const names = [h.White, h.Black].filter(Boolean);
    const [y, m] = String(h.Date || "").split(".");
    const months = [];
    if (y && m) {
      for (const off of [0, -1, 1]) {
        const t = new Date(Date.UTC(+y, +m - 1 + off, 1));
        months.push([t.getUTCFullYear(), String(t.getUTCMonth() + 1).padStart(2, "0")]);
      }
    }
    for (const name of names) for (const [yy, mm] of months) {
      try {
        const arc = await jget(`https://api.chess.com/pub/player/${name.toLowerCase()}/games/${yy}/${mm}`);
        const g = (arc.games || []).find((x) => String(x.url).endsWith("/" + id));
        if (g && g.pgn) return g.pgn;
      } catch {}
    }
    // Archive lags behind for a just-finished game: rebuild the PGN from the game data itself
    const g = info.game || {};
    if (g.moveList && !g.initialSetup) {
      try {
        const san = decodeMoveList(g.moveList);
        const res = h.Result || "*";
        const tags = ["Event", "Site", "Date", "White", "Black", "Result", "WhiteElo", "BlackElo", "TimeControl", "Termination"]
          .filter((k) => h[k] !== undefined).map((k) => `[${k} "${String(h[k]).replace(/"/g, "'")}"]`).join("\n");
        let body = "";
        san.forEach((m, i) => { body += (i % 2 ? "" : (i / 2 + 1) + ". ") + m + " "; });
        return tags + "\n\n" + body + res;
      } catch {}
    }
    throw new Error(t("PGN not found in the archive"));
  }

  function prepare(pgn) {
    const c = new Chess();
    c.loadPgn(pgn);
    S.headers = c.getHeaders();
    S.moves = c.history({ verbose: true });
    if (!S.moves.length) throw new Error(t("No moves"));
    S.fens = [S.moves[0].before, ...S.moves.map((m) => m.after)];
    S.pos = S.fens.map((fen) => {
      const g = new Chess(fen);
      return { fen, terminal: g.isGameOver(), mate: g.isCheckmate(), lines: [] };
    });
    S.cls = []; S.acc = {};
  }

  // ---------- Engine ----------
  // Leistungsstufen: Anzahl paralleler Engines (jede analysiert andere Stellungen)
  const CORES = navigator.hardwareConcurrency || 4;
  const PRESETS = {
    eco: { name: "Sparsam", workers: () => 2 },
    balanced: { name: "Ausgewogen", workers: () => Math.max(2, Math.ceil(CORES / 2)) },
    max: { name: "Maximal", workers: () => Math.max(2, CORES - 1) },
  };
  // Einstellungen (vom Dashboard geteilt, in chrome.storage.local)
  const SET = { depth: 14, preset: "balanced", model: "lite", quick: true, quickDepth: 8, decisive: 1500, maia: true, hideEngineRow: true };
  const getPreset = () => (PRESETS[SET.preset] ? SET.preset : "balanced");
  async function loadSettings() {
    const r = await chrome.storage.local.get("settings");
    Object.assign(SET, r.settings || {});
    S.depth = SET.depth;
  }
  // chess.com's engine switch: on the game page, and (only while Rechess is open) on the analysis page
  const ENGINE_ROW = ".evaluation-settings-component,body.fgr-open .engine-lines-with-options-component{display:none!important}";
  // writes only what was changed here, everything else (widgets, accounts …) may have changed in the dashboard meanwhile
  async function saveSettings(change) {
    Object.assign(SET, change);
    const { settings = {} } = await chrome.storage.local.get("settings");
    await chrome.storage.local.set({ settings: { ...settings, ...change } });
  }
  // switches in the dashboard take effect right away
  chrome.storage.onChanged.addListener((ch) => {
    if (!ch.settings || !ch.settings.newValue) return;
    const n = ch.settings.newValue;
    Object.assign(SET, n);
    const st = document.getElementById("fgr-style");
    if (st) st.textContent = st.textContent.replace(ENGINE_ROW, "") + (SET.hideEngineRow !== false ? ENGINE_ROW : "");
    if (SET.maia === false && MAIA.port) { try { MAIA.port.disconnect(); } catch {} MAIA.port = null; MAIA.ok = null; } // frees the Maia worker
    if (ui) maiaUpdate();
  });

  // Maia 3 (optional download, runs in the offscreen document): how likely would a human of this rating play each move
  const MAIA = { port: null, pending: new Map(), n: 0, ok: null, cache: new Map(), seq: 0 };
  async function maiaCall(msg) {
    if (!MAIA.port) {
      await bg({ type: "ensure-offscreen" });
      const port = chrome.runtime.connect({ name: "maia" });
      port.onMessage.addListener((m) => { const r = MAIA.pending.get(m.id); if (r) { MAIA.pending.delete(m.id); m.error ? r.rej(new Error(m.error)) : r.res(m); } });
      port.onDisconnect.addListener(() => { MAIA.port = null; MAIA.pending.forEach((r) => r.rej(new Error("closed"))); MAIA.pending.clear(); });
      MAIA.port = port;
    }
    return new Promise((res, rej) => { const id = ++MAIA.n; MAIA.pending.set(id, { res, rej }); MAIA.port.postMessage({ ...msg, id }); });
  }
  function maiaHtml(r, played, best, elo) {
    const pc = (p) => (p < 0.01 ? "<1" : Math.round(p * 100)) + " %";
    const top = r.moves.slice(0, 3), mine = r.moves.find((x) => x.uci === played);
    const list = mine && !top.includes(mine) ? [...top, mine] : top;
    return `<div class="mh">Maia · Elo ${elo}</div><div class="mrow">${list.map((x) => `<span class="mm${x.uci === played ? " me" : ""}" title="${x.uci === played ? t("The move that was played") : ""}${x.uci === best ? " ★ " + t("Stockfish's best move") : ""}"><b>${esc(x.san)}</b> ${pc(x.p)}${x.uci === best ? " ★" : ""}</span>`).join("")}</div>`;
  }
  const maiaEmpty = (msg) => `<div class="mh">Maia</div><div class="mrow"><span class="mm dim">${msg}</span></div>`;
  async function maiaUpdate() {
    const box = ui && ui.$("#maia");
    if (!box) return;
    if (SET.maia === false || MAIA.ok === false || !S.cls.length) { box.hidden = true; return; }
    const show = (html, busy) => { MAIA.html = html; box.hidden = false; box.classList.toggle("busy", !!busy); box.innerHTML = html; };
    // the box keeps its place and its last content while the next result is computed, so the sidebar does not jump
    if (MAIA.ok) show(MAIA.html || maiaEmpty("…"), true);
    const my = ++MAIA.seq;
    try {
      if (MAIA.ok === null) { MAIA.ok = (await maiaCall({ t: "status" })).installed; if (!MAIA.ok) { box.hidden = true; return; } if (!ui) return; show(maiaEmpty("…"), true); }
      const ply = S.cur, m = S.moves[ply - 1];
      if (ply <= 0 || !m || ply === OFF) { show(maiaEmpty("–"), false); return; }
      const fen = S.fens[ply - 1], white = stm(fen) === "w", H = S.headers, rate = (v) => +v || 1500;
      const eloSelf = white ? rate(H.WhiteElo) : rate(H.BlackElo), eloOppo = white ? rate(H.BlackElo) : rate(H.WhiteElo);
      const played = m.from + m.to + (m.promotion || ""), best = S.pos[ply - 1] && S.pos[ply - 1].lines[0] && S.pos[ply - 1].lines[0].uci;
      const key = fen + eloSelf + eloOppo;
      let r = MAIA.cache.get(key);
      if (!r) { r = await maiaCall({ t: "predict", fen, eloSelf, eloOppo }); MAIA.cache.set(key, r); }
      if (my !== MAIA.seq || !ui) return;
      show(maiaHtml(r, played, best, eloSelf), false);
    } catch { if (my === MAIA.seq && ui) box.hidden = true; }
  }

  const openEngine = () => FGRCore.openEngine({ workers: PRESETS[getPreset()].workers(), model: SET.model, quick: SET.quick, quickDepth: SET.quickDepth, decisive: SET.decisive });

  // Positions-Cache (über Partien hinweg; Eröffnungsstellungen wiederholen sich)
  const CACHE_KEY = "fgr-poscache";
  const loadCache = async () => (await chrome.storage.local.get(CACHE_KEY))[CACHE_KEY] || {};
  const saveCache = (c) => chrome.storage.local.set({ [CACHE_KEY]: cacheTrim(c) });

  async function runAnalysis() {
    const token = ++S.token, depth = S.depth, model = SET.model;
    if (engine) engine.close();
    engine = null;
    S.cls = []; S.acc = {};
    S.pos.forEach((p) => (p.lines = []));
    const cache = await loadCache();
    if (token !== S.token) return;
    const todo = [];
    S.pos.forEach((p, i) => {
      if (p.terminal) return;
      const d = needDepth(p.fen, depth), hit = cacheGet(cache, p.fen, d, model);
      if (hit) p.lines = hit; else todo.push([i, d]);
    });
    const total = S.pos.length;
    let done = total - todo.length;
    S.status = todo.length ? t("Starting engine …") : ""; S.progress = done / total; render();
    if (todo.length) {
      const eng = await openEngine();
      if (token !== S.token) return eng.close(); // closed or restarted while the engine was starting
      engine = eng;
      const pos = S.pos;
      await Promise.all(todo.map(async ([i, d]) => {
        const p = pos[i];
        let lines;
        try { lines = await eng.analyse(p.fen, d); } catch (e) { if (token === S.token) throw e; }
        if (token !== S.token) return; // closed or started again
        if (!lines || !lines.length) throw new Error("engine: no result");
        p.lines = lines;
        cachePut(cache, p.fen, d, model, lines);
        done++;
        S.status = t("Analysing … {done} / {total}", { done, total }); S.progress = done / total;
        render();
      }));
      if (token !== S.token) return;
      saveCache(cache);
    }
    if (token !== S.token) return;
    if (engine) engine.close();
    engine = null;
    classifyAll();
    S.status = ""; S.progress = 1;
    render();
    saveGame();
  }

  function counts() {
    const cnt = { w: {}, b: {} };
    S.moves.forEach((m, i) => (cnt[m.color][S.cls[i]] = (cnt[m.color][S.cls[i]] || 0) + 1));
    return cnt;
  }
  // Abgeschlossene Analyse fürs Dashboard merken
  async function saveGame() {
    if (!S.gameId) return;
    const H = S.headers;
    const rec = {
      id: S.gameId, kind: S.gameKind || "live", white: H.White, black: H.Black, result: H.Result, date: H.Date,
      tc: H.TimeControl, event: H.Event, eco: H.ECO, ecoUrl: H.ECOUrl, whiteElo: H.WhiteElo, blackElo: H.BlackElo,
      termination: H.Termination, plies: S.moves.length, acc: S.acc, cnt: counts(), depth: S.depth, preset: getPreset(),
      model: SET.model, ts: Date.now(), graph: S.pos.map((_, i) => Math.round(wpWhite(i) * 100)),
      moments: FGRCore.moments(S.moves, S.pos, S.cls), phase: FGRCore.phases(S.moves, S.fens),
    };
    const { games = {} } = await chrome.storage.local.get("games");
    games[rec.id] = rec;
    chrome.storage.local.set({ games, ["rv:" + rec.id]: FGRCore.packReview({ headers: H, moves: S.moves, fens: S.fens, cls: S.cls, pos: S.pos }) });
  }

  // ---------- Bewertung ----------
  function classifyAll() {
    const r = window.FGRCore.classify(S.moves, S.pos);
    S.cls = r.cls; S.acc = r.acc;
  }

  // ---------- Native Seite lesen/steuern ----------
  const boardEl = () => document.querySelector("wc-chess-board");
  const moveNodes = () => [...document.querySelectorAll(".node.main-line-ply")];
  const OFF = -5;
  // Is this position on the board? Used where the page does not say which move is shown
  function boardShows(fen) {
    const want = [], have = [...document.querySelectorAll("wc-chess-board .piece")].map((e) => { const c = " " + e.className + " ", p = /\s([wb][kqrbnp])\s/.exec(c), q = /square-(\d\d)/.exec(c); return p && q ? p[1] + q[1] : ""; });
    fen.split(" ")[0].split("/").forEach((row, i) => { let f = 1; for (const ch of row) { if (/\d/.test(ch)) { f += +ch; continue; } want.push((ch === ch.toUpperCase() ? "w" : "b") + ch.toLowerCase() + f + (8 - i)); f++; } });
    return have.length === want.length && want.every((x) => have.includes(x));
  }
  function readPly() {
    // own variation: the selected move is not part of the main line (the ?move= in the URL stays as it was)
    const sel = document.querySelector(".node .selected, .node.selected");
    if (sel && !sel.closest(".main-line-ply") && !sel.classList.contains("main-line-ply")) return OFF;
    // the marked move in the list is the truth; the address is only a fallback, because ?move= counts from 1 on the
    // game page but from 0 on the analysis page
    const i = moveNodes().findIndex((n) => n.querySelector(".selected") || n.classList.contains("selected"));
    if (i >= 0) return Math.min(i + 1, S.moves.length);
    if (S.fens.length && boardShows(S.fens[0])) return 0; // at the start no move is marked
    const m = /[?&]move=(\d+)/.exec(location.search);
    return Math.min(m ? +m[1] + (/^\/analysis\//.test(location.pathname) ? 1 : 0) : S.moves.length, S.moves.length);
  }
  const isFlipped = () => {
    const t = document.querySelector("wc-chess-board .coordinates text");
    return !!t && t.textContent.trim() === "1";
  };
  // Zum Anfang: nativer Knopf (egal welche Beschriftung), sonst ersten Zug anklicken + Pfeil links
  function goStart() {
    // only the arrow buttons below the move list: "start" or "new" elsewhere on the page could begin a game
    const btns = [...document.querySelectorAll(".game-buttons-container-component button[aria-label], .game-controls-view-component button[aria-label]")];
    const first = btns.find((b) => /first|^erst|anfang/i.test(b.getAttribute("aria-label")));
    if (first) { first.click(); if (readPly() === 0) return; }
    const n = moveNodes()[0];
    if (n) {
      (n.querySelector(".node-highlight-content") || n).click();
      const prev = btns.find((b) => /prev|zur(ü|u)ck|vorher/i.test(b.getAttribute("aria-label")));
      if (prev) prev.click();
      else document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", keyCode: 37, bubbles: true }));
    }
  }
  function jump(ply) {
    ply = Math.max(0, Math.min(S.moves.length, ply));
    const cur = readPly();
    if (ply === cur) return;
    const nodes = moveNodes();
    if (ply === 0) { goStart(); return; }
    const n = nodes[ply - 1];
    if (n) (n.querySelector(".node-highlight-content") || n).click();
  }

  // ---------- UI: Karte in der nativen Seitenleiste (Zugliste & Navigation bleiben original) ----------
  const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="22" height="22" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#1e2450"/><path d="M42.32 18.26A18 18 0 1 0 49.93 31.43" fill="none" stroke="#7a88ff" stroke-width="5.5" stroke-linecap="round"/><path d="M49.19 22.96 56.71 30.84 43.16 32.02z" fill="#7a88ff" stroke="#7a88ff" stroke-width="1.5" stroke-linejoin="round"/><circle cx="32" cy="24.5" r="5.5" fill="#efeadf"/><path d="M27.6 31h8.8l2.8 10.5H24.8z" fill="#efeadf"/><rect x="22" y="40.5" width="20" height="5.5" rx="2" fill="#efeadf"/></svg>`;
  const PANEL_CSS = `
  :host { all: initial; display:block; flex:none; color:rgba(255,255,255,.9); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; }
  * { box-sizing: border-box; }
  .wrap { background:#262421; border-top:1px solid #3a3835; padding:10px 14px 12px; font-size:14px; display:flex; flex-direction:column; gap:10px; }
  .head { display:flex; align-items:center; gap:8px; } .head b { font-size:15px; flex:1; display:flex; gap:8px; align-items:center; }
  .ib { background:none; border:0; color:#9a9895; font-size:16px; cursor:pointer; width:28px; height:28px; border-radius:6px; } .ib:hover { color:#fff; background:#3a3835; }
  .tip { position:relative; display:inline-block; } .tip .tt { display:none; position:absolute; right:0; top:calc(100% + 8px); width:230px; background:#fff; color:#262421; font-size:12px; line-height:1.35; padding:8px 10px; border-radius:8px; z-index:5; box-shadow:0 6px 18px rgba(0,0,0,.4); }
  .tip:hover .tt, .tip:focus-within .tt { display:block; }
  .tog { background:#3c3a37; color:#fff; border:0; border-radius:7px; padding:5px 10px; font-size:12px; font-weight:600; cursor:pointer; } .tog.on { background:#5865d8; }
  .coach { display:flex; align-items:center; gap:10px; }
  .avatar { width:44px; height:44px; border-radius:50%; background:#3a3835; display:grid; place-items:center; font-size:24px; flex:none; border:2px solid #4a4743; }
  .bubble { position:relative; flex:1; background:#fff; color:#262421; border-radius:10px; padding:8px 12px; min-height:40px; font-size:14px; line-height:1.3; }
  .bubble::before { content:""; position:absolute; left:-7px; top:14px; border:7px solid transparent; border-right-color:#fff; border-left:0; }
  .bubble .row { display:flex; align-items:center; gap:8px; } .bubble .row b { flex:1; } .bubble .sub { color:#6b6a68; font-size:12px; margin-top:3px; }
  .pill { background:#262421; color:#fff; padding:2px 8px; border-radius:6px; font-weight:700; font-size:13px; } .pill.pos { background:#fff; color:#262421; border:1px solid #bbb; }
  .dot { display:inline-grid; place-items:center; width:20px; height:20px; border-radius:50%; font-size:10px; line-height:1; font-weight:800; color:#fff; flex:none; } .dot svg { width:64%; height:64%; display:block; }
  .prog { height:6px; background:#3c3a37; border-radius:4px; overflow:hidden; } .prog div { height:100%; background:#7a88ff; transition:width .2s; }
  .maia { background:#2f2d2a; border:1px solid #3f3c38; border-radius:8px; padding:6px 10px; font-size:13px; min-height:58px; transition:opacity .15s; } .maia.busy { opacity:.55; } .maia .mm.dim { color:#9a9895; } .maia .mh { color:#9a9895; font-size:11px; margin-bottom:3px; }
  .maia .mrow { display:flex; gap:6px; flex-wrap:wrap; } .maia .mm { background:#3c3a37; border-radius:6px; padding:1px 7px; } .maia .mm.me { background:#5865d8; } .maia .msub { color:#9a9895; font-size:12px; margin-top:3px; }
  .sub2 { color:#9a9895; font-size:12px; margin-top:3px; } .err { color:#fa412d; }
  .sum { display:grid; grid-template-columns: 1fr auto; gap:10px 14px; align-items:center; }
  .acc { display:flex; gap:8px; } .acc div { text-align:center; min-width:74px; padding:4px 8px; border-radius:7px; } .acc small { display:block; font-size:10px; opacity:.75; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:84px; }
  .acc b { font-size:18px; } .acc .w { background:#fff; color:#262421; } .acc .b { background:#403d39; }
  .chips { display:flex; flex-wrap:wrap; gap:6px 10px; font-size:12px; color:#c8c6c3; } .chip { display:inline-flex; align-items:center; gap:5px; } .chip .dot { width:16px; height:16px; font-size:8px; }
  svg.graph { width:100%; height:44px; display:block; cursor:pointer; border-radius:6px; background:#403d39; }
  details { color:#9a9895; font-size:12px; } summary { cursor:pointer; }
  .set { display:flex; flex-wrap:wrap; gap:8px; align-items:center; padding:6px 0 0; }
  .set select { background:#3c3a37; color:#fff; border:0; border-radius:6px; padding:4px; } .set button { background:#3c3a37; color:#fff; border:0; border-radius:6px; padding:5px 10px; cursor:pointer; }`;

  // Rechess sits right above chess.com's buttons. chess.com adds its review block late and rebuilds the sidebar
  // after a game, so the place is checked on every tick, otherwise Rechess ends up below the buttons.
  function place(host, sidebar) {
    const content = sidebar.querySelector(".sidebar-content");
    const anchor = content ? content.querySelector(".game-review-emphasis-component, .game-buttons-container-component")
      : sidebar.querySelector(".game-controls-view-component"); // the analysis page (/analysis/…) is built differently
    // after a game against the coach chess.com shows its own block (coach note, move tally, review button, new game):
    // Rechess goes above it, right below the move list
    const at = anchor || sidebar.querySelector(".coach-nudge-game-review-component");
    if (at) { if (host.nextElementSibling !== at) at.parentElement.insertBefore(host, at); }
    else if (!host.isConnected) (content || sidebar).appendChild(host);
  }
  function mount() {
    const sidebar = document.querySelector("#board-layout-sidebar");
    const chessboard = document.querySelector("#board-layout-chessboard");
    if (!sidebar || !chessboard) return false;
    const host = document.createElement("div");
    host.id = "fgr-host";
    place(host, sidebar);
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${PANEL_CSS}</style><div class="wrap" id="body"></div>`;
    const $ = (s) => shadow.querySelector(s);

    const overlay = document.createElement("div");
    overlay.id = "fgr-overlay";
    overlay.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:3;";
    overlay.innerHTML = `<div class="fgr-eval"><div class="fgr-eval-black"></div><span class="fgr-eval-t"></span></div>
      <svg class="fgr-arrows" viewBox="0 0 8 8"></svg><div class="fgr-badge"></div>`;
    chessboard.appendChild(overlay);
    // while Rechess is open: no chess.com veil over the board after a test move, optionally hide chess.com's own engine row
    const st = document.createElement("style");
    st.id = "fgr-style";
    // chess.com's light veil marks "you are playing your own moves" – it stays then, but must not linger on the real game
    st.textContent = `body:not(.fgr-var) .board.analysis-overlay::before{display:none!important}
      body.fgr-open #board-layout-sidebar :is(.quick-analysis-component, .quick-analysis-animated-tally-component, .game-review-buttons-component, .coach-nudge-game-review-quick-analysis, .coach-nudge-game-review-game-review){display:none!important}` + (SET.hideEngineRow !== false ? ENGINE_ROW : "");
    document.head.appendChild(st);
    ui = { host, shadow, overlay, sidebar, $, chessboard };
    return true;
  }

  function unmount() {
    if (!ui) return;
    ui.host.remove(); ui.overlay.remove();
    const st = document.getElementById("fgr-style"); if (st) st.remove();
    document.body.classList.remove("fgr-var", "fgr-open");
    document.querySelectorAll(".fgr-mini").forEach((e) => e.remove());
    ui = null;
  }

  // ---------- Rendering ----------
  const fmtEval = (i) => fmtPos(S.pos[i]);
  const fmtPos = (p) => {
    if (!posHas(p)) return "";
    if (p.terminal) return p.mate ? (stm(p.fen) === "w" ? "0-1" : "1-0") : "½";
    const l = p.lines[0], s = stm(p.fen) === "w" ? 1 : -1;
    if (l.mate !== undefined) return (s * l.mate > 0 ? "+" : "-") + "M" + Math.abs(l.mate);
    const v = (s * l.cp) / 100;
    return (v > 0 ? "+" : "") + v.toFixed(1);
  };
  function sanOf(fen, uci) {
    try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return uci; }
  }
  const PHRASE = { brilliant: "is brilliant", great: "is great", best: "is the best move", excellent: "is excellent", good: "is good", tricky: "is tricky", book: "is a theory move", inaccuracy: "is an inaccuracy", mistake: "is a mistake", miss: "misses a chance", blunder: "is a blunder" };
  const dotHtml = (c) => (c ? `<span class="dot" style="background:${CLS[c].col}">${CLS[c].sym}</span>` : "");
  const accFmt = (v) => (v == null ? "–" : v.toFixed(1));

  function render() {
    if (!ui) return;
    renderBody();
    renderMini();
    S.shown = -2; // Overlay neu zeichnen
    syncOverlay();
  }

  function graphSvg() {
    const n = S.pos.length;
    const X = (i) => (i / Math.max(1, n - 1)) * 400;
    const pts = [];
    for (let i = 0; i < n; i++) if (hasEval(i)) pts.push([X(i), 44 - wpWhite(i) * 44]);
    const cur = Math.max(0, S.cur);
    const dots = S.cls.map((c, i) => (["brilliant", "great", "tricky", "mistake", "miss", "blunder"].includes(c) && hasEval(i + 1) ? `<circle cx="${X(i + 1)}" cy="${44 - wpWhite(i + 1) * 44}" r="2.4" fill="${CLS[c].col}"/>` : "")).join("");
    return `<svg class="graph" id="graph" viewBox="0 0 400 44" preserveAspectRatio="none"><rect width="400" height="44" fill="#403d39"/>` +
      (pts.length ? `<polygon points="0,44 ${pts.map((p) => p.join(",")).join(" ")} ${pts[pts.length - 1][0]},44" fill="#fff"/>` : "") +
      `<line x1="0" x2="400" y1="22" y2="22" stroke="#888" stroke-width=".5"/>${dots}<line x1="${X(cur)}" x2="${X(cur)}" y1="0" y2="44" stroke="#7a88ff" stroke-width="1.5"/></svg>`;
  }

  function bubbleHtml() {
    const H = S.headers, done = S.cls.length > 0, ply = S.cur, i = ply - 1, m = S.moves[i];
    if (S.error) return `<span class="err">${esc(S.error)}</span>`;
    if (!done) return t("Analysing the game …");
    if (ply === OFF) return varBubble();
    if (ply <= 0 || !m) return `${t("Analysis complete.")} ${esc(H.White || t("White"))}: <b>${accFmt(S.acc.w)}</b> · ${esc(H.Black || t("Black"))}: <b>${accFmt(S.acc.b)}</b> ${t("accuracy.")}`;
    const c = S.cls[i], info = c ? CLS[c] : null, ev = fmtEval(ply), pos = !ev.startsWith("-");
    const played = m.from + m.to + (m.promotion || "");
    const best = S.pos[i] && S.pos[i].lines[0];
    let sub = "";
    if (c && best && !["best", "brilliant", "great", "book"].includes(c) && best.uci !== played) sub = t("Better was {move}", { move: `<b>${esc(sanOf(S.fens[i], best.uci))}</b>` });
    return `<div class="row">${info ? dotHtml(c) : ""}<b>${esc(m.san)}${info ? " " + t(PHRASE[c]) : ""}</b>${ev ? `<span class="pill ${pos ? "pos" : ""}">${esc(ev.replace("+", ""))}</span>` : ""}</div>${sub ? `<div class="sub">${sub}</div>` : ""}`;
  }

  function summaryHtml() {
    if (!S.cls.length) return "";
    const H = S.headers, cnt = FGRCore.counts(S.moves, S.cls);
    const chips = ["brilliant", "great", "tricky", "best", "excellent", "mistake", "miss", "blunder"].filter((k) => cnt.w[k] || cnt.b[k])
      .map((k) => `<span class="chip" title="${CLS[k].name}: ${cnt.w[k] || 0} / ${cnt.b[k] || 0}">${dotHtml(k)}${cnt.w[k] || 0} · ${cnt.b[k] || 0}</span>`).join("");
    return `<div class="sum"><div class="chips">${chips || t("Nothing notable")}</div>
      <div class="acc"><div class="w"><small>${esc(H.White || t("White"))}</small><b>${accFmt(S.acc.w)}</b></div><div class="b"><small>${esc(H.Black || t("Black"))}</small><b>${accFmt(S.acc.b)}</b></div></div></div>${graphSvg()}`;
  }

  // A link with the whole analysis after the # (moves and engine lines); the web app shows it without an account
  async function shareAnalysis() {
    const b = ui.$("#shareBtn");
    try {
      const code = await FGRCore.packShare({ headers: S.headers, moves: S.moves, pos: S.pos }, { d: S.depth });
      const board = document.querySelector("wc-chess-board"), flip = !!(board && board.classList.contains("flipped")), ply = Math.max(0, S.cur | 0);
      const url = `${FGRCore.SITE}app/#/s/${code}${ply || flip ? "." + ply + (flip ? "b" : "") : ""}`;
      await navigator.clipboard.writeText(url);
      if (b) { b.textContent = "✓"; b.title = t("Link copied. Anyone with it sees this analysis, no account needed."); setTimeout(() => { if (b.isConnected) b.textContent = "⤴"; }, 2500); }
    } catch {
      if (b) { b.textContent = "!"; b.title = t("The link could not be made."); }
    }
  }

  function renderBody() {
    const body = ui.$("#body"), old = body.querySelector("details"), open = old && old.open; // stays open while stepping through the game
    const prog = S.error || !S.status ? "" : `<div><div class="prog"><div style="width:${((S.progress || 0) * 100).toFixed(1)}%"></div></div><div class="sub2">${esc(S.status)}</div></div>`;
    body.innerHTML = `<div class="head"><b>${LOGO_SVG}Rechess</b><span class="tip"><button class="tog ${S.showBest !== false ? "on" : ""}" id="bestBtn" aria-label="${t("Show best move as arrow")}">★ ${t("Best move")}</button><span class="tt">${t("Shows the engine's choice in this position as a green arrow on the board – only if your move differs.")}</span></span>${S.cls.length ? `<button class="ib" id="shareBtn" title="${t("Copy a link to this analysis. Anyone with it can view it in the Rechess web app, no account needed.")}" aria-label="${t("Share")}">⤴</button>` : ""}<button class="ib" id="dash" title="${t("Open dashboard")}">⚙</button><button class="ib" id="close" title="${t("Hide Rechess")}">×</button></div>
      <div class="coach"><div class="avatar">♞</div><div class="bubble">${bubbleHtml()}</div></div><div class="maia" id="maia" hidden></div>${prog}${summaryHtml()}
      <details${open ? " open" : ""}><summary>${t("Analysis settings")}</summary><div class="set"><span>${t("Engine")}: <b style="color:#fff">${SET.model === "full" ? "Stockfish 19 Full" : "Stockfish 19 Lite"}</b> (${t("local")})</span><label>${t("Depth")} <select id="depth">${[...new Set([8, 10, 12, 14, 16, 18, 20, 22, 24, S.depth])].sort((a, b) => a - b).map((d) => `<option value="${d}">${d}</option>`).join("")}</select></label><label>${t("Performance")} <select id="preset"><option value="eco">${t("Eco")}</option><option value="balanced">${t("Balanced")}</option><option value="max">${t("Maximum")}</option></select></label><button id="rerun">${t("Re-analyse")}</button></div></details>`;
    const $ = ui.$;
    maiaUpdate();
    $("#depth").value = String(S.depth);
    $("#preset").value = getPreset();
    $("#preset").onchange = () => saveSettings({ preset: $("#preset").value });
    $("#dash").onclick = () => bg({ type: "open-dashboard" });
    if ($("#shareBtn")) $("#shareBtn").onclick = shareAnalysis;
    $("#close").onclick = stop;
    $("#rerun").onclick = () => { S.depth = +$("#depth").value || S.depth; saveSettings({ depth: S.depth }); if (!S.moves.length) return start(S.gameId, S.gameKind); S.error = ""; runAnalysis().catch(failed); };
    $("#bestBtn").onclick = () => { S.showBest = S.showBest === false; S._okey = ""; renderBody(); syncOverlay(); };
    const g = $("#graph");
    if (g) g.onclick = (e) => {
      const r = g.getBoundingClientRect();
      jump(Math.round(((e.clientX - r.left) / r.width) * S.moves.length));
    };
  }

  // Zugsymbole in der nativen Zugliste
  const LIST_CLS = ["brilliant", "great", "tricky", "book", "mistake", "miss", "blunder"];
  function renderMini() {
    if (!S.cls.length) return;
    moveNodes().forEach((n, i) => {
      const c = LIST_CLS.includes(S.cls[i]) ? S.cls[i] : null;
      let b = n.querySelector(".fgr-mini");
      if (!c) { if (b) b.remove(); return; }
      if (!b) { b = document.createElement("span"); b.className = "fgr-mini"; n.prepend(b); } else if (b.dataset.c === c) return; // runs on every tick: touch the page only if something changed
      b.dataset.c = c;
      b.style.background = CLS[c].col;
      b.innerHTML = CLS[c].sym; // a fixed symbol: text or one of our own drawings
    });
  }

  // ---------- Your own moves on chess.com's board: a side line, rated by the engine like the game ----------
  // S.var = { key, base: game ply it leaves from, moves: chess.js moves, fens / pos: position k (0 = base), cls: per move }
  const VARPOS = new Map(); // fen -> rated position, so going back and forth in a line costs nothing
  let varEng = null;
  function closeVarEngine() { if (varEng) { varEng.then((e) => e.close()).catch(() => {}); varEng = null; } }
  function readLine() {
    let fens = null;
    const on = (e) => { try { fens = JSON.parse(e.detail); } catch {} };
    document.addEventListener("fgr-line", on);
    document.dispatchEvent(new CustomEvent("fgr-get-line")); // answered right away by detect-main.js
    document.removeEventListener("fgr-line", on);
    return Array.isArray(fens) && fens.length ? fens : null;
  }
  const samePos = (a, b) => a.split(" ").slice(0, 2).join() === b.split(" ").slice(0, 2).join();
  // Reads the line on the board; true when it changed
  function syncVar() {
    const hf = readLine();
    if (!hf) { const had = !!S.var; S.var = null; return had; }
    const key = hf.join("|");
    if (S.var && S.var.key === key) return false;
    let base = 0;
    while (base < hf.length && base < S.moves.length && samePos(hf[base], S.fens[base + 1])) base++;
    const fens = [S.fens[base]], moves = [];
    for (let k = base; k < hf.length; k++) {
      const m = new Chess(fens[fens.length - 1]).moves({ verbose: true }).find((x) => samePos(x.after, hf[k]));
      if (!m) { S.var = null; return true; } // not a line from this game
      moves.push(m); fens.push(m.after);
    }
    const v = { key, base, moves, fens, pos: fens.map((f, k) => (k === 0 ? S.pos[base] : VARPOS.get(f) || null)), cls: [], w: S.var ? S.var.w : null };
    classifyVar(v);
    S.var = v; S._okey = "";
    evalVar();
    return true;
  }
  // Same labels as in the game; without the opening list a "theory" move counts as best / excellent
  function classifyVar(v) {
    v.moves.forEach((m, j) => {
      if (v.cls[j] || !v.pos[j] || !(v.pos[j].lines || []).length || !posHas(v.pos[j + 1])) return;
      let c = FGRCore.classify([m], [v.pos[j], v.pos[j + 1]]).cls[0];
      if (c === "book") c = m.from + m.to + (m.promotion || "") === v.pos[j].lines[0].uci ? "best" : "excellent";
      v.cls[j] = c;
    });
  }
  // Engine lines for every position of the line that has none yet, one after the other
  async function evalVar() {
    const v = S.var;
    if (!v) return;
    if (varBusy) { varAgain = true; return; }
    varBusy = true;
    const token = S.token;
    try {
      const cache = await loadCache();
      for (let k = 0; k < v.fens.length; k++) {
        if (S.var !== v || token !== S.token) return;
        if (v.pos[k]) continue;
        const fen = v.fens[k];
        let p = VARPOS.get(fen);
        if (!p) {
          const g = new Chess(fen);
          p = { fen, terminal: g.isGameOver(), mate: g.isCheckmate(), lines: [] };
          if (!p.terminal) {
            const d = needDepth(fen, S.depth);
            let lines = cacheGet(cache, fen, d, SET.model);
            if (!lines) {
              varEng = varEng || FGRCore.openEngine({ workers: 1, model: SET.model, quick: SET.quick, quickDepth: SET.quickDepth, decisive: SET.decisive });
              lines = await (await varEng).analyse(fen, d);
              cachePut(cache, fen, d, SET.model, lines);
            }
            p.lines = lines;
          }
          VARPOS.set(fen, p);
        }
        if (S.var !== v) return;
        v.pos[k] = p;
        classifyVar(v);
        S._okey = "";
        if (S.cur === OFF && ui) { renderBody(); syncOverlay(); }
      }
      saveCache(cache);
    } catch { closeVarEngine(); }
    finally {
      varBusy = false;
      if (varAgain || (S.var && S.var !== v)) { varAgain = false; evalVar(); }
    }
  }
  let varBusy = false, varAgain = false;
  function varBubble() {
    const v = S.var;
    if (!v) return t("Your own variation – there is no evaluation for it.");
    const i = v.moves.length, m = v.moves[i - 1], p = v.pos[i];
    if (!m) return t("Your own variation – there is no evaluation for it.");
    const c = v.cls[i - 1], info = c ? CLS[c] : null, ev = fmtPos(p), before = v.pos[i - 1] && v.pos[i - 1].lines[0];
    const better = c && before && !["best", "brilliant", "great"].includes(c) && before.uci !== m.from + m.to + (m.promotion || "") ? t("Better was {move}", { move: `<b>${esc(sanOf(v.fens[i - 1], before.uci))}</b>` }) : "";
    const next = posHas(p) && !p.terminal ? t("Best move now: {move}", { move: `<b>${esc(sanOf(v.fens[i], p.lines[0].uci))}</b>` }) : "";
    const line = v.moves.map((x, k) => { const ply = v.base + k; return (x.color === "w" ? `${Math.floor(ply / 2) + 1}. ` : k === 0 ? `${Math.floor(ply / 2) + 1}… ` : "") + esc(x.san); }).join(" ");
    const sub = [better, next].filter(Boolean).join(" · ");
    return `<div class="row">${info ? dotHtml(c) : ""}<b>${esc(m.san)}${info ? " " + t(PHRASE[c]) : ""}</b>${ev ? `<span class="pill ${ev.startsWith("-") ? "" : "pos"}">${esc(ev.replace("+", ""))}</span>` : `<span class="sub">${t("Calculating …")}</span>`}</div>${sub ? `<div class="sub">${sub}</div>` : ""}<div class="sub">${t("Your line")}: ${line}</div>`;
  }
  // What the board shows: a position of the game or of your own line (null: a line Rechess cannot read)
  function curView() {
    if (S.cur === OFF) {
      const v = S.var; if (!v) return null;
      const i = v.moves.length;
      return { pos: v.pos[i], mv: v.moves[i - 1], cls: v.cls[i - 1], next: null, key: v.key.length + ":" + v.pos.filter(Boolean).length + ":" + v.cls.filter(Boolean).length };
    }
    const ply = Math.max(0, S.cur);
    return { pos: S.pos[ply], mv: S.moves[ply - 1], cls: ply > 0 ? S.cls[ply - 1] : null, next: S.moves[ply] || null, key: ply };
  }

  // ---------- Overlay (Eval-Leiste, Symbol, Pfeil) ----------
  function sqCenter(sq, br, flipped) {
    const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
    return [((flipped ? 7 - f : f) + 0.5), ((flipped ? r : 7 - r) + 0.5)];
  }

  function syncOverlay() {
    if (!ui) return;
    document.body.classList.toggle("fgr-var", S.cur === OFF);
    const board = boardEl();
    if (!board) return;
    const br = board.getBoundingClientRect(), cr = ui.chessboard.getBoundingClientRect();
    if (!br.width) return;
    const flipped = isFlipped();
    const v = curView();
    ui.overlay.style.display = v ? "" : "none";
    if (!v) return;
    const key = [S.cur, v.key, flipped, Math.round(br.left - cr.left), Math.round(br.top - cr.top), Math.round(br.width), S.shown === -2].join();
    if (key === S._okey && S.shown !== -2) return;
    S._okey = key; S.shown = S.cur;
    const o = ui.overlay;
    const ox = br.left - cr.left, oy = br.top - cr.top;
    o.style.left = ox + "px"; o.style.top = oy + "px"; o.style.width = br.width + "px"; o.style.height = br.height + "px";

    // Eval-Leiste links neben dem Brett
    const nativeBar = [...document.querySelectorAll('[class*="evaluation-bar"], wc-evaluation-bar')].some((e) => !ui.overlay.contains(e) && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 100);
    o.querySelector(".fgr-eval").style.display = nativeBar ? "none" : "";
    const ev = o.querySelector(".fgr-eval"), blk = o.querySelector(".fgr-eval-black"), t = o.querySelector(".fgr-eval-t");
    ev.style.height = br.height + "px";
    const w = posHas(v.pos) ? posWhite(v.pos) : S.cur === OFF ? (S.var && S.var.w != null ? S.var.w : 0.5) : 0.5;
    if (S.cur === OFF && S.var) S.var.w = w; // keeps its last value while the engine is still busy
    blk.style.height = (1 - w) * 100 + "%";
    blk.style[flipped ? "bottom" : "top"] = "0"; blk.style[flipped ? "top" : "bottom"] = "auto";
    const txt = fmtPos(v.pos);
    t.textContent = txt.replace("+", "");
    const whiteAhead = w >= 0.5;
    const atBottom = whiteAhead !== flipped;
    t.style.top = atBottom ? "auto" : "3px"; t.style.bottom = atBottom ? "3px" : "auto";
    t.style.color = whiteAhead ? "#403d39" : "#fff";

    // Symbol auf dem Zielfeld des letzten Zugs
    const badge = o.querySelector(".fgr-badge");
    const c = v.mv && v.cls;
    if (c) {
      const [cx, cy] = sqCenter(v.mv.to, br, flipped);
      const sz = br.width / 8;
      const d = sz * 0.34;
      badge.style.cssText = `display:flex;left:${(cx + 0.5) * sz - d * 0.72}px;top:${(cy - 0.5) * sz - d * 0.28}px;width:${d}px;height:${d}px;background:${CLS[c].col};font-size:${d * 0.5}px`;
      badge.innerHTML = CLS[c].sym;
    } else badge.style.display = "none";

    // Pfeil für den besseren Zug
    const svg = o.querySelector(".fgr-arrows");
    svg.innerHTML = "";
    const p = v.pos;
    // in the game: the better move, only where the game went differently; in your own line simply the best move
    if (S.showBest !== false && p && p.lines.length && S.cls.length && (v.next || S.cur === OFF)) {
      const u = p.lines[0].uci, m = v.next;
      if (!m || u !== m.from + m.to + (m.promotion || "")) {
        const [x1, y1] = sqCenter(u.slice(0, 2), br, flipped), [x2, y2] = sqCenter(u.slice(2, 4), br, flipped);
        const a = Math.atan2(y2 - y1, x2 - x1), hl = 0.4;
        const ex = x2 - Math.cos(a) * hl * 0.8, ey = y2 - Math.sin(a) * hl * 0.8;
        svg.innerHTML = `<g opacity=".8" fill="#81b64c" stroke="#81b64c"><line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke-width=".17" stroke-linecap="round"/><polygon stroke="none" points="${x2},${y2} ${x2 - Math.cos(a - 0.45) * hl},${y2 - Math.sin(a - 0.45) * hl} ${x2 - Math.cos(a + 0.45) * hl},${y2 - Math.sin(a + 0.45) * hl}"/></g>`;
      }
    }
  }

  // Fair play: the analysis must never stay on a page that is not the analysed game (for example after a
  // rematch or a new game started from the game-over window, where chess.com changes the page without reloading).
  function pageIsOtherGame() {
    // the game id may stand in the path, the query or the hash; games against the coach or a bot are reviewed on the
    // play page itself (/play/coach, /play/computer), whose address holds no id: there only leaving that page counts
    const ids = (location.pathname + location.search + location.hash).match(/\d{6,}/g);
    if (ids ? !ids.includes(String(S.gameId)) : location.pathname !== S.startPath) return true;
    // a live game is in progress: its move list stays shorter than the analysed game (debounced, the list re-renders)
    if (S.moves.length > 0 && moveNodes().length < S.moves.length) return ++S.shortTicks > 8;
    S.shortTicks = 0;
    return false;
  }
  function tick() {
    if (!S.active) return;
    if (!alive()) { S.active = false; clearInterval(timer); timer = null; unmount(); return; } // orphaned copy after an extension reload
    if (pageIsOtherGame()) { stop(); return; }
    if (!ui || !ui.host.isConnected) { unmount(); if (!mount()) return; render(); }
    place(ui.host, ui.sidebar);
    document.body.classList.toggle("fgr-open", !S.error); // the review is open, so chess.com's review button is not needed (stays after an error)
    if (!S.moves.length) return; // Partie noch nicht geladen
    const ply = readPly();
    const lineMoved = ply === OFF && S.cls.length > 0 && syncVar();
    if (ply !== S.cur || lineMoved) {
      S.cur = ply;
      renderBody();
    }
    renderMini();
    syncOverlay();
  }

  function stop() {
    S.active = false; S.token++; S.run++;
    clearInterval(timer); timer = null;
    if (engine) engine.close(); engine = null;
    closeVarEngine(); S.var = null; VARPOS.clear();
    if (MAIA.port) { try { MAIA.port.disconnect(); } catch {} MAIA.port = null; }
    MAIA.ok = null; MAIA.html = ""; MAIA.cache.clear();
    unmount();
  }

  function closeGameOverModal() {
    let n = 0;
    const iv = setInterval(() => {
      const m = document.querySelector(".board-modal-container-container, .board-modal-component");
      const x = m && m.querySelector('button[aria-label="Close"], button[aria-label="Schließen"]');
      if (x) { x.click(); clearInterval(iv); } else if (++n > 16) clearInterval(iv);
    }, 250);
  }
  async function start(id, kind, move, redirected) {
    if (S.active && S.gameId === id && !S.error) {
      // Nochmal geklickt: zum Anfang springen und die Karte zeigen
      goStart();
      if (ui) {
        ui.host.scrollIntoView({ block: "nearest", behavior: "smooth" });
        const w = ui.$(".wrap");
        w.animate([{ boxShadow: "inset 0 0 0 0 #7a88ff" }, { boxShadow: "inset 0 0 0 3px #7a88ff" }, { boxShadow: "inset 0 0 0 0 #7a88ff" }], { duration: 900, iterations: 2 });
      }
      return;
    }
    if (!alive()) return; // orphaned copy after an extension reload: content.js reloads the page instead
    if (S.active) stop();
    const run = ++S.run;
    await loadSettings();
    if (run !== S.run) return; // another game was opened meanwhile
    S.active = true; S.shortTicks = 0; S.gameId = id; S.startPath = location.pathname; S.gameKind = kind; S.cur = -1; S.error = ""; S.progress = 0; S.status = t("Loading game …");
    S.headers = {}; S.moves = []; S.fens = []; S.pos = []; S.cls = []; S.acc = {}; S.var = null; VARPOS.clear();
    if (!mount()) {
      // Keine Brett-Ansicht (z.B. Profil/Partieliste): zur Partieseite wechseln und dort automatisch starten
      S.active = false;
      sessionStorage.setItem("fgr-auto", JSON.stringify({ id, kind, t: Date.now(), move: move || 0 }));
      location.href = `https://www.chess.com/game/${kind || "live"}/${id}`;
      return;
    }
    render();
    if (redirected) closeGameOverModal();
    timer = setInterval(tick, 120);
    try {
      const pgn = await loadPgn(id, kind);
      if (run !== S.run) return;
      // Sicherheitsnetz: nur beendete Partien analysieren (nie während einer laufenden Partie)
      if (/\[Result "\*"\]/.test(pgn)) throw new Error(t("The game is still in progress – analysis is only available after the game ends."));
      prepare(pgn);
      S.cur = -1;
      S.showBest = true;
      const target = +move || 0;
      setTimeout(() => run === S.run && (target > 0 ? jump(Math.min(target, S.moves.length)) : goStart()), 300);
      await runAnalysis();
    } catch (e) { if (run === S.run) failed(e); }
  }
  function failed(e) {
    if (!S.active) return;
    S.token++; if (engine) engine.close(); engine = null; closeVarEngine();
    S.error = t("Error: {msg}", { msg: e.message }); S.status = S.error;
    if (ui) render();
  }

  KB_I18N.onChange(() => { if (ui) render(); });
  window.__FGR = { start, stop };
})();
