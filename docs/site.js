(() => {
  // ---------- moved to Cloudflare Pages (same switch as app/move.js): the old address forwards to the new one ----------
  const MOVED = true;
  if (MOVED && ["wladermisch.github.io", "outpostchess.pages.dev"].includes(location.hostname)) {
    const NEW = "https://rechess.pages.dev/";
    fetch(NEW, { mode: "no-cors", cache: "no-store" }).then(() => location.replace(NEW + location.pathname.replace(/^\/(outpost|lookout|rechess|kibitz)\//, "").replace(/^\//, "") + location.search + location.hash), () => {});
  }
  // ---------- language ----------
  const nodes = [...document.querySelectorAll("[data-de]")];
  nodes.forEach((n) => (n.dataset.en = n.innerHTML));
  function setLang(l) {
    nodes.forEach((n) => (n.innerHTML = l === "de" ? n.dataset.de : n.dataset.en));
    document.documentElement.lang = l;
    document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === l)));
    try { localStorage.setItem("kb-lang", l); } catch {}
    if (window.__demo) window.__demo.refresh();
  }
  document.querySelectorAll("[data-lang]").forEach((b) => (b.onclick = () => setLang(b.dataset.lang)));
  let saved = null; try { saved = localStorage.getItem("kb-lang"); } catch {}
  const start = saved || ((navigator.language || "").toLowerCase().startsWith("de") ? "de" : "en");
  const L = () => document.documentElement.lang;
  function userCount() {
    const boxes = document.querySelectorAll(".uc-box");
    if (!boxes.length) return;
    fetch("https://kibitz-users.ermisch-wlad.workers.dev/stats").then((r) => r.json()).then((d) => {
      if (!d || !(d.users >= 10)) return;
      document.querySelectorAll(".uc-n").forEach((n) => (n.textContent = d.users.toLocaleString()));
      boxes.forEach((b) => (b.hidden = false));
    }).catch(() => {});
  }
  function initPage() {
    userCount();
    // ---------- install section: pick extension or web app by device ----------
    const inst = document.getElementById("install");
    if (inst) {
      const ua = navigator.userAgent || "";
      const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || ""));
      const android = /Android/.test(ua);
      const mobile = ios || android || (navigator.userAgentData && navigator.userAgentData.mobile);
      inst.dataset.device = mobile ? "mobile" : "desktop";
      inst.dataset.os = ios ? "ios" : android ? "android" : "";
      inst.querySelectorAll("[data-show]").forEach((b) => b.addEventListener("click", () => { inst.dataset.device = b.dataset.show; }));
    }
    // ---------- reveal for the small bar chart, once ----------
    const bars = document.querySelector(".mini-bars");
    if (bars) new IntersectionObserver((es, o) => es.forEach((e) => { if (e.isIntersecting) { bars.classList.add("in"); o.disconnect(); } }), { threshold: 0.5 }).observe(bars);

    // ---------- docs table of contents ----------
    const links = [...document.querySelectorAll(".toc a")];
    const secs = links.map((a) => document.querySelector(a.getAttribute("href")));
    const tocIO = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + e.target.id)); }), { rootMargin: "-30% 0px -60% 0px" });
    secs.forEach((s) => s && tocIO.observe(s));
  }

  // ---------- demo: a short sample game ----------
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
  const CLS = {
    book: { sym: "≣", col: "#a88865", say: ["is a theory move", "ist ein Theoriezug"] },
    good: { sym: "✓", col: "#95b776", say: ["is good", "ist gut"] },
    best: { sym: "★", col: "#81b64c", say: ["is the best move", "ist am besten"] },
    blunder: { sym: "??", col: "#fa412d", say: ["is a blunder", "ist ein Patzer"] },
  };
  const MOVES = [
    { san: "e4", from: "e2", to: "e4", cls: "book", ev: "+0.2", wp: 0.54 },
    { san: "e5", from: "e7", to: "e5", cls: "book", ev: "+0.2", wp: 0.53 },
    { san: "Qh5", from: "d1", to: "h5", cls: "good", ev: "+0.4", wp: 0.57 },
    { san: "Nc6", from: "b8", to: "c6", cls: "best", ev: "+0.4", wp: 0.56 },
    { san: "Bc4", from: "f1", to: "c4", cls: "best", ev: "+0.6", wp: 0.6 },
    { san: "Nf6", from: "g8", to: "f6", cls: "blunder", ev: "+M1", wp: 0.99, better: "g6", arrow: ["g7", "g6"] },
    { san: "Qxf7#", from: "h5", to: "f7", cls: "best", ev: "M1", wp: 1 },
  ];
  const ACC = [["100", "–"], ["100", "100"], ["97.1", "100"], ["97.1", "100"], ["98.4", "100"], ["98.4", "18.2"], ["98.9", "18.2"]];

  const board = document.getElementById("board");
  if (!board) { setLang(start); initPage(); return; }
  const $ = (id) => document.getElementById(id);
  const sqName = (f, r) => "abcdefgh"[f] + (r + 1);
  const pos = (sq) => [sq.charCodeAt(0) - 97, +sq[1] - 1];
  const place = (sq) => { const [f, r] = pos(sq); return [f * 100, (7 - r) * 100]; };

  // squares
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const d = document.createElement("div");
    d.className = "sq " + ((f + r) % 2 === 0 ? "d" : "l"); d.dataset.sq = sqName(f, r);
    d.style.left = f * 12.5 + "%"; d.style.top = (7 - r) * 12.5 + "%";
    board.appendChild(d);
  }
  // pieces
  const pieces = [];
  const back = "rnbqkbnr";
  for (let f = 0; f < 8; f++) {
    pieces.push({ t: back[f], c: "w", sq: sqName(f, 0) }, { t: "p", c: "w", sq: sqName(f, 1) });
    pieces.push({ t: "p", c: "b", sq: sqName(f, 6) }, { t: back[f], c: "b", sq: sqName(f, 7) });
  }
  pieces.forEach((p) => {
    const e = document.createElement("div"); e.className = "pc " + p.c; e.textContent = GLYPH[p.t] + "︎"; p.el = e; board.appendChild(e);
  });
  // arrow layer
  const NS = "http://www.w3.org/2000/svg";
  const arrow = document.createElementNS(NS, "svg"); arrow.setAttribute("viewBox", "0 0 8 8"); arrow.setAttribute("class", "arrow");
  arrow.innerHTML = '<defs><marker id="ah" viewBox="0 0 4 4" refX="2.6" refY="2" markerWidth="2.2" markerHeight="2.2" orient="auto"><path d="M0 0 4 2 0 4z" fill="#81b64c"/></marker></defs><line id="al" stroke="#81b64c" stroke-width=".22" stroke-linecap="round" opacity=".9" marker-end="url(#ah)"/>';
  board.appendChild(arrow);
  const badge = document.createElement("div"); badge.className = "badge-sq"; board.appendChild(badge);

  // move list
  const list = $("moves");
  MOVES.forEach((m, i) => {
    const li = document.createElement("li");
    const b = document.createElement("button"); b.type = "button";
    b.innerHTML = `${i % 2 === 0 ? Math.floor(i / 2) + 1 + "." : ""}${m.san}<span class="k" style="--c:${CLS[m.cls].col}">${CLS[m.cls].sym}</span>`;
    b.onclick = () => { stopAuto(); show(i + 1); };
    li.appendChild(b); list.appendChild(li);
  });

  const areaPts = () => {
    const pts = [[0, 30]]; MOVES.forEach((m, i) => pts.push([((i + 1) / MOVES.length) * 400, 60 - m.wp * 60]));
    return "0,60 " + pts.map((p) => p.join(",")).join(" ") + " 400,60";
  };
  $("gArea").setAttribute("points", areaPts());

  let ply = 0, timer = null, playing = false;
  function show(n) {
    ply = n;
    // replay from the start to derive the positions
    pieces.forEach((p) => { p.cur = p.sq; p.alive = true; });
    for (let i = 0; i < n; i++) {
      const m = MOVES[i];
      const hit = pieces.find((p) => p.alive && p.cur === m.to); if (hit) hit.alive = false;
      const mv = pieces.find((p) => p.alive && p.cur === m.from); if (mv) mv.cur = m.to;
    }
    pieces.forEach((p) => {
      const [x, y] = place(p.cur);
      p.el.style.transform = `translate(${x}%, ${y}%)`;
      p.el.classList.toggle("gone", !p.alive);
    });
    board.querySelectorAll(".sq.hl").forEach((s) => s.classList.remove("hl"));
    const m = MOVES[n - 1];
    if (m) { board.querySelector(`[data-sq="${m.from}"]`).classList.add("hl"); board.querySelector(`[data-sq="${m.to}"]`).classList.add("hl"); }
    // badge
    badge.classList.remove("in");
    if (m) {
      const [f, r] = pos(m.to); badge.style.left = f * 12.5 + 12.5 + "%"; badge.style.top = (7 - r) * 12.5 + "%";
      badge.style.background = CLS[m.cls].col; badge.textContent = CLS[m.cls].sym;
      void badge.offsetWidth; badge.classList.add("in");
    }
    // arrow for the better move
    const al = $("al");
    if (m && m.arrow) {
      const c = (s) => { const [f, r] = pos(s); return [f + 0.5, 7 - r + 0.5]; };
      const [x1, y1] = c(m.arrow[0]), [x2, y2] = c(m.arrow[1]);
      al.setAttribute("x1", x1); al.setAttribute("y1", y1); al.setAttribute("x2", x2); al.setAttribute("y2", y2);
      arrow.classList.add("on");
    } else arrow.classList.remove("on");
    // eval
    const wp = m ? m.wp : 0.5;
    $("evalFill").style.height = wp * 100 + "%"; $("evalTxt").textContent = m ? m.ev.replace("+", "") : "0.0";
    $("gclipRect").setAttribute("width", (n / MOVES.length) * 400);
    $("gCur").setAttribute("x1", (n / MOVES.length) * 400); $("gCur").setAttribute("x2", (n / MOVES.length) * 400);
    const a = ACC[Math.max(0, n - 1)]; $("accW").textContent = n ? a[0] : "–"; $("accB").textContent = n ? a[1] : "–";
    // bubble
    const de = L() === "de", bub = $("bubble");
    if (!m) bub.innerHTML = `<div class="row"><b>${de ? "Ich schaue zu …" : "Watching the game …"}</b></div>`;
    else {
      const c = CLS[m.cls];
      bub.innerHTML = `<div class="row"><span class="dot" style="background:${c.col}">${c.sym}</span><b>${m.san} ${c.say[de ? 1 : 0]}</b><span class="pill ${m.ev.startsWith("-") ? "" : "pos"}">${m.ev.replace("+", "")}</span></div>` +
        (m.better ? `<div class="sub">${de ? "Besser war" : "Better was"} <b>${m.better}</b></div>` : "");
    }
    [...list.children].forEach((li, i) => {
      const b = li.firstChild; b.classList.toggle("pending", i >= n); b.setAttribute("aria-current", String(i === n - 1));
    });
  }
  window.__demo = { refresh: () => show(ply) };

  function tick() {
    if (ply >= MOVES.length) { stopAuto(); timer = setTimeout(() => { show(0); startAuto(); }, 3800); return; }
    show(ply + 1);
  }
  function startAuto() { if (REDUCED) return; clearInterval(timer); playing = true; $("play").textContent = "❚❚"; $("play").setAttribute("aria-label", "Pause"); timer = setInterval(tick, 1900); }
  function stopAuto() { playing = false; clearInterval(timer); clearTimeout(timer); $("play").textContent = "▶"; $("play").setAttribute("aria-label", "Play"); }
  $("play").onclick = () => { if (playing) stopAuto(); else { if (ply >= MOVES.length) show(0); startAuto(); } };
  $("restart").onclick = () => { show(0); startAuto(); };

  setLang(start); initPage();
  if (REDUCED) { show(MOVES.length); stopAuto(); }
  else {
    show(0);
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting && !playing && ply === 0) setTimeout(startAuto, 700); }), { threshold: 0.4 });
    io.observe($("demo"));
  }

  // Deep links: scroll once translations and layout have settled
  if (location.hash.length > 1) addEventListener("load", () => { try { const t = document.querySelector(location.hash); if (t) t.scrollIntoView({ behavior: "instant" }); } catch {} });
})();
