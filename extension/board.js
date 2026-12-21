// KBBoard: interactive chess board for the Training view.
// DOM based: piece animation, drag and drop, click-to-move, right-click arrows and square marks, small synthesized sounds.
(() => {
  const FILES = "abcdefgh";

  // ---------- Look and sound (chosen in the settings, kept in localStorage) ----------
  const PIECES = { modern: "Modern", classic: "Classic", merida: "Merida", papercut: "Papercut", warm: "Warm", fantasy: "Fantasy" };
  const COLORS = {
    blue: ["Rechess blue", "#e6e9fa", "#6f7cc6"], green: ["Green", "#eeeed2", "#769656"], brown: ["Brown", "#f0d9b5", "#b58863"], sea: ["Sea", "#dee6ea", "#7c9fb0"],
    purple: ["Purple", "#e9e2f2", "#8d78b0"], rose: ["Rose", "#f5e3e0", "#b9797a"], grey: ["Grey", "#e2e2e0", "#8b8d90"], night: ["Night", "#9aa1b8", "#4a5170"],
  };
  const SOUNDS = { wood: "Wood", table: "Table" };
  const DEF = { pieces: "modern", colors: "blue", sounds: "wood", volume: 60, sound: true };
  let PREF = { ...DEF };
  try {
    const saved = JSON.parse(localStorage.getItem("kb-board") || "{}");
    // up to 0.7.1 every change also stored the old default colour, so green from then was not necessarily a choice
    if (!saved.v && saved.colors === "green") delete saved.colors;
    PREF = { ...DEF, sound: localStorage.getItem("kb-sound") !== "0", ...saved };
  } catch {}
  if (!PIECES[PREF.pieces]) PREF.pieces = DEF.pieces;
  if (!COLORS[PREF.colors]) PREF.colors = DEF.colors;
  if (!SOUNDS[PREF.sounds]) PREF.sounds = DEF.sounds;
  const boards = new Set();
  const PIECE = (c, t, set = PREF.pieces) => `pieces/${set}/${c}${t.toUpperCase()}.svg`;
  function paint() { const [, l, d] = COLORS[PREF.colors], s = document.documentElement.style; s.setProperty("--kb-l", l); s.setProperty("--kb-d", d); }
  paint();
  function setPrefs(p) {
    PREF = { ...PREF, ...p };
    if (!PIECES[PREF.pieces]) PREF.pieces = DEF.pieces; // a value from an imported settings file may be unknown here
    if (!COLORS[PREF.colors]) PREF.colors = DEF.colors;
    if (!SOUNDS[PREF.sounds]) PREF.sounds = DEF.sounds;
    try { localStorage.setItem("kb-board", JSON.stringify({ ...PREF, v: 2 })); } catch {}
    paint(); boards.forEach((b) => b.restyle());
  }

  // ---------- Sounds: short recordings, plus gentle tones for right / wrong / solved ----------
  const HAVE = ["move", "capture", "check"];
  let AC = null, OUT = null;
  const BUF = {};
  function audio() {
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); OUT = AC.createGain(); OUT.connect(AC.destination); } catch { return null; } }
    if (AC.state !== "running") AC.resume().catch(() => {}); // "interrupted" on iOS after a call or the lock screen
    OUT.gain.value = Math.pow(PREF.volume / 100, 1.5) * 1.6;
    return AC;
  }
  // iOS only lets a page start its audio inside a tap. The first sound often comes from the opponent's move (a timer),
  // so the audio is unlocked by the user's first tap or key, with a silent sound, and again after the page was in the background.
  function unlock() {
    const a = audio(); if (!a) return;
    try { const s = a.createBufferSource(); s.buffer = a.createBuffer(1, 1, 22050); s.connect(a.destination); s.start(0); } catch {}
    if (a.state === "running") ["touchend", "click", "keydown"].forEach((ev) => document.removeEventListener(ev, unlock, true));
  }
  ["touchend", "click", "keydown"].forEach((ev) => document.addEventListener(ev, unlock, true));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && AC && AC.state !== "running") ["touchend", "click", "keydown"].forEach((ev) => document.addEventListener(ev, unlock, true)); });
  const sample = (pack, name) => (BUF[pack + name] = BUF[pack + name] || fetch(`sounds/${pack}/${name}.wav`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then((b) => new Promise((ok, no) => AC.decodeAudioData(b, ok, no))).catch(() => { delete BUF[pack + name]; return null; }));
  async function hit(name, delay = 0) {
    const a = audio(); if (!a) return;
    const pack = PREF.sounds, asked = a.currentTime, b = await sample(pack, name);
    if (!b) return;
    const s = a.createBufferSource(); s.buffer = b; s.connect(OUT); s.start(Math.max(a.currentTime, asked + delay));
  }
  function tone(freq, delay, dur, gain) { // soft mallet: slow attack, only a hint of the octave
    const a = audio(); if (!a) return;
    const at = a.currentTime + 0.01 + delay;
    [[1, gain], [2, gain * 0.12]].forEach(([m, g0]) => {
      const o = a.createOscillator(), g = a.createGain(); o.type = "sine"; o.frequency.value = freq * m;
      g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(g0, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g); g.connect(OUT); o.start(at); o.stop(at + dur + 0.02);
    });
  }
  function sound(kind) {
    if (!PREF.sound || !PREF.volume) return;
    if (HAVE.includes(kind)) return void hit(kind);
    if (kind === "castle") { hit("move"); hit("move", 0.13); }
    else if (kind === "promote") { hit("move"); tone(659, 0.06, 0.35, 0.1); }
    else if (kind === "correct") { tone(440, 0, 0.3, 0.12); tone(587, 0.11, 0.42, 0.12); }
    else if (kind === "wrong") { tone(262, 0, 0.3, 0.13); tone(220, 0.14, 0.42, 0.13); }
    else if (kind === "done") { tone(392, 0, 0.35, 0.11); tone(494, 0.12, 0.35, 0.11); tone(587, 0.24, 0.6, 0.12); }
  }
  const setSound = (on) => setPrefs({ sound: !!on });
  const sndFor = (mv, inCheck) => (inCheck ? "check" : mv.promotion ? "promote" : /[kq]/.test(mv.flags || "") || /^O-O/.test(mv.san || "") ? "castle" : mv.captured || /x/.test(mv.san || "") ? "capture" : "move");

  // ---------- Static picture of a position ----------
  function svg(fen, flipped, hl = [], arrow = null) {
    const S = 40, rows = fen.split(" ")[0].split("/");
    const sq = (f, r) => [(flipped ? 7 - f : f) * S, (flipped ? r : 7 - r) * S];
    let s = "";
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const [x, y] = sq(f, r), dark = (f + r) % 2 === 0, on = hl.includes(FILES[f] + (r + 1));
      s += `<rect x="${x}" y="${y}" width="${S}" height="${S}" style="fill:var(--kb-${dark ? "d" : "l"})"/>${on ? `<rect x="${x}" y="${y}" width="${S}" height="${S}" fill="rgba(255,235,59,.5)"/>` : ""}`;
    }
    rows.forEach((row, i) => { let f = 0; for (const ch of row) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      const [x, y] = sq(f, 7 - i), c = ch === ch.toUpperCase() ? "w" : "b";
      s += `<image href="${PIECE(c, ch.toLowerCase())}" x="${x}" y="${y}" width="${S}" height="${S}"/>`; f++;
    } });
    if (arrow) {
      const c = (q) => { const [x, y] = sq(FILES.indexOf(q[0]), +q[1] - 1); return [x + S / 2, y + S / 2]; };
      const [x1, y1] = c(arrow.slice(0, 2)), [x2, y2] = c(arrow.slice(2, 4)), a = Math.atan2(y2 - y1, x2 - x1), h = 14;
      s += `<g opacity=".85" fill="#81b64c" stroke="#81b64c"><line x1="${x1}" y1="${y1}" x2="${x2 - Math.cos(a) * h * 0.8}" y2="${y2 - Math.sin(a) * h * 0.8}" stroke-width="6" stroke-linecap="round"/><polygon stroke="none" points="${x2},${y2} ${x2 - Math.cos(a - 0.45) * h},${y2 - Math.sin(a - 0.45) * h} ${x2 - Math.cos(a + 0.45) * h},${y2 - Math.sin(a + 0.45) * h}"/></g>`;
    }
    return `<svg viewBox="0 0 320 320" width="100%" aria-hidden="true">${s}</svg>`;
  }

  // ---------- Board ----------
  function create(host, o = {}) {
    const off = new AbortController(), sig = { signal: off.signal }; // destroy() removes every listener, the host element is reused
    const B = {
      flipped: false, pieces: new Map(), sel: null, targets: [], last: [], badge: null, hint: null, arrows: [], marks: {}, drag: null, ar: null, hintSq: null, mate: null,
    };
    host.classList.add("kbb");
    host.innerHTML = '<div class="kbb-sq"></div><div class="kbb-hl"></div><div class="kbb-pc"></div><svg class="kbb-ov" viewBox="0 0 80 80" aria-hidden="true"></svg>';
    const L = { sq: host.querySelector(".kbb-sq"), hl: host.querySelector(".kbb-hl"), pc: host.querySelector(".kbb-pc"), ov: host.querySelector(".kbb-ov") };

    const rc = (sq) => { const f = FILES.indexOf(sq[0]), r = +sq[1] - 1; return [B.flipped ? 7 - f : f, B.flipped ? r : 7 - r]; };
    const pos = (sq) => { const [c, r] = rc(sq); return [c * 12.5, r * 12.5]; };
    function at(e) {
      const R = host.getBoundingClientRect();
      const x = (e.clientX - R.left) / R.width, y = (e.clientY - R.top) / R.height;
      if (x < 0 || x >= 1 || y < 0 || y >= 1) return null;
      const c = Math.floor(x * 8), r = Math.floor(y * 8);
      return FILES[B.flipped ? 7 - c : c] + (B.flipped ? r + 1 : 8 - r);
    }

    function drawSquares() {
      let h = "";
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const f = B.flipped ? 7 - c : c, rk = B.flipped ? r : 7 - r, dark = (f + rk) % 2 === 0;
        const lab = (c === 0 ? `<i class="rk">${rk + 1}</i>` : "") + (r === 7 ? `<i class="fl">${FILES[f]}</i>` : "");
        h += `<div class="${dark ? "d" : "l"}" style="left:${c * 12.5}%;top:${r * 12.5}%">${lab}</div>`;
      }
      L.sq.innerHTML = h;
    }
    function drawHl() {
      let h = "";
      const box = (sq, cls) => { const [x, y] = pos(sq); return `<div class="${cls}" style="left:${x}%;top:${y}%"></div>`; };
      B.last.forEach((q) => (h += box(q, "last")));
      Object.entries(B.marks).forEach(([q, c]) => { const [x, y] = pos(q); h += `<div class="mark" style="left:${x}%;top:${y}%;background:${c}"></div>`; });
      if (B.hintSq) h += box(B.hintSq, "hintsq");
      if (B.sel) h += box(B.sel, "sel");
      B.targets.forEach((q) => (h += box(q, B.pieces.has(q) ? "cap" : "dot")));
      if (B.badge) { const [x, y] = pos(B.badge.sq); h += `<div class="kbb-badge" style="left:${x + 8}%;top:${y - 2}%;background:${B.badge.col}">${B.badge.sym}</div>`; }
      if (B.mate) { // checkmate: a red glow and "#" on the mated king, a crown on the winner
        const [lx, ly] = pos(B.mate.loser), [wx, wy] = pos(B.mate.winner);
        h += `<div class="kbb-matesq" style="left:${lx}%;top:${ly}%"></div><div class="kbb-mate" style="left:${lx + 8}%;top:${ly - 2}%">#</div>`;
        h += `<div class="kbb-win" style="left:${wx + 8}%;top:${wy - 2}%"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 10H5z"/></svg></div>`;
      }
      L.hl.innerHTML = h;
    }
    // Arrows like on a real board: knight jumps are drawn as an "L" (first the long leg, then the short one)
    function arrowSvg(a, preview) {
      const c = (q) => { const [x, y] = pos(q); return [x * 0.8 + 5, y * 0.8 + 5]; };
      const [x1, y1] = c(a.from), [x2, y2] = c(a.to), hl = 3.2, w = a.w || 1.6, op = a.op || (preview ? 0.5 : 0.85);
      const dx = Math.abs(x2 - x1), dy = Math.abs(y2 - y1), knight = Math.round(Math.min(dx, dy)) === 10 && Math.round(Math.max(dx, dy)) === 20; // one square = 10 units
      const [mx, my] = knight ? (dx > dy ? [x2, y1] : [x1, y2]) : [x1, y1]; // corner of the "L"
      const ang = Math.atan2(y2 - my, x2 - mx), ex = x2 - Math.cos(ang) * hl * 0.8, ey = y2 - Math.sin(ang) * hl * 0.8;
      const line = `${x1},${y1} ${knight ? `${mx},${my} ` : ""}${ex},${ey}`;
      return `<g opacity="${op}" fill="${a.color}" stroke="${a.color}"><polyline points="${line}" fill="none" stroke-width="${w}" stroke-linecap="${knight ? "butt" : "round"}" stroke-linejoin="miter"/><polygon stroke="none" points="${x2},${y2} ${x2 - Math.cos(ang - 0.5) * hl},${y2 - Math.sin(ang - 0.5) * hl} ${x2 - Math.cos(ang + 0.5) * hl},${y2 - Math.sin(ang + 0.5) * hl}"/></g>`;
    }
    function drawOv() {
      let h = (B.ideas || []).map((a) => arrowSvg({ ...a, color: "#f6c043", w: 1.8, op: 0.78 })).join("") + B.arrows.map((a) => arrowSvg(a)).join("");
      if (B.hint) h += arrowSvg({ ...B.hint, w: 2 });
      if (B.ar && B.ar.to && B.ar.to !== B.ar.from) h += arrowSvg(B.ar, true);
      L.ov.innerHTML = h;
    }
    function place(el, sq, anim) {
      const [x, y] = pos(sq);
      el.classList.toggle("anim", !!anim);
      // moved with transform, not left/top: iOS Safari left streaks of the piece behind when left/top were animated
      el.style.transform = `translate(${x * 8}%, ${y * 8}%) rotate(var(--kbb-rot, 0deg))`; // --kbb-rot: the mated king tips over
      el.dataset.sq = sq;
    }
    const face = (el, p) => { el.dataset.p = p; el.style.backgroundImage = `url(${PIECE(p[0], p[1])})`; };
    function makePiece(sq, c, t) {
      const el = document.createElement("div");
      el.className = "kbb-p"; face(el, c + t);
      place(el, sq, false); L.pc.appendChild(el); B.pieces.set(sq, el);
    }

    B.setPosition = (fen) => {
      L.pc.innerHTML = ""; B.pieces.clear();
      fen.split(" ")[0].split("/").forEach((row, i) => {
        let f = 0;
        for (const ch of row) {
          if (/\d/.test(ch)) { f += +ch; continue; }
          makePiece(FILES[f] + (8 - i), ch === ch.toUpperCase() ? "w" : "b", ch.toLowerCase()); f++;
        }
      });
      B.sel = null; B.targets = []; B.last = []; B.badge = null; B.hint = null; B.hintSq = null; unmate();
      drawHl(); drawOv();
    };
    B.setFlipped = (f, anim) => { // anim: the pieces glide to their new squares
      B.flipped = !!f; drawSquares();
      B.pieces.forEach((el, sq) => { place(el, sq, !!anim); if (anim) el.classList.add("flip"); });
      if (anim) setTimeout(() => B.pieces.forEach((el) => el.classList.remove("flip")), 420);
      drawHl(); drawOv();
    };
    B.flip = () => B.setFlipped(!B.flipped);
    B.applyMove = (mv, animate = true) => {
      const drop = (sq) => { const el = B.pieces.get(sq); if (el) { B.pieces.delete(sq); el.classList.add("gone"); setTimeout(() => el.remove(), 220); } };
      if (mv.flags.includes("e")) drop(mv.to[0] + mv.from[1]); else if (B.pieces.has(mv.to)) drop(mv.to);
      if (mv.flags.includes("k") || mv.flags.includes("q")) {
        const rk = mv.from[1], k = mv.flags.includes("k"), rf = k ? "h" + rk : "a" + rk, rt = (k ? "f" : "d") + rk, rel = B.pieces.get(rf);
        if (rel) { B.pieces.delete(rf); B.pieces.set(rt, rel); place(rel, rt, animate); }
      }
      const el = B.pieces.get(mv.from);
      if (el) {
        B.pieces.delete(mv.from); B.pieces.set(mv.to, el); place(el, mv.to, animate);
        if (mv.promotion) setTimeout(() => { if (B.pieces.get(mv.to) === el) face(el, mv.color + mv.promotion); }, animate ? 160 : 0);
      }
      B.last = [mv.from, mv.to]; B.sel = null; B.targets = []; B.badge = null; B.hint = null; B.hintSq = null; unmate();
      drawHl(); drawOv();
    };
    // Takes a move back with an animation. The promise resolves when the piece has arrived.
    B.undoMove = (mv) => {
      const el = B.pieces.get(mv.to), foe = mv.color === "w" ? "b" : "w";
      B.sel = null; B.targets = []; B.last = []; B.badge = null; B.hint = null; B.hintSq = null; unmate();
      if (el) {
        B.pieces.delete(mv.to); B.pieces.set(mv.from, el); place(el, mv.from, true);
        if (mv.promotion) face(el, mv.color + "p");
      }
      if (mv.captured) makePiece(mv.flags.includes("e") ? mv.to[0] + mv.from[1] : mv.to, foe, mv.captured);
      if (/[kq]/.test(mv.flags)) {
        const n = mv.from[1], k = mv.flags.includes("k"), rt = (k ? "f" : "d") + n, rook = B.pieces.get(rt);
        if (rook) { B.pieces.delete(rt); B.pieces.set((k ? "h" : "a") + n, rook); place(rook, (k ? "h" : "a") + n, true); }
      }
      drawHl(); drawOv();
      return new Promise((res) => setTimeout(res, 230));
    };
    // checkmate on the board: the mated king topples over, with "#" on it and a crown on the winning king
    function unmate() { if (!B.mate) return; B.mate = null; B.pieces.forEach((el) => el.classList.remove("mated")); }
    B.showMate = (fen) => {
      unmate();
      try {
        const C = window.__Chess, g = C && new C(fen);
        if (g && g.isCheckmate()) {
          const loser = g.turn(), find = (c) => { for (const row of g.board()) for (const q of row) if (q && q.type === "k" && q.color === c) return q.square; return null; };
          const l = find(loser), w = find(loser === "w" ? "b" : "w");
          if (l && w) { B.mate = { loser: l, winner: w }; const el = B.pieces.get(l); if (el) el.classList.add("mated"); }
        }
      } catch { /* no chess.js here: no mate marks */ }
      drawHl();
      return !!B.mate;
    };
    B.setLast = (a, b) => { B.last = a ? [a, b] : []; drawHl(); };
    B.restyle = () => B.pieces.forEach((el) => face(el, el.dataset.p));
    B.setBadge = (sq, sym, col) => { B.badge = sq ? { sq, sym, col } : null; drawHl(); };
    B.setHint = (uci) => { B.hint = uci ? { from: uci.slice(0, 2), to: uci.slice(2, 4), color: "#81b64c" } : null; drawOv(); };
    B.setIdeas = (list) => { B.ideas = list || []; drawOv(); }; // yellow arrows: what the last move does
    B.setHintSquare = (sq) => { B.hintSq = sq; drawHl(); };
    B.clearMarks = () => { B.arrows = []; B.marks = {}; drawHl(); drawOv(); };
    B.select = (sq) => { B.sel = sq; B.targets = sq && o.legal ? o.legal(sq) : []; drawHl(); };
    B.destroy = () => { off.abort(); boards.delete(B); if (B.drag) B.drag.ghost.remove(); host.innerHTML = ""; host.classList.remove("kbb"); };

    // ----- interaction -----
    const colorOf = (e) => (e.shiftKey ? "#fa412d" : e.ctrlKey || e.altKey ? "#f7c631" : "#81b64c");
    const watch = () => { window.addEventListener("pointermove", onMove, sig); window.addEventListener("pointerup", onUp, sig); window.addEventListener("pointercancel", onCancel, sig); };
    const unwatch = () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); window.removeEventListener("pointercancel", onCancel); };
    function onCancel(e) {
      if (!mine(e)) return;
      unwatch(); B.ar = null; drawOv();
      if (B.drag) { B.drag.ghost.remove(); B.drag.el.classList.remove("lifted"); B.drag = null; }
    }
    host.addEventListener("contextmenu", (e) => e.preventDefault(), sig);
    host.addEventListener("pointerdown", (e) => {
      if ((B.drag || B.ar) && Date.now() - B.downAt < 8000) return; // a second finger must not start a second drag (a lost one expires)
      if (B.drag) onCancel({ pointerId: B.pid });
      B.ar = null; B.downAt = Date.now();
      if (e.button === 2) {
        const q = at(e); if (!q) return;
        B.ar = { from: q, to: q, color: colorOf(e) }; B.pid = e.pointerId;
        watch();
        return;
      }
      if (e.button !== 0) return;
      if (B.arrows.length || Object.keys(B.marks).length) B.clearMarks();
      const q = at(e);
      if (!q || !(o.enabled && o.enabled())) return;
      if (B.sel && B.sel !== q && B.targets.includes(q)) { const f = B.sel; B.select(null); o.onMove && o.onMove(f, q, false); return; }
      if (o.canSelect && o.canSelect(q)) {
        B.select(q);
        if (!B.targets.length) { flash(q); if (o.onBlocked) o.onBlocked(q); return; } // own piece without a legal move: say why instead of doing nothing
        const el = B.pieces.get(q);
        if (el) {
          const R = el.getBoundingClientRect(), ghost = el.cloneNode(false);
          ghost.className = "kbb-ghost"; ghost.style.cssText = `width:${R.width}px;height:${R.height}px;background-image:${el.style.backgroundImage};left:${e.clientX - R.width / 2}px;top:${e.clientY - R.height / 2}px`;
          document.body.appendChild(ghost); el.classList.add("lifted");
          B.pid = e.pointerId;
          B.drag = { from: q, ghost, el, w: R.width };
          watch();
        }
      } else B.select(null);
    }, sig);
    const mine = (e) => e.pointerId === B.pid;
    function flash(q) { // short red blink on a piece that cannot move
      const el = B.pieces.get(q); if (!el || !el.animate) return;
      el.animate([{ translate: "0 0" }, { translate: "-6% 0" }, { translate: "6% 0" }, { translate: "0 0" }], { duration: 260 }); // "translate" adds to the position held in "transform"
      const [x, y] = pos(q), m = document.createElement("div"); m.className = "nomove"; m.style.cssText = `left:${x}%;top:${y}%`; L.hl.appendChild(m); setTimeout(() => m.remove(), 450);
    }
    function onMove(e) {
      if (!mine(e)) return;
      if (B.drag) { B.drag.ghost.style.left = e.clientX - B.drag.w / 2 + "px"; B.drag.ghost.style.top = e.clientY - B.drag.w / 2 + "px"; }
      if (B.ar) { B.ar.to = at(e) || B.ar.from; drawOv(); }
    }
    function onUp(e) {
      if (!mine(e)) return;
      unwatch();
      if (B.drag) {
        const { from, ghost, el } = B.drag; B.drag = null; ghost.remove(); el.classList.remove("lifted");
        const q = at(e);
        if (q && q !== from && B.targets.includes(q)) { B.select(null); o.onMove && o.onMove(from, q, true); }
      }
      if (B.ar) {
        const a = B.ar; B.ar = null; const q = at(e) || a.from;
        if (q === a.from) { if (B.marks[q] && B.marks[q] === markColor(a.color)) delete B.marks[q]; else B.marks[q] = markColor(a.color); }
        else {
          const i = B.arrows.findIndex((x) => x.from === a.from && x.to === q);
          if (i >= 0) B.arrows.splice(i, 1); else B.arrows.push({ from: a.from, to: q, color: a.color });
        }
        drawHl(); drawOv();
      }
    }
    const markColor = (c) => ({ "#81b64c": "rgba(235,97,80,.6)", "#fa412d": "rgba(250,65,45,.6)", "#f7c631": "rgba(247,198,49,.6)" }[c] || "rgba(235,97,80,.6)");

    drawSquares(); drawHl(); drawOv(); boards.add(B);
    return B;
  }

  // ---------- Settings: board, pieces, sounds (dashboard and phone app) ----------
  const DEMO = "r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5";
  // loads all pictures of a piece set (so switching does not show empty squares for a moment)
  const preload = (set) => Promise.all(["w", "b"].flatMap((c) => [..."KQRBNP"].map((p) => { const i = new Image(); i.src = PIECE(c, p, set); return (i.decode ? i.decode() : Promise.resolve()).catch(() => {}); })));
  function settings(root, toast) {
    const pick = (name, map, cur, draw) => `<div class="kbs-row kbs-${name}" role="radiogroup">${Object.keys(map).map((k) => `<button type="button" role="radio" aria-checked="${k === cur}" class="${k === cur ? "on" : ""}" data-${name}="${k}">${draw(k)}</button>`).join("")}</div>`;
    const draw = () => {
      root.innerHTML = `<div class="kbs"><div class="kbs-prev">${svg(DEMO, false, ["d2", "d3"])}</div><div class="kbs-opts">
        <h3>${t("Pieces")}</h3>${pick("pieces", PIECES, PREF.pieces, (k) => `<span>${["wK", "bQ", "wN"].map((p) => `<img src="${PIECE(p[0], p[1], k)}" alt="" width="34" height="34">`).join("")}</span>${t(PIECES[k])}`)}
        <h3>${t("Board colours")}</h3>${pick("colors", COLORS, PREF.colors, (k) => `<i style="background:conic-gradient(${COLORS[k][2]} 25%,${COLORS[k][1]} 0 50%,${COLORS[k][2]} 0 75%,${COLORS[k][1]} 0)"></i>${t(COLORS[k][0])}`)}
        <h3>${t("Sounds")}</h3><label class="kbs-on"><input type="checkbox" ${PREF.sound ? "checked" : ""}> ${t("Play sounds")}</label>
        ${pick("sounds", SOUNDS, PREF.sounds, (k) => t(SOUNDS[k]))}
        <label class="kbs-vol">${t("Volume")} <input type="range" min="0" max="100" step="5" value="${PREF.volume}"><b>${PREF.volume} %</b></label></div></div>`;
      // only what changed is updated (redrawing everything made every picture flicker)
      const update = (look) => {
        [["pieces", PREF.pieces], ["colors", PREF.colors], ["sounds", PREF.sounds]].forEach(([n, cur]) => root.querySelectorAll(`[data-${n}]`).forEach((b) => { const on = b.dataset[n] === cur; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); }));
        root.querySelector(".kbs-on input").checked = PREF.sound;
        if (look) root.querySelector(".kbs-prev").innerHTML = svg(DEMO, false, ["d2", "d3"]);
      };
      const saved = async (p) => {
        if (p.pieces && p.pieces !== PREF.pieces) await preload(p.pieces); // the new pieces appear at once, on every board
        setPrefs(p); update(!!(p.pieces || p.colors));
        if (toast) toast(t("Saved"));
      };
      const demo = () => { sound("move"); setTimeout(() => sound("capture"), 420); setTimeout(() => sound("correct"), 900); };
      root.querySelectorAll("[data-pieces]").forEach((b) => (b.onclick = () => saved({ pieces: b.dataset.pieces })));
      root.querySelectorAll("[data-colors]").forEach((b) => (b.onclick = () => saved({ colors: b.dataset.colors })));
      root.querySelectorAll("[data-sounds]").forEach((b) => (b.onclick = () => { saved({ sounds: b.dataset.sounds, sound: true }); demo(); }));
      root.querySelector(".kbs-on input").onchange = (e) => { saved({ sound: e.target.checked }); if (e.target.checked) demo(); };
      const v = root.querySelector(".kbs-vol input");
      v.oninput = () => (v.nextElementSibling.textContent = v.value + " %");
      v.onchange = () => { setPrefs({ volume: +v.value }); sound("move"); };
    };
    draw();
  }

  window.KBBoard = { create, svg, sound, setSound, setPrefs, settings, soundOn: () => PREF.sound, prefs: () => ({ ...PREF }), sndFor };
})();
