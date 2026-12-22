// Gemeinsamer Analyse-Kern (Content-Script und Dashboard): Bewertung, Klassifizierung, Genauigkeit.
(() => {
  const Chess = window.__Chess;
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const effCp = (l) => (l.mate !== undefined ? (l.mate > 0 ? 10000 - l.mate : -10000 - l.mate) : l.cp);
  const wp = (cp) => 1 / (1 + Math.exp(-0.00368208 * cp)); // Gewinnerwartung 0..1 der Zugpartei
  const stm = (fen) => fen.split(" ")[1];

  // Gewinnerwartung der Seite am Zug in Position i
  function wpStm(pos, i) {
    const p = pos[i];
    if (p.terminal) return p.mate ? 0 : 0.5;
    return wp(effCp(p.lines[0]));
  }
  const wpWhite = (fens, pos, i) => (stm(fens[i]) === "w" ? wpStm(pos, i) : 1 - wpStm(pos, i));

  // Not when the game is long decided (about +9.5 and more): chess.com also gives "brilliant" at +7 or +8.
  function sacrifice(m, wpB) {
    if (m.piece === "p" || m.piece === "k" || wpB > 0.97) return false;
    const gain = m.captured ? VAL[m.captured] : 0;
    if (VAL[m.piece] - gain < 2) return false;
    const g = new Chess(m.after);
    const opp = g.turn();
    const atk = g.attackers(m.to, opp);
    if (!atk.length) return false;
    const low = atk.some((sq) => VAL[g.get(sq).type] < VAL[m.piece]);
    const def = g.attackers(m.to, opp === "w" ? "b" : "w").length > 0;
    return low || !def;
  }

  // Does the move set a concrete problem: a sacrifice, a fork (the piece attacks two targets: the king, something worth more
  // or something undefended) or a mate threat (mate in one if it were the mover's turn again)?
  function threat(m, wpB) {
    if (sacrifice(m, wpB)) return true;
    const g = new Chess(m.after), me = m.color, opp = g.turn();
    let targets = 0;
    for (const row of g.board()) for (const p of row) {
      if (!p || p.color !== opp || p.type === "p" || !g.attackers(p.square, me).includes(m.to)) continue;
      if (p.type === "k" || VAL[p.type] > VAL[m.piece] || !g.attackers(p.square, opp).length) targets++;
    }
    if (targets >= 2) return true;
    if (g.inCheck()) return false;
    try {
      const f = m.after.split(" "); f[1] = me; f[3] = "-";
      return new Chess(f.join(" ")).moves({ verbose: true }).some((x) => x.san.endsWith("#"));
    } catch { return false; }
  }
  // "Tricky": not the best move (a good one or an inaccuracy), but a sacrifice or threat that leaves the opponent one
  // single reply that holds, while the best move was no such threat. Retreats and plain recaptures don't count. Rare on purpose.
  function tricky(m, prev, before, after, wpB, wpA) {
    if (wpA < 0.25 || !before.lines[0] || !after.lines || after.lines.length < 2 || after.terminal) return false;
    if (prev && prev.captured && m.captured && prev.to === m.to) return false;
    const hold = wp(effCp(after.lines[0])), next = wp(effCp(after.lines[1]));
    if (hold - next < 0.2) return false; // the opponent has more than one good answer: no hard spot
    if (!threat(m, wpB)) return false;
    try {
      const u = before.lines[0].uci, b = new Chess(m.before).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      return !(b && threat(b, wpB));
    } catch { return false; }
  }

  // moves: chess.js-Züge (verbose), pos: [{fen, terminal, mate, lines}] je Stellung (n+1)
  function classify(moves, pos) {
    const out = [];
    let book = true;
    moves.forEach((m, i) => {
      const before = pos[i];
      const wpB = wpStm(pos, i), wpA = 1 - wpStm(pos, i + 1);
      const played = m.from + m.to + (m.promotion || "");
      const best = before.lines[0] && before.lines[0].uci;
      const isBest = played === best;
      const loss = isBest ? 0 : Math.max(0, wpB - wpA);
      let c;
      if (isBest || loss <= 0.02) {
        c = isBest ? "best" : "excellent";
        const second = before.lines[1];
        if (sacrifice(m, wpB) && wpA >= 0.5) c = "brilliant";
        else if (isBest && second && wpB - wp(effCp(second)) >= 0.15 && wpB < 0.9 && wpA >= 0.4) c = "great";
      } else if (loss <= 0.05) c = "good";
      else if (loss <= 0.1) c = "inaccuracy";
      else if (loss <= 0.2) c = "mistake";
      else c = "blunder";
      if ((c === "good" || c === "inaccuracy") && tricky(m, moves[i - 1], before, pos[i + 1], wpB, wpA)) c = "tricky";
      if (["inaccuracy", "mistake"].includes(c) && loss >= 0.1 && i > 0 && ["mistake", "blunder"].includes(out[i - 1])) c = "miss";
      if (book && i < 10 && ["best", "excellent"].includes(c) && Math.abs(effCp(before.lines[0] || { cp: 0 })) < 80) c = "book";
      else book = false;
      out.push(c);
      // Kalibriert an 29 echten chess.com-Auswertungen (hohe und niedrige Genauigkeit):
      // mittlere Abweichung ~5 Punkte. Die Lichess-Formel lag bei schwächeren Partien ~13 Punkte zu hoch.
      const d = Math.max(0, (wpB - wpA) * 100);
      m._acc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.1112 * Math.pow(d, 0.8)) - 3.1669));
    });
    const acc = {};
    for (const col of ["w", "b"]) {
      const a = moves.filter((m) => m.color === col).map((m) => m._acc);
      // Mittelwert aus arithmetischem und harmonischem Mittel (bestraft einzelne Patzer stärker)
      acc[col] = a.length ? (a.reduce((x, y) => x + y, 0) / a.length + a.length / a.reduce((s, x) => s + 1 / Math.max(x, 1), 0)) / 2 : null;
    }
    return { cls: out, acc };
  }

  // Schlüsselmomente (Patzer, Brillante …) mit Stellung vor dem Zug – fürs Dashboard
  const MOMENT_CLS = ["brilliant", "great", "tricky", "blunder", "mistake", "miss"]; // the first three are the good ones
  function sanOfUci(fen, uci) {
    try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return uci; }
  }
  function moments(moves, pos, cls) {
    const out = [];
    moves.forEach((m, i) => {
      if (!MOMENT_CLS.includes(cls[i])) return;
      const wpB = wpStm(pos, i), wpA = 1 - wpStm(pos, i + 1);
      const best = pos[i].lines[0] && pos[i].lines[0].uci;
      out.push({
        p: i + 1, c: m.color, cls: cls[i], san: m.san, fen: pos[i].fen, uci: m.from + m.to + (m.promotion || ""),
        best: best || null, bestSan: best ? sanOfUci(pos[i].fen, best) : null, loss: Math.round((wpB - wpA) * 100),
      });
    });
    // höchstens 24 pro Partie, wichtigste zuerst
    out.sort((x, y) => (MOMENT_CLS.indexOf(x.cls) < 3 ? -1 : 0) - (MOMENT_CLS.indexOf(y.cls) < 3 ? -1 : 0) || y.loss - x.loss);
    return out.slice(0, 24).sort((x, y) => x.p - y.p);
  }

  // Genauigkeit je Spielphase (Eröffnung ≤ 20 Halbzüge, Endspiel = wenig Material)
  function phases(moves, fens) {
    const res = { w: { o: [], m: [], e: [] }, b: { o: [], m: [], e: [] } };
    moves.forEach((m, i) => {
      const board = fens[i].split(" ")[0];
      let mat = 0;
      for (const ch of board) { const l = ch.toLowerCase(); if ("nbrq".includes(l)) mat += VAL[l]; }
      const ph = i < 20 ? "o" : mat <= 24 ? "e" : "m";
      res[m.color][ph].push(m._acc);
    });
    const avg = (a) => (a.length >= 3 ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
    const out = {};
    for (const col of ["w", "b"]) out[col] = { o: avg(res[col].o), m: avg(res[col].m), e: avg(res[col].e) };
    return out;
  }

  function counts(moves, cls) {
    const cnt = { w: {}, b: {} };
    moves.forEach((m, i) => (cnt[m.color][cls[i]] = (cnt[m.color][cls[i]] || 0) + 1));
    return cnt;
  }

  // --- Engine in the offscreen document (extension only; the web app replaces this in desk-boot.js) ---
  const sendBg = (msg) => new Promise((res) => { try { chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime.lastError; res(r); }); } catch { res(undefined); } });
  async function openEngine(cfg) {
    const ok = await sendBg({ type: "ensure-offscreen" });
    if (!ok || !ok.ok) throw new Error("engine: " + ((ok && ok.error) || "not available"));
    const port = chrome.runtime.connect({ name: "engine" });
    const pending = new Map();
    let n = 0, closed = false;
    const failAll = () => { closed = true; pending.forEach((r) => r.rej(new Error("engine: closed"))); pending.clear(); };
    port.onMessage.addListener((m) => { const r = pending.get(m.id); if (!r) return; pending.delete(m.id); m.error ? r.rej(new Error(m.error)) : r.res(m.lines); });
    port.onDisconnect.addListener(failAll);
    port.postMessage({ t: "config", ...cfg });
    return {
      analyse: (fen, depth) => new Promise((res, rej) => { if (closed) return rej(new Error("engine: closed")); const id = ++n; pending.set(id, { res, rej }); port.postMessage({ t: "analyse", id, fen, depth }); }),
      close: () => { try { port.disconnect(); } catch {} failAll(); },
    };
  }

  const fenKey = (fen) => fen.split(" ").slice(0, 4).join(" ");

  // Position cache: { d: depth, l: lines, m: model }. Entries without a model are from versions that only had Lite.
  const FORCED_DEPTH = 6; // only one legal move: a shallow look is enough
  const needDepth = (fen, depth) => (new Chess(fen).moves().length === 1 ? Math.min(FORCED_DEPTH, depth) : depth);
  const cacheGet = (cache, fen, depth, model) => { const h = cache[fenKey(fen)]; return h && h.l && h.l.length && h.d >= depth && (h.m || "lite") === (model || "lite") ? h.l : null; };
  const cachePut = (cache, fen, depth, model, lines) => { if (lines && lines.length) cache[fenKey(fen)] = { d: depth, l: lines.map((l) => ({ uci: l.uci, cp: l.cp, mate: l.mate })), m: model || "lite" }; };
  function cacheTrim(cache, max = 4000) { const k = Object.keys(cache); k.slice(0, Math.max(0, k.length - max)).forEach((x) => delete cache[x]); return cache; }

  // Komplette Partie analysieren. cache: Objekt (wird ergänzt), cfg: Engine-Konfiguration.
  async function analyseGame({ pgn, engine, depth, cache, model, onProgress, isCancelled }) {
    const c = new Chess();
    c.loadPgn(pgn);
    const headers = c.getHeaders();
    const moves = c.history({ verbose: true });
    if (!moves.length) throw new Error(typeof t === "function" ? t("No moves") : "No moves");
    const fens = [moves[0].before, ...moves.map((m) => m.after)];
    const pos = fens.map((fen) => {
      const g = new Chess(fen);
      return { fen, terminal: g.isGameOver(), mate: g.isCheckmate(), lines: [] };
    });
    const todo = [];
    pos.forEach((p, i) => {
      if (p.terminal) return;
      const d = needDepth(p.fen, depth), hit = cacheGet(cache, p.fen, d, model);
      if (hit) p.lines = hit; else todo.push([i, d]);
    });
    let done = pos.length - todo.length;
    onProgress && onProgress(done / pos.length);
    await Promise.all(todo.map(async ([i, d]) => {
      const p = pos[i];
      const lines = await engine.analyse(p.fen, d);
      if (isCancelled && isCancelled()) return;
      if (!lines || !lines.length) throw new Error("engine: no result");
      p.lines = lines;
      cachePut(cache, p.fen, d, model, lines);
      done++;
      onProgress && onProgress(done / pos.length);
    }));
    if (isCancelled && isCancelled()) throw new Error("cancelled");
    return finish(headers, moves, fens, pos);
  }
  // labels, accuracy, key moments and graph from the engine lines of every position
  function finish(headers, moves, fens, pos) {
    const { cls, acc } = classify(moves, pos);
    return {
      headers, plies: moves.length, acc, cnt: counts(moves, cls), moments: moments(moves, pos, cls), phase: phases(moves, fens),
      graph: pos.map((_, i) => Math.round(wpWhite(fens, pos, i) * 100)),
      // Für die Web-App: komplette Daten zum erneuten Öffnen ohne Neuberechnung
      cls, fens,
      moves: moves.map((m) => ({ san: m.san, from: m.from, to: m.to, promotion: m.promotion || "", color: m.color })),
      pos: pos.map((p) => ({ terminal: p.terminal, mate: p.mate, lines: (p.lines || []).map((l) => ({ uci: l.uci, cp: l.cp, mate: l.mate })) })),
    };
  }

  // ---------- PGN with the analysis: evaluation after each move ([%eval], read by chess.com, Lichess and ChessBase),
  // the usual signs (!!, !, ?!, ?, ??) and the better move after a mistake. better(san) makes the comment text.
  const NAG = { brilliant: "$3", great: "$1", tricky: "$5", inaccuracy: "$6", mistake: "$2", miss: "$2", blunder: "$4" };
  function toPgn(rec, better) {
    const H = { Event: "?", Site: "?", Date: "????.??.??", White: "?", Black: "?", Result: "*", ...(rec.headers || {}) };
    const q = (v) => String(v).replace(/[\\"]/g, "");
    const head = Object.entries(H).filter(([, v]) => v != null && v !== "").map(([k, v]) => `[${k} "${q(v)}"]`).join("\n");
    const evalOf = (i) => {
      const p = rec.pos[i], fen = rec.fens[i];
      if (!p) return "";
      if (p.terminal) return p.mate ? "" : "0.00";
      const l = p.lines && p.lines[0];
      if (!l) return "";
      const white = stm(fen) === "w";
      if (l.mate !== undefined && l.mate !== null) return "#" + (white ? l.mate : -l.mate);
      return ((white ? l.cp : -l.cp) / 100).toFixed(2);
    };
    const out = [];
    rec.moves.forEach((m, i) => {
      const n = parseInt(rec.fens[i].split(" ")[5], 10) || Math.floor(i / 2) + 1;
      if (m.color === "w") out.push(`${n}.`);
      else if (i === 0) out.push(`${n}...`);
      const c = rec.cls && rec.cls[i], ev = evalOf(i + 1), best = rec.pos[i] && rec.pos[i].lines && rec.pos[i].lines[0];
      let s = m.san + (NAG[c] ? " " + NAG[c] : "");
      const notes = [ev && `[%eval ${ev}]`];
      if (better && ["inaccuracy", "mistake", "miss", "blunder"].includes(c) && best && best.uci !== m.from + m.to + (m.promotion || "")) notes.push(better(sanOfUci(rec.fens[i], best.uci)));
      const txt = notes.filter(Boolean).join(" ");
      out.push(txt ? `${s} {${txt.replace(/[{}]/g, "")}}` : s);
    });
    out.push(H.Result || "*");
    // lines of about 80 characters, as the PGN standard asks; never inside a move with its comment
    const lines = []; let cur = "";
    out.forEach((w) => { if (cur && (cur + " " + w).length > 80) { lines.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; });
    if (cur) lines.push(cur);
    return head + "\n\n" + lines.join("\n") + "\n";
  }

  // ---------- Shared analyses: a whole review in one link ----------
  // Only the moves and the two best engine lines of each position go into the link; labels, accuracy, key moments
  // and the graph are computed again when it is opened. The data sits after the # and never reaches a server.
  const SHARE_H = ["Event", "Site", "Date", "White", "Black", "Result", "WhiteElo", "BlackElo", "TimeControl", "Termination", "ECO", "SetUp", "FEN", "Link"];
  const b64u = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const unb64u = (str) => Uint8Array.from(atob(str.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const zipOk = typeof CompressionStream === "function" && typeof DecompressionStream === "function";
  const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  const lineStr = (l) => l.uci + (l.mate != null ? "#" + l.mate : l.cp != null ? (l.cp >= 0 ? "+" : "") + l.cp : "");
  function lineOf(s) {
    const m = /^([a-h][1-8][a-h][1-8][qrbn]?)(?:(#)(-?\d+)|([+-]\d+))?$/.exec(s);
    if (!m) return null;
    const l = { uci: m[1] }; // like the engine's lines: no "mate" key unless it is a mate (effCp tests for undefined)
    if (m[2]) l.mate = +m[3]; else if (m[4] != null) l.cp = +m[4];
    return l;
  }
  // rec: { headers, moves: [{ san }], pos: [{ lines }] }, as the analysis returns it. -> the text after "#/s/"
  async function packShare(rec, extra) {
    const h = {};
    SHARE_H.forEach((k) => { const v = rec.headers && rec.headers[k]; if (v != null && v !== "" && v !== "?" && v !== "????.??.??") h[k] = String(v); });
    const data = { v: 1, h, m: rec.moves.map((m) => m.san).join(" "), p: rec.pos.map((p) => (p.lines || []).slice(0, 2).map(lineStr).join(",")).join(";"), ...(extra || {}) };
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    return zipOk ? "z" + b64u(await through(bytes, new CompressionStream("deflate-raw"))) : "j" + b64u(bytes);
  }
  async function unpackShare(code) {
    code = String(code || "").trim();
    const kind = code[0], raw = unb64u(code.slice(1));
    if (kind !== "z" && kind !== "j") throw new Error("share: unknown format");
    if (kind === "z" && !zipOk) throw new Error("share: this browser cannot open the link");
    const data = JSON.parse(new TextDecoder().decode(kind === "z" ? await through(raw, new DecompressionStream("deflate-raw")) : raw));
    if (!data || data.v !== 1 || typeof data.m !== "string") throw new Error("share: unknown format");
    const h = data.h || {}, c = h.FEN ? new Chess(h.FEN) : new Chess();
    data.m.split(" ").filter(Boolean).forEach((san) => c.move(san));
    const moves = c.history({ verbose: true });
    if (!moves.length) throw new Error("share: no moves");
    const fens = [moves[0].before, ...moves.map((m) => m.after)];
    const P = String(data.p || "").split(";");
    const pos = fens.map((fen, i) => {
      const g = new Chess(fen);
      return { fen, terminal: g.isGameOver(), mate: g.isCheckmate(), lines: String(P[i] || "").split(",").map(lineOf).filter(Boolean) };
    });
    if (pos.some((p) => !p.terminal && !p.lines.length)) throw new Error("share: engine lines missing");
    return { ...finish(h, moves, fens, pos), extra: data };
  }

  // Compact copy of everything needed to re-open a review (used by the web app sync)
  function packReview({ headers, moves, fens, cls, pos }) {
    return {
      headers, cls, fens,
      moves: moves.map((m) => ({ san: m.san, from: m.from, to: m.to, promotion: m.promotion || "", color: m.color })),
      pos: pos.map((p) => ({ terminal: p.terminal, mate: p.mate, lines: (p.lines || []).map((l) => ({ uci: l.uci, cp: l.cp, mate: l.mate })) })),
    };
  }

  // "Ideas" of a move, drawn as yellow arrows like chess.com does: the check it blocks, the piece it saves,
  // the piece it attacks (with its defenders). Plain board geometry, no engine. -> { arrows: [{ from, to }], note: { key, vars } | null }
  // vars.piece is "pawn", "knight" …; the page turns it into words with t("the " + piece).
  const PIECE_NAME = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
  function ideas(fenBefore, uci) {
    let g0, g, mv;
    try { g0 = new Chess(fenBefore); g = new Chess(fenBefore); mv = g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return { arrows: [], note: null }; }
    if (!mv) return { arrows: [], note: null };
    const me = mv.color, foe = me === "w" ? "b" : "w", T = mv.to, arrows = [], notes = [];
    const all = (game, color) => game.board().flat().filter((p) => p && p.color === color);
    const add = (from, to) => { if (from && to && from !== to && !arrows.some((a) => a.from === from && a.to === to)) arrows.push({ from, to }); };
    // 1. it answers a check: show the checking line (unless the checker was taken or the king walked away)
    if (g0.inCheck() && mv.piece !== "k" && !mv.captured) {
      const k = all(g0, me).find((p) => p.type === "k");
      g0.attackers(k.square, foe).forEach((s) => add(s, k.square));
      notes.push({ key: "Blocks the check." });
    }
    // 2. it defends an own piece that was attacked and not protected enough
    if (!g.isCheckmate()) {
      const saved = all(g, me).filter((p) => p.square !== T && p.type !== "k" && g.attackers(p.square, me).includes(T))
        .map((p) => ({ p, att: g.attackers(p.square, foe), had: g0.attackers(p.square, me).length }))
        .filter((x) => x.att.length && x.had < x.att.length)
        .sort((a, b) => VAL[b.p.type] - VAL[a.p.type])[0];
      if (saved) { add(T, saved.p.square); add(saved.att[0], saved.p.square); notes.push({ key: "Defends {piece} on {sq}.", vars: { piece: PIECE_NAME[saved.p.type], sq: saved.p.square } }); }
    }
    // 3. what it attacks now: the king (check), else the most valuable piece worth mentioning, with one defender
    const hit = all(g, foe).filter((p) => g.attackers(p.square, me).includes(T))
      .map((p) => ({ p, def: g.attackers(p.square, foe) }))
      .filter((x) => x.p.type === "k" || x.p.type !== "p" || !x.def.length)
      .sort((a, b) => (b.p.type === "k") - (a.p.type === "k") || VAL[b.p.type] - VAL[a.p.type])[0];
    if (hit && !g.isCheckmate()) {
      add(T, hit.p.square);
      if (hit.p.type === "k") notes.push({ key: "Gives check." });
      else { if (hit.def[0]) add(hit.def[0], hit.p.square); notes.push({ key: hit.def.length ? "Attacks {piece} on {sq}." : "Attacks {piece} on {sq}, which is unprotected.", vars: { piece: PIECE_NAME[hit.p.type], sq: hit.p.square } }); }
    }
    return { arrows: arrows.slice(0, 4), note: notes[0] || null };
  }

  // where the website and the web app live; links from the extension (shared analyses, documentation) point here
  const SITE = "https://rechess.pages.dev/";
  // symbols of the move classes as small white drawings (emoji look different on every system)
  const ICON = {
    best: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M12 2.8l2.8 5.9 6.4.9-4.7 4.5 1.2 6.4L12 17.400 6.300 20.500l1.200-6.400L2.800 9.600l6.400-.9z"/></svg>`,
    excellent: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M2.500 10.200h4V21h-4zM8 10.200l3.700-6.600c1.600-.2 2.700 1.100 2.400 2.600l-.7 3.200h5.800a2 2 0 011.900 2.600l-2 6.800A2 2 0 0117.200 20.200H8z"/></svg>`,
    good: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="#fff" stroke-width="3.400" stroke-linecap="round" stroke-linejoin="round" d="M5 12.500l4.700 4.700L19 7.300"/></svg>`,
    book: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M2.800 5.200C6 4 9.300 4.400 12 6.400c2.700-2 6-2.400 9.200-1.200V19c-3.200-1.200-6.500-.8-9.200 1.200C9.300 18.200 6 17.800 2.800 19z"/><path stroke="#a88865" stroke-width="1.600" d="M12 7v12.500"/></svg>`,
    miss: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="#fff" stroke-width="3.400" stroke-linecap="round" d="M6.500 6.500l11 11M17.500 6.500l-11 11"/></svg>`,
  };
  window.FGRCore = { ICON, SITE, ideas, classify, packReview, packShare, unpackShare, toPgn, counts, moments, phases, wp, effCp, wpStm, wpWhite, openEngine, analyseGame, fenKey, needDepth, cacheGet, cachePut, cacheTrim };
})();
