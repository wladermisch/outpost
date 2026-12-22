(() => {
  const cls = (name, sym, col) => ({ get name() { return t(name); }, sym, col });
  const CLS = {
    brilliant: cls("Brilliant", "!!", "#26c2a3"), great: cls("Great", "!", "#749bbf"),
    best: cls("Best", FGRCore.ICON.best, "#81b64c"), excellent: cls("Excellent", FGRCore.ICON.excellent, "#a3c96b"),
    good: cls("Good", FGRCore.ICON.good, "#95b776"), tricky: cls("Tricky", "!?", "#a46bd8"), book: cls("Theory", FGRCore.ICON.book, "#a88865"),
    inaccuracy: cls("Inaccuracy", "?!", "#f7c631"), mistake: cls("Mistake", "?", "#ffa459"),
    miss: cls("Miss", FGRCore.ICON.miss, "#ff7769"), blunder: cls("Blunder", "??", "#fa412d"),
  };
  const ORDER = Object.keys(CLS), BAD = ["blunder", "mistake", "miss"];
  const Chess = window.__Chess;
  const CORES = navigator.hardwareConcurrency || 4;
  const preset = (name, icon, workers, desc) => ({ get name() { return t(name); }, icon, workers, get desc() { return t(desc); } });
  const PRESETS = {
    eco: preset("Eco", "🌱", 2, "Uses only 2 engines at once. A bit slower, but the lightest load on your processor – ideal for laptops."),
    balanced: preset("Balanced", "⚖️", Math.max(2, Math.ceil(CORES / 2)), "Half of the processor cores. A good compromise between speed and load."),
    max: preset("Maximum", "🚀", Math.max(2, CORES - 1), "All cores but one. Fastest, with a short burst of full load."),
  };
  const MODES = tmap({ rapid: "Rapid", blitz: "Blitz", bullet: "Bullet", daily: "Daily", classical: "Classical" });
  const HOW = tmap({
    checkmated: "Checkmate", resigned: "Resignation", timeout: "Timeout", abandoned: "Abandoned", agreed: "Draw agreed",
    repetition: "Repetition", stalemate: "Stalemate", insufficient: "Insufficient material", "50move": "50-move rule",
    timevsinsufficient: "Timeout vs. insufficient material", win: "Win", aborted: "Aborted",
  });
  const DRAWS = ["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"];
  const DEFAULTS = { lang: "", showKofi: true, showNav: true, depth: 14, preset: "balanced", model: "lite", maia: true, hideEngineRow: true, quick: true, quickDepth: 8, decisive: 1500, username: "", lichess: "", source: "all", historyMonths: 12 };

  // In the web app, links open the game inside the app instead of on chess.com
  // chess.com opens in a new tab; inside the web app the analysis opens in the same tab
  const TARGET = window.KB_WEB ? "" : 'target="_blank" rel="noopener"';
  // Lichess games open on Lichess, whose own analysis is free (the web app reviews them itself)
  // h: the history entry, so the web app finds a game of another player in that player's archive
  const gameUrl = (kind, id, move, h) => (window.KB_GAME_URL ? window.KB_GAME_URL(kind, id, move, h)
    : kind === "lichess" ? `https://lichess.org/${id}${move ? "#" + move : ""}`
    : `https://www.chess.com/game/${kind || "live"}/${id}?fgr=auto${move ? "&move=" + move : ""}`);
  const isLi = (g) => g && (g.s === "li" || g.k === "lichess" || g.kind === "lichess");
  const glink = (g, move) => gameUrl(g.k, g.id, move, g);
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const f1 = (v) => (v == null ? "–" : v.toFixed(1));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  let SET = { ...DEFAULTS }, GAMES = {}, HIST = {}, PROFILE = null, SYNC = { months: {} }, ACCOUNT = null, LIPROFILE = null, LIACCOUNT = null;
  let filt = { period: "90", mode: "all" }, syncing = false, batch = null, syncLater = null;

  const TITLES = {
    overview: ["Overview", "Your account at a glance"],
    performance: ["Performance", "Your blunders, brilliant moves and game phases"],
    games: ["Games", "All games of your account"],
    settings: ["Settings", "Board, sound, engine, accounts and sync"],
    training: ["Training", "A little every day"],
    player: ["Player", "Statistics and games of another player"],
  };
  const titleOf = (v) => TITLES[v].map((s) => t(s));

  // ---------- Daten ----------
  async function load() {
    const r = await chrome.storage.local.get(["settings", "games", "hist", "profile", "sync", "account", "liprofile", "liaccount"]);
    await TRAINING.load();
    SET = { ...DEFAULTS, ...(r.settings || {}) };
    GAMES = r.games || {}; HIST = r.hist || {}; PROFILE = r.profile || null; SYNC = r.sync || { months: {} }; ACCOUNT = r.account || null;
    LIPROFILE = r.liprofile || null; LIACCOUNT = r.liaccount || null;
    const legacy = SYNC.user || (ACCOUNT && ACCOUNT.username) || SET.username || "";
    Object.values(HIST).forEach((h) => { if (!h.u && legacy && !isLi(h)) h.u = legacy; });
    // history from before the opening list (ov) is loaded again once, for the right opening names
    if (Object.values(HIST).some((h) => !h.ov)) SYNC.months = {};
    if (SYNC.months) Object.keys(SYNC.months).forEach((k) => { if (!k.includes(":") && legacy) { SYNC.months[lc(legacy) + ":" + k] = SYNC.months[k]; delete SYNC.months[k]; } });
  }
  const saveSet = () => { if (REAL) return Promise.resolve(); if (window.KB_WEB) try { localStorage.setItem("kb-model", SET.model || "lite"); localStorage.setItem("kb-maia", SET.maia === false ? "0" : "1"); } catch {} return chrome.storage.local.set({ settings: SET }); };
  const lc = (s) => String(s || "").toLowerCase();
  // bekannte Konten: automatisch erkanntes, manuell hinzugefügte, bisher gesyncte
  function accountList() {
    const set = new Map();
    [ACCOUNT && ACCOUNT.username, SET.username, SYNC && SYNC.user, ...(SET.accounts || [])].filter(Boolean).forEach((n) => set.set(lc(n), n));
    return [...set.values()];
  }
  async function switchAccount(name) {
    leaveGuest();
    SET.username = name;
    SET.accounts = [...new Set([...(SET.accounts || []), name])];
    await saveSet();
    PROFILE = null; location.hash = "#overview";
    updateChip(); route();
    sync(true);
  }
  // a Take Take Take profile link stands for its Lichess account (games there are played on Lichess)
  async function tttToLichess(v) {
    if (!(v && window.KBTTT && KBTTT.USER.test(v))) return v;
    toast(t("Looking the player up on Lichess …"));
    return KBTTT.lichessUser(v);
  }
  const user = () => (SET.username || (ACCOUNT && ACCOUNT.username) || "").trim();
  // the Lichess account (optional): entered in the settings or detected on lichess.org
  const liUser = () => (SET.lichess || (LIACCOUNT && LIACCOUNT.username) || "").trim();
  const anyUser = () => user() || liUser();
  const both = () => !!(user() && liUser());
  function toast(t) {
    const e = $("#toast"); e.textContent = t; e.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (e.hidden = true), 2000);
  }

  // ---------- chess.com-Schnittstelle (öffentlich) ----------
  async function api(path) {
    return getJson("https://api.chess.com/pub" + path);
  }
  async function getJson(url) {
    const r = await fetch(url);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(t("chess.com answered with error {n}", { n: r.status }));
    return r.json();
  }
  const enc = (u) => encodeURIComponent(lc(u));
  // Which side did the current user play in an analysed game? null = a game of another account
  const sideOf = (g) => { const u = lc(isLi(g) ? liUser() : user()); return u && lc(g.black) === u ? "b" : u && lc(g.white) === u ? "w" : null; };
  const myGames = () => Object.values(GAMES).filter((g) => g && g.cnt && sideOf(g));
  // Opening family of a game ("Sicilian Defense") from its first moves, looked up in the Lichess opening list
  function openingOf(pgn, list) {
    if ((!pgn && !list) || !window.KBOpenings) return "";
    try {
      const body = list || pgn.replace(/^\[.*\]\s*$/gm, "").replace(/\{[^}]*\}/g, " ").replace(/\([^)]*\)/g, " ");
      const sans = body.split(/\s+/).filter((w) => w && !/^\d+\.+$/.test(w) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(w)).slice(0, 30);
      const c = new Chess(), fens = [c.fen()];
      for (const s of sans) { if (!c.move(s)) break; fens.push(c.fen()); }
      const o = KBOpenings.find(fens);
      return o ? o.name.split(":")[0] : "";
    } catch { return ""; }
  }
  function compact(g, u) {
    const isW = (g.white.username || "").toLowerCase() === u.toLowerCase();
    const me = isW ? g.white : g.black, opp = isW ? g.black : g.white;
    if (me.result === "aborted" || opp.result === "aborted") return null;
    const res = me.result === "win" ? "w" : DRAWS.includes(me.result) ? "d" : "l";
    const how = res === "w" ? opp.result : me.result;
    const slug = (/\[ECOUrl "([^"]+)"\]/.exec(g.pgn || "") || [])[1];
    let op = openingOf(g.pgn);
    if (!op && slug) {
      const words = slug.split("/").pop().split("-");
      const cut = words.findIndex((w) => /\d/.test(w));
      const w = (cut >= 0 ? words.slice(0, cut) : words).slice(0, 3);
      while (w.length > 1 && /^(with|and|for|the|in)$/i.test(w[w.length - 1])) w.pop();
      op = w.join(" ");
    }
    const mv = Math.max(0, ...[...(g.pgn || "").matchAll(/\b(\d+)\.(?=\s)/g)].map((m) => +m[1]));
    const url = String(g.url);
    return {
      u: u, id: url.split("/").pop(), k: url.includes("/daily/") ? "daily" : "live", t: g.end_time, tc: g.time_class, r: g.rules,
      c: isW ? "w" : "b", me: me.rating, opp: opp.username, oR: opp.rating, res, how,
      acc: g.accuracies ? [isW ? g.accuracies.white : g.accuracies.black, isW ? g.accuracies.black : g.accuracies.white] : null, op, mv, ov: 1,
    };
  }
  async function sync(force) {
    if (REAL) { syncLater = force || syncLater || false; return; } // while another player is shown: when you leave
    if (!anyUser() || syncing) return;
    syncing = true;
    try {
      if (user()) await syncChess(force);
      if (liUser()) await syncLichess(force);
      SYNC.last = Date.now(); SYNC.user = user(); SYNC.li = liUser();
      await chrome.storage.local.set({ hist: HIST, sync: SYNC, profile: PROFILE, liprofile: LIPROFILE });
      setSync(t("Updated {time}", { time: new Date().toLocaleTimeString(KB_I18N.locale(), { hour: "2-digit", minute: "2-digit" }) }));
    } catch (e) {
      setSync(t("Error: {msg}", { msg: e.message }));
    }
    syncing = false;
    if (!location.hash.startsWith("#settings")) route(); else updateChip();
    renderAccountMenu();
  }
  async function syncChess(force) {
    const u = user();
    setSync(t("Loading profile …"));
    const [player, stats] = await Promise.all([api(`/player/${enc(u)}`), api(`/player/${enc(u)}/stats`)]);
    if (!player) throw new Error(t("Account “{u}” not found", { u }));
    PROFILE = { username: player.username || u, player, stats, fetchedAt: Date.now() };
    const arc = await api(`/player/${enc(u)}/games/archives`);
    let urls = (arc && arc.archives) || [];
    if (SET.historyMonths > 0) urls = urls.slice(-SET.historyMonths);
    const months = SYNC.months || {};
    let i = 0;
    for (const url of [...urls].reverse()) {
      i++;
      const key = u.toLowerCase() + ":" + url.split("/").slice(-2).join("/");
      const recent = i <= 2; // aktueller und letzter Monat ändern sich noch
      if (months[key] && !recent && !force) continue;
      setSync(t("Loading games {month} ({i}/{n}) …", { month: key.split(":")[1], i, n: urls.length }));
      const data = (await getJson(url)) || {}; // an error ends the sync here, so the month is not marked as loaded
      (data.games || []).forEach((g) => { if (g.white && g.black) { const c = compact(g, u); if (c) HIST[c.id] = c; } });
      months[key] = Date.now();
      if (i % 4 === 0) await chrome.storage.local.set({ hist: HIST, sync: { ...SYNC, months } });
    }
    SYNC.months = months;
    await recentChess(u);
  }
  // The public archive can lag behind by many minutes: a game that just ended is missing there. chess.com's own game list
  // already has it, so the newest missing games are added from there (the archive replaces them once it catches up).
  // Only the extension may read those pages; on the website it is skipped.
  async function recentChess(u) {
    if (window.KB_WEB) return;
    try {
      const r = await fetch(`https://www.chess.com/callback/games/extended-archive?locale=en&username=${enc(u)}&page=1`);
      const list = (r.ok && (await r.json()).data) || [];
      const newest = Math.max(0, ...Object.values(HIST).filter((g) => g.s !== "li" && lc(g.u) === lc(u)).map((g) => g.t || 0));
      const missing = list.filter((x) => x && x.id && !HIST[String(x.id)] && !x.isVsComputer && !x.isVsCoach).slice(0, 5);
      for (const x of missing) {
        const k = x.isLive === false ? "daily" : "live";
        const gr = await fetch(`https://www.chess.com/callback/${k}/game/${x.id}`);
        if (!gr.ok) continue;
        const info = await gr.json(), g = info.game || {}, h = g.pgnHeaders || {};
        if (!g.isFinished || !g.endTime || g.endTime <= newest - 86400 || /abort/.test(g.gameEndReason || "") || (g.plyCount || 0) < 2) continue;
        const isW = lc(h.White) === lc(u);
        if (!isW && lc(h.Black) !== lc(u)) continue;
        const res = !g.colorOfWinner ? "d" : g.colorOfWinner === (isW ? "white" : "black") ? "w" : "l";
        HIST[String(x.id)] = {
          u, id: String(x.id), k, t: g.endTime, tc: x.gameTimeClass || "", r: (x.gameType && x.gameType.code) || "chess",
          c: isW ? "w" : "b", me: isW ? h.WhiteElo : h.BlackElo, opp: isW ? h.Black : h.White, oR: isW ? h.BlackElo : h.WhiteElo,
          res, how: g.gameEndReason || (res === "d" ? "agreed" : "win"), acc: null, op: "", mv: Math.ceil((g.plyCount || 0) / 2), ov: 1,
        };
      }
    } catch {} // the game list is only an extra: the archive alone still works
  }

  // ---------- Lichess (public API, open to browsers) ----------
  const LI_SPEED = { ultraBullet: "bullet", bullet: "bullet", blitz: "blitz", rapid: "rapid", classical: "classical", correspondence: "daily" };
  const LI_HOW = { mate: "checkmated", resign: "resigned", outoftime: "timeout", timeout: "abandoned", stalemate: "stalemate", draw: "agreed", variantEnd: "win", cheat: "win", noStart: "aborted" };
  const liName = (p) => (p && p.user ? p.user.name : p && p.aiLevel ? t("Stockfish level {n}", { n: p.aiLevel }) : t("Anonymous"));
  function compactLi(g, u) {
    const P = g.players || {}, isW = lc(P.white && P.white.user && P.white.user.name) === lc(u);
    const me = isW ? P.white : P.black, opp = isW ? P.black : P.white;
    if (!me || !opp || ["aborted", "noStart", "created", "started"].includes(g.status)) return null;
    const res = !g.winner ? "d" : g.winner === (isW ? "white" : "black") ? "w" : "l";
    const sans = String(g.moves || "");
    const how = res === "d" ? (g.status === "stalemate" ? "stalemate" : g.status === "outoftime" ? "timevsinsufficient" : "agreed") : LI_HOW[g.status] || g.status;
    const mine = me.analysis && me.analysis.accuracy, theirs = opp.analysis && opp.analysis.accuracy;
    return {
      u, s: "li", id: g.id, k: "lichess", t: Math.round((g.lastMoveAt || g.createdAt) / 1000), tc: LI_SPEED[g.speed] || g.speed,
      r: g.variant === "standard" ? "chess" : g.variant, c: isW ? "w" : "b", me: me.rating, opp: liName(opp), oR: opp.rating, res, how,
      acc: mine != null ? [mine, theirs != null ? theirs : null] : null,
      op: openingOf("", sans) || (g.opening && g.opening.name ? g.opening.name.split(":")[0] : ""), mv: Math.ceil(sans.split(" ").filter(Boolean).length / 2), ov: 1,
    };
  }
  async function liJson(url) {
    const r = await fetch(url, { headers: { Accept: "application/json" } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(t("Lichess answered with error {n}", { n: r.status }));
    return r.json();
  }
  // Games come as a stream, one JSON line per game, newest first; only the games since the last sync are asked for
  async function syncLichess(force) {
    const u = liUser(), key = lc(u);
    setSync(t("Loading Lichess profile …"));
    const p = await liJson(`https://lichess.org/api/user/${encodeURIComponent(u)}`);
    if (!p || p.disabled) throw new Error(t("Lichess account “{u}” not found", { u }));
    LIPROFILE = { username: p.username || u, perfs: p.perfs || {}, count: p.count || {}, createdAt: p.createdAt, title: p.title || "", flair: p.flair || "", fetchedAt: Date.now() };
    const done = (SYNC.liSince = SYNC.liSince || {});
    const floor = SET.historyMonths > 0 ? Date.now() - SET.historyMonths * 30.44 * 864e5 : 0;
    const since = !force && done[key] ? Math.max(floor, done[key] - 6 * 3600e3) : floor; // a few hours back: games still running at the last sync
    const r = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(u)}?since=${Math.round(since)}&opening=true&accuracy=true&clocks=false&evals=false`, { headers: { Accept: "application/x-ndjson" } });
    if (!r.ok) throw new Error(t("Lichess answered with error {n}", { n: r.status }));
    const rd = r.body.getReader(), dec = new TextDecoder();
    let buf = "", n = 0, newest = done[key] || 0;
    const take = (line) => {
      if (!line.trim()) return;
      const g = JSON.parse(line), c = compactLi(g, u);
      if (c) HIST[c.id] = c;
      newest = Math.max(newest, g.lastMoveAt || g.createdAt || 0);
      if (++n % 50 === 0) setSync(t("Loading Lichess games ({n}) …", { n }));
    };
    for (;;) {
      const { value, done: end } = await rd.read();
      if (end) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n"); buf = lines.pop();
      lines.forEach(take);
    }
    take(buf);
    done[key] = newest || Date.now();
  }
  function setSync(t) { $("#syncStatus").textContent = t; }
  function renderAccountMenu() { asReal(renderAccountMenuNow); }
  function renderAccountMenuNow() {
    const m = $("#accMenu"); if (!m) return;
    const u = user(), p = PROFILE && lc(PROFILE.username) === lc(u) ? PROFILE.player || {} : {};
    const others = accountList().filter((n) => lc(n) !== lc(u));
    m.innerHTML = `<div class="acc-cur">${p.avatar || (ACCOUNT && lc(ACCOUNT.username) === lc(u) && ACCOUNT.avatar) ? `<img src="${esc(p.avatar || ACCOUNT.avatar)}" alt="">` : `<span class="av">${esc((u || "?")[0].toUpperCase())}</span>`}<div><b>${esc(u || t("Not connected"))}</b><small>${u ? (ACCOUNT && lc(ACCOUNT.username) === lc(u) ? t("Signed in on chess.com") : t("Added manually")) : ""}</small></div></div>
      ${u ? `<a class="mi" target="_blank" rel="noopener" href="https://www.chess.com/member/${esc(u)}">${t("Profile on chess.com")}</a><a class="mi" target="_blank" rel="noopener" href="https://www.chess.com/settings">${t("Profile settings on chess.com")}</a>` : ""}
      ${liUser() ? `<a class="mi" target="_blank" rel="noopener" href="https://lichess.org/@/${esc(liUser())}">${t("Lichess profile: {name}", { name: esc(liUser()) })}</a>` : `<a class="mi" href="#settings/account">${t("Connect Lichess")}</a>`}
      <a class="mi" href="#settings">${t("Rechess settings")}</a>
      <div class="mh">${t("Switch account")}</div>
      ${others.map((n) => `<div class="mi row"><button data-switch="${esc(n)}">${esc(n)}</button>${(SET.accounts || []).some((a) => lc(a) === lc(n)) ? `<button class="x" data-remove="${esc(n)}" aria-label="${t("Remove")}">×</button>` : ""}</div>`).join("") || `<div class="mi muted">${t("No other accounts")}</div>`}
      <form class="add" id="accAdd"><input type="text" id="accNew" placeholder="${t("Add chess.com username")}" autocomplete="off"><button class="btn sm primary">${t("Add")}</button></form>`;
    m.querySelectorAll("[data-switch]").forEach((b) => (b.onclick = () => { closeMenu(); switchAccount(b.dataset.switch); }));
    m.querySelectorAll("[data-remove]").forEach((b) => (b.onclick = async () => { SET.accounts = (SET.accounts || []).filter((a) => lc(a) !== lc(b.dataset.remove)); await saveSet(); renderAccountMenu(); }));
    m.querySelectorAll("a.mi").forEach((a) => (a.onclick = closeMenu));
    $("#accAdd").onsubmit = (e) => { e.preventDefault(); const v = $("#accNew").value.trim(); if (v) { closeMenu(); switchAccount(v); } };
  }
  const closeMenu = () => { const m = $("#accMenu"); if (m) m.hidden = true; $("#accChip").setAttribute("aria-expanded", "false"); };
  function updateChip() { asReal(updateChipNow); }
  function updateChipNow() {
    const u = user() || liUser();
    $("#accText").textContent = u ? u : t("Not connected");
    const av = (PROFILE && lc(PROFILE.username) === lc(u) && PROFILE.player && PROFILE.player.avatar) || (ACCOUNT && lc(ACCOUNT.username) === lc(u) && ACCOUNT.avatar) || "";
    const letter = esc((u || "?")[0].toUpperCase());
    $("#accAv").innerHTML = av ? `<img src="${esc(av)}" alt="">` : letter;
    const avImg = $("#accAv img"); if (avImg) avImg.addEventListener("error", () => { $("#accAv").textContent = (u || "?")[0].toUpperCase(); });
    renderAccountMenu();
    $("#accChip").title = !u ? t("Sign in on chess.com or enter your username in the settings") : both() ? `chess.com: ${user()} · Lichess: ${liUser()}` : !user() ? "Lichess" : ACCOUNT && ACCOUNT.username === u ? t("Detected automatically from chess.com") : t("Entered manually");
  }

  // ---------- Auswertung ----------
  // games of the connected accounts; with both connected, the source filter picks chess.com, Lichess or both
  const mineH = (g) => (isLi(g) ? !!liUser() && lc(g.u) === lc(liUser()) : !!user() && (!g.u || lc(g.u) === lc(user())));
  const srcOk = (g) => !both() || SET.source === "all" || (SET.source === "li") === isLi(g);
  const hist = () => Object.values(HIST).filter((g) => mineH(g) && srcOk(g)).sort((a, b) => b.t - a.t);
  const showChess = () => !!user() && (!both() || SET.source !== "li"), showLi = () => !!liUser() && (!both() || SET.source !== "cc");
  // the games of the period: the filter above, or a widget's own period ("30" days, "all", "g20" = the last 20 games)
  function filtered(p) {
    p = p || filt.period;
    const L = hist().filter((g) => (filt.mode === "all" || g.tc === filt.mode) && g.r === "chess");
    if (/^g\d+$/.test(p)) return L.slice(0, +p.slice(1));
    const now = Date.now() / 1000, days = p === "all" ? 1e9 : +p;
    return L.filter((g) => now - g.t <= days * 86400);
  }
  // Genauigkeit: bevorzugt der Wert von chess.com, sonst lokale Analyse
  function localOf(id) {
    const g = GAMES[id];
    if (!g || !g.acc) return null;
    const c = sideOf(g);
    return c ? g.acc[c] : null;
  }
  const accOf = (h) => (h.acc && h.acc[0] != null ? h.acc[0] : localOf(h.id));

  // ---------- Charts (reines SVG) ----------
  function lineChart(values, { w = 640, h = 190, fmt = (v) => Math.round(v), step = 10, color = "#8f9bff", avgLine = false } = {}) {
    if (values.length < 2) return `<p class="muted">${t("Not enough data for a trend.")}</p>`;
    if (values.length > 160) { const k = Math.ceil(values.length / 160); values = values.filter((_, i) => i % k === 0 || i === values.length - 1); }
    const pad = { l: 38, r: 10, t: 10, b: 14 };
    const lo = Math.min(...values), hi = Math.max(...values);
    const min = Math.floor((lo - step * 0.3) / step) * step, max = Math.max(Math.ceil((hi + step * 0.3) / step) * step, min + step);
    const X = (i) => pad.l + (i / (values.length - 1)) * (w - pad.l - pad.r);
    const Y = (v) => pad.t + (1 - (v - min) / (max - min)) * (h - pad.t - pad.b);
    const line = values.map((v, i) => `${X(i)},${Y(v)}`).join(" ");
    const grid = [min, (min + max) / 2, max].map((v) => `<line x1="${pad.l}" x2="${w - pad.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#262c39"/><text x="4" y="${Y(v) + 3}">${fmt(v)}</text>`).join("");
    const dots = values.length <= 40 ? values.map((v, i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="3.5" fill="#161a22" stroke="${color}" stroke-width="2"><title>${fmt(v)}</title></circle>`).join("") : "";
    const av = avgLine ? avg(values) : null;
    const id = "g" + Math.random().toString(36).slice(2, 7);
    return `<svg viewBox="0 0 ${w} ${h}" width="100%"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".32"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
      ${grid}${av != null ? `<line x1="${pad.l}" x2="${w - pad.r}" y1="${Y(av)}" y2="${Y(av)}" stroke="#8d96a8" stroke-dasharray="4 4"/>` : ""}
      <polygon points="${pad.l},${h - pad.b} ${line} ${w - pad.r},${h - pad.b}" fill="url(#${id})"/><polyline pathLength="1" points="${line}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round"/>${dots}</svg>`;
  }
  function donut(parts, size = 130) {
    const tot = parts.reduce((s, p) => s + p.v, 0), r = 48, C = 2 * Math.PI * r;
    let off = 0;
    const arcs = parts.map((p) => {
      const len = tot ? (p.v / tot) * C : 0;
      const s = `<circle r="${r}" cx="60" cy="60" fill="none" stroke="${p.c}" stroke-width="16" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 60 60)"/>`;
      off += len; return s;
    }).join("");
    return `<svg viewBox="0 0 120 120" width="${size}" height="${size}"><circle r="${r}" cx="60" cy="60" fill="none" stroke="#262c39" stroke-width="16"/>${arcs}<text x="60" y="65" text-anchor="middle" style="fill:#fff;font-size:20px;font-weight:800">${tot}</text></svg>`;
  }
  function spark(graph, w = 110, h = 26) {
    if (!graph || graph.length < 2) return "";
    const pts = graph.map((v, i) => `${(i / (graph.length - 1)) * w},${h - (v / 100) * h}`).join(" ");
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="4" fill="#2a3040"/><polygon points="0,${h} ${pts} ${w},${h}" fill="#e8e6e3"/></svg>`;
  }
  function heatmap(list, weeks = 26) {
    const cell = weeks > 30 ? 9 : 13, gap = weeks > 30 ? 2 : 3;
    const byDay = {};
    list.forEach((g) => { const d = new Date(g.t * 1000).toDateString(); byDay[d] = (byDay[d] || 0) + 1; });
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const dow = (today.getDay() + 6) % 7; // Montag = 0
    const start = new Date(today); start.setDate(today.getDate() - dow - (weeks - 1) * 7);
    const max = Math.max(1, ...Object.values(byDay));
    let s = "";
    for (let w = 0; w < weeks; w++) for (let d = 0; d < 7; d++) {
      const day = new Date(start); day.setDate(start.getDate() + w * 7 + d);
      if (day > today) continue;
      const n = byDay[day.toDateString()] || 0;
      const a = n ? 0.25 + 0.75 * (n / max) : 0;
      s += `<rect x="${w * (cell + gap) + 24}" y="${d * (cell + gap)}" width="${cell}" height="${cell}" rx="3" fill="${n ? `rgba(108,123,255,${a})` : "#1d222c"}"><title>${day.toLocaleDateString(KB_I18N.locale())}: ${t(n === 1 ? "{n} game" : "{n} games", { n })}</title></rect>`;
    }
    const lbl = [t("Mon"), t("Wed"), t("Fri")].map((lb, i) => `<text x="0" y="${i * 2 * (cell + gap) + 11}">${lb}</text>`).join("");
    return `<svg viewBox="0 0 ${weeks * (cell + gap) + 24} ${7 * (cell + gap)}" width="100%">${lbl}${s}</svg>`;
  }
  function bars(items, { color = "#8f9bff", max = 100, suffix = "%" } = {}) {
    return `<div class="bars">${items.map((it) => `<div class="bar"><div class="track"><div class="bar-fill" style="height:${it.v == null ? 0 : Math.max(2, (it.v / max) * 100)}%;background:${it.c || color}" title="${esc(it.title || "")}"></div></div><b>${it.v == null ? "–" : it.v}${it.v == null ? "" : suffix}</b><small>${it.lh || esc(it.l)}</small></div>`).join("")}</div>`;
  }

  // ---------- Übersicht ----------
  function viewOverview() {
    const u = anyUser();
    if (!u) return noAccount();
    if (!PROFILE && !LIPROFILE && !Object.keys(HIST).length) {
      return `<div class="card empty"><div class="big">⟳</div><h2>${t("Loading data for {u} …", { u: esc(u) })}</h2><p>${user() ? t("The statistics are fetched from chess.com. The first time this takes a moment.") : t("The statistics are fetched from Lichess. The first time this takes a moment.")}</p></div>`;
    }
    const W = buildWidgets();
    const order = widgetOrder();
    // while customising, every widget is shown in its place: the hidden ones greyed out with "Show", so you see what you add
    const body = order.map((w, i) => {
      const html = W[w.id] && W[w.id].html;
      if (!customizing) return w.on && html ? `<section class="w${isWide(w) ? " full" : ""}" data-wid="${w.id}">${html}</section>` : "";
      const d = WMAP[w.id];
      const inner = html || `<div class="card w-ph"><h2>${t(d.name)}</h2><p class="muted">${t(d.desc)}</p><p class="muted">${t("Nothing to show here yet.")}</p></div>`;
      return `<section class="w editing${isWide(w) ? " full" : ""}${w.on ? "" : " off"}" data-wid="${w.id}" data-wdrag="${w.id}">
        <div class="w-edit">${editBar(w, i, order.length)}</div><div class="w-body">${inner}</div></section>`;
    }).join("");
    return `${newsCard()}${filterBar()}${customizer(order)}<div class="wgrid${customizing ? " editing" : ""}">${body || `<div class="card empty full"><p>${t("All sections are hidden. Use “Customise” to turn them back on.")}</p></div>`}</div>`;
  }
  function buildWidgets() {
    const W = { latest: { html: latestCard() }, favs: { html: favCard() }, profile: { html: profileCard() }, rating: { html: ratingCards() }, goal: { html: goalCard() }, daily: { html: dailyCard() }, ...statsBlock(), ...extraBlock(), ...analysisBlock() };
    return ownPeriod(W, Object.keys(WOPTS));
  }
  // What is new in 2.0, for those who used Rechess before (new users get the tour). It stays until it is closed with ✕,
  // so every new feature can be tried in turn; the ones looked at get a tick (SET.newsSeen). Kept in the settings,
  // so it goes along with the sync.
  const NEWS = "2.0";
  function newsCard() {
    if (REAL || customizing || SET.news === NEWS || !SET.tourDone) return "";
    const items = [
      ["sync", t("Sync between devices"), t("Your settings on every computer and browser, encrypted on your device.")],
      ["custom", t("An overview you shape"), t("Drag widgets where you want them, give each its own period and settings.")],
      ["favs", t("Favourite games"), t("Star a game to find it again in a click.")],
      ["file", t("Settings as a file"), t("Export everything and import it anywhere.")],
    ];
    return `<section class="card news" aria-labelledby="newsH"><div class="news-num" aria-hidden="true">2.0</div>
      <div class="news-copy"><small class="muted">${t("New in Rechess")}</small><h2 id="newsH">${t("Your Rechess, the same everywhere.")}</h2>
      <ul class="news-list">${items.map(([k, h, p]) => { const seen = Array.isArray(SET.newsSeen) && SET.newsSeen.includes(k); return `<li class="${seen ? "seen" : ""}"><button data-news="${k}"><b>${h}${seen ? ` <span class="news-tick" aria-label="${t("looked at")}">✓</span>` : ""}</b><span>${p}</span></button></li>`; }).join("")}</ul></div>
      <button class="news-x" data-news="close" aria-label="${t("Close")}" title="${t("Close")}">✕</button></section>`;
  }
  function bindNews() {
    document.querySelectorAll("[data-news]").forEach((b) => (b.onclick = () => {
      const k = b.dataset.news;
      if (k === "close") SET.news = NEWS; // only ✕ closes the card for good
      else SET.newsSeen = [...new Set([...(Array.isArray(SET.newsSeen) ? SET.newsSeen : []), k])].slice(0, 10);
      saveSet();
      if (k === "sync") location.hash = "#settings/sync";
      else if (k === "favs") location.hash = "#games/favs";
      else if (k === "file") location.hash = "#settings/sync";
      else if (k === "custom") { customizing = true; route(); scrollTo(0, 0); }
      else { const c = b.closest(".news"); if (c) { if (REDUCED) c.remove(); else c.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-6px)" }], { duration: 180 }).finished.then(() => c.remove(), () => c.remove()); } }
    }));
  }
  const dailyCard = () => `<div class="card"><h2>${t("Daily puzzle")}</h2>${TRAINING.dailyTile()}</div>`;
  // The newest game with a one-click analysis button
  function latestCard() {
    const g = hist().slice().sort((a, b) => b.t - a.t)[0];
    if (!g) return "";
    const done = !!GAMES[g.id], res = { w: t("Win"), l: t("Loss"), d: t("Draw") }[g.res];
    return `<div class="card latest"><div><small class="muted">${t("Your latest game")}</small>
      <div class="latest-main"><span class="pill ${g.res}">${res}</span><b>${t("vs {opp}", { opp: esc(g.opp) })}</b> <span class="muted">(${g.oR || "?"})</span></div>
      <div class="muted">${new Date(g.t * 1000).toLocaleString(KB_I18N.locale(), { dateStyle: "medium", timeStyle: "short" })} · ${MODES[g.tc] || g.tc} · ${g.c === "w" ? t("White") : t("Black")}</div></div>
      ${isLi(g) && !window.KB_WEB ? `<a class="btn primary" target="_blank" rel="noopener" href="${glink(g)}">${t("Open on Lichess")} ↗</a>` : `<a class="btn primary" ${TARGET} href="${glink(g)}">${done ? t("View analysis") : t("Analyse now")}</a>`}</div>`;
  }
  // ---------- Favourites: games marked with a star, kept in the settings (so they go along in a settings export) ----------
  const favs = () => (SET.favs && typeof SET.favs === "object" ? SET.favs : {});
  const isFav = (id) => !!favs()[id];
  function toggleFav(id) {
    const f = { ...favs() };
    if (f[id]) delete f[id]; else f[id] = Date.now();
    SET.favs = f; saveSet();
    return !!f[id];
  }
  const favBtn = (g) => (REAL ? "" : `<button class="fav${isFav(g.id) ? " on" : ""}" data-fav="${esc(g.id)}" aria-pressed="${isFav(g.id)}" title="${esc(isFav(g.id) ? t("Remove from favourites") : t("Mark as favourite"))}" aria-label="${esc(t("Favourite"))}">${isFav(g.id) ? "★" : "☆"}</button>`);
  // a star clicked anywhere: the other stars of that game follow, and lists of favourites are drawn again
  function bindFavs(root, redraw) {
    (root || document).querySelectorAll("[data-fav]").forEach((b) => (b.onclick = (e) => {
      e.preventDefault(); e.stopPropagation();
      const on = toggleFav(b.dataset.fav);
      document.querySelectorAll(`[data-fav="${CSS.escape(b.dataset.fav)}"]`).forEach((x) => {
        x.classList.toggle("on", on); x.textContent = on ? "★" : "☆"; x.setAttribute("aria-pressed", String(on));
        x.title = on ? t("Remove from favourites") : t("Mark as favourite");
      });
      toast(on ? t("Added to favourites") : t("Removed from favourites"));
      if (redraw) redraw();
    }));
  }
  function favCard() {
    const F = favs(), L = hist().filter((g) => F[g.id]).sort((a, b) => F[b.id] - F[a.id]);
    if (!L.length) return "";
    const res = { w: t("Win"), l: t("Loss"), d: t("Draw") };
    const n = wopt("favs").n;
    return `<div class="card"><h2>${t("Favourite games")}</h2><ul class="fav-list">${L.slice(0, n).map((g) => `<li>${favBtn(g)}
      <a ${TARGET} href="${glink(g)}"><span class="pill ${g.res}">${res[g.res]}</span> <b>${esc(g.opp)}</b> <span class="muted">(${g.oR || "?"}) · ${new Date(g.t * 1000).toLocaleDateString(KB_I18N.locale())} · ${MODES[g.tc] || g.tc}</span></a></li>`).join("")}</ul>
      ${L.length > n ? `<a class="btn sm" href="#games/favs">${t("All {n} favourites", { n: L.length })}</a>` : ""}</div>`;
  }
  function noAccount() {
    return `<div class="card empty"><div class="big">♟️</div><h2>${t("Connect your account")}</h2>
      <p>${t("Open chess.com and sign in – Rechess detects your username automatically. Or enter it here:")}</p>
      <div style="display:flex;gap:8px;justify-content:center;margin-top:12px"><input type="text" id="manualUser" placeholder="${t("chess.com username")}"><button class="btn primary" id="manualBtn">${t("Connect")}</button></div>
      <p style="margin-top:18px">${t("Playing on Lichess? Enter your Lichess name instead, or both:")}</p><p class="muted">${t("Play on Take Take Take? Your games there are played on Lichess: enter your Lichess name, or paste the link to your Take Take Take profile.")}</p>
      <div style="display:flex;gap:8px;justify-content:center;margin-top:12px"><input type="text" id="manualLi" placeholder="${t("Lichess username")}"><button class="btn" id="manualLiBtn">${t("Connect")}</button></div></div>`;
  }
  function profileCard() {
    return (showChess() ? chessProfileCard() : "") + (showLi() ? liProfileCard() : "");
  }
  function liProfileCard() {
    if (!LIPROFILE) return "";
    const since = LIPROFILE.createdAt ? new Date(LIPROFILE.createdAt).toLocaleDateString(KB_I18N.locale(), { month: "long", year: "numeric" }) : "";
    return `<div class="card profile"><span class="li-mark" aria-hidden="true">♞</span>
      <div><h2 style="margin:0;font-size:20px">${LIPROFILE.title ? `<span class="title-badge">${esc(LIPROFILE.title)}</span> ` : ""}${esc(LIPROFILE.username)} <span class="src-tag">Lichess</span></h2>
      <div class="muted">${since ? t("Member since {date}", { date: since }) : ""}${LIPROFILE.count && LIPROFILE.count.all != null ? " · " + t("{n} games", { n: LIPROFILE.count.all }) : ""}</div></div>
      <a class="btn sm" style="margin-left:auto" target="_blank" rel="noopener" href="https://lichess.org/@/${esc(LIPROFILE.username)}">${t("Profile")} ↗</a></div>`;
  }
  function chessProfileCard() {
    if (!PROFILE) return "";
    const p = PROFILE.player || {};
    const joined = p.joined ? new Date(p.joined * 1000).toLocaleDateString(KB_I18N.locale(), { month: "long", year: "numeric" }) : "";
    return `<div class="card profile"><img src="${esc(p.avatar || (ACCOUNT && ACCOUNT.avatar) || "")}" alt="">
      <div><h2 style="margin:0;font-size:20px">${p.title ? `<span class="title-badge">${esc(p.title)}</span> ` : ""}${esc(PROFILE.username)}${both() ? ` <span class="src-tag">chess.com</span>` : ""}</h2>
      <div class="muted">${p.name ? esc(p.name) + " · " : ""}${joined ? t("Member since {date}", { date: joined }) : ""}${p.followers != null ? " · " + t("{n} followers", { n: p.followers }) : ""}</div></div>
      <a class="btn sm" style="margin-left:auto" target="_blank" rel="noopener" href="https://www.chess.com/member/${esc(PROFILE.username)}">${t("Profile")} ↗</a></div>`;
  }
  function filterBar() {
    const sel = (id, opts, cur) => `<select id="${id}">${opts.map(([v, l]) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`).join("")}</select>`;
    return `<div class="filters"><span class="muted">${t("Period")}</span>${sel("fPeriod", [["30", t("30 days")], ["90", t("90 days")], ["365", t("12 months")], ["all", t("All time")]], filt.period)}
      <span class="muted">${t("Mode")}</span>${sel("fMode", [["all", t("All")], ...Object.entries(MODES)], filt.mode)}
      ${both() ? `<span class="muted">${t("Source")}</span>${sel("fSrc", [["all", t("chess.com + Lichess")], ["cc", "chess.com"], ["li", "Lichess"]], SET.source)}` : ""}
      <span class="muted" style="margin-left:auto">${t("{n} games in history", { n: hist().length })}</span>${REAL ? "" : `<button class="btn sm" id="custBtn">${t("Customise")}</button>`}</div>`;
  }
  function ratingCards() {
    const st = (PROFILE && PROFILE.stats) || {};
    const cutoff = Date.now() / 1000 - (filt.period === "all" ? 1e9 : +filt.period) * 86400;
    // one card per mode: the current rating, its change in the period (from the history), best rating and games
    const card = (name, rating, li, k, best, rec) => {
      const inP = Object.values(HIST).filter((g) => mineH(g) && isLi(g) === li && g.tc === k && g.r === "chess" && g.t >= cutoff).sort((a, b) => a.t - b.t);
      const delta = inP.length > 1 ? inP[inP.length - 1].me - inP[0].me : null;
      const tot = rec ? (rec.win || 0) + (rec.loss || 0) + (rec.draw || 0) : 0;
      return `<div class="card rate"><div class="lbl">${name}${both() && SET.source === "all" ? ` <span class="src-tag">${li ? "Lichess" : "chess.com"}</span>` : ""}</div><div class="val">${rating}</div>
        <div class="sub ${delta > 0 ? "up" : delta < 0 ? "down" : ""}">${delta == null ? "&nbsp;" : (delta > 0 ? "▲ +" : delta < 0 ? "▼ " : "") + delta + " " + t("in this period")}</div>
        <div class="sub">${best != null ? t("Best {r} · {n} games", { r: best || "–", n: tot }) : t(tot === 1 ? "{n} game" : "{n} games", { n: tot })}</div>
        ${tot ? `<div class="stack" style="margin-top:8px;height:8px"><div style="width:${pct(rec.win, tot)}%;background:#5fd39a"></div><div style="width:${pct(rec.draw, tot)}%;background:#8d96a8"></div><div style="width:${pct(rec.loss, tot)}%;background:#ff6b6b"></div></div>` : ""}</div>`;
    };
    let cards = showChess() ? Object.entries(MODES).map(([k, name]) => {
      const s = st["chess_" + k];
      return s && s.last ? card(name, s.last.rating, false, k, s.best ? s.best.rating : 0, s.record || {}) : "";
    }).join("") : "";
    if (showLi() && LIPROFILE) {
      // Lichess gives no win/loss record per mode: the counts come from the loaded history
      cards += [["bullet", "bullet"], ["blitz", "blitz"], ["rapid", "rapid"], ["classical", "classical"], ["correspondence", "daily"]].map(([pk, k]) => {
        const pf = LIPROFILE.perfs[pk];
        if (!pf || !pf.games || pf.prov) return "";
        const L = Object.values(HIST).filter((g) => mineH(g) && isLi(g) && g.tc === k && g.r === "chess");
        const rec = { win: L.filter((g) => g.res === "w").length, draw: L.filter((g) => g.res === "d").length, loss: L.filter((g) => g.res === "l").length };
        return card(MODES[k] || k, pf.rating, true, k, null, rec);
      }).join("");
    }
    const tac = showChess() && st.tactics && st.tactics.highest, pr = showChess() && st.puzzle_rush && st.puzzle_rush.best;
    const extra = (tac || pr) ? `<div class="card rate"><div class="lbl">${t("Puzzles")}</div><div class="val">${tac ? tac.rating : "–"}</div><div class="sub">${t("Best tactics rating")}</div><div class="sub">${pr ? t("Puzzle Rush best: {n}", { n: pr.score }) : "&nbsp;"}</div></div>` : "";
    return cards || extra ? `<div class="grid kpis">${cards}${extra}</div>` : "";
  }
  function statsBlock(list = filtered()) {
    if (!list.length) return { kpis: { full: 1, html: `<div class="card empty"><p>${filt.mode === "all" ? t("No games in this period.") : t("No games in this period / mode.")}</p></div>` } };
    const W = list.filter((g) => g.res === "w").length, D = list.filter((g) => g.res === "d").length, L = list.filter((g) => g.res === "l").length;
    const asW = list.filter((g) => g.c === "w"), asB = list.filter((g) => g.c === "b");
    const accs = list.map(accOf).filter((v) => v != null);
    const modeCounts = {}; list.forEach((g) => (modeCounts[g.tc] = (modeCounts[g.tc] || 0) + 1));
    const tm = wopt("trend").mode, main = filt.mode !== "all" ? filt.mode : tm && modeCounts[tm] ? tm : Object.entries(modeCounts).sort((a, b) => b[1] - a[1])[0][0];
    // ratings of chess.com and Lichess are not comparable: the curve follows the source with more games in this mode
    const inMode = list.filter((g) => g.tc === main), liMain = inMode.filter(isLi).length * 2 > inMode.length;
    const series = inMode.filter((g) => isLi(g) === liMain).reverse().map((g) => g.me);
    // Wochentage
    const wd = Array.from({ length: 7 }, () => ({ n: 0, w: 0 }));
    list.forEach((g) => { const d = (new Date(g.t * 1000).getDay() + 6) % 7; wd[d].n++; if (g.res === "w") wd[d].w++; });
    const wdItems = [t("Mon"), t("Tue"), t("Wed"), t("Thu"), t("Fri"), t("Sat"), t("Sun")].map((l, i) => ({ l, v: wd[i].n ? pct(wd[i].w, wd[i].n) : null, title: t("{n} games", { n: wd[i].n }) }));
    // Abschlüsse
    const wins = {}, losses = {};
    list.forEach((g) => { if (g.res === "w") wins[g.how] = (wins[g.how] || 0) + 1; else if (g.res === "l") losses[g.how] = (losses[g.how] || 0) + 1; });
    const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const termList = (o, n) => (top(o).map(([k, v]) => `<li><b>${HOW[k] || esc(k)}</b> ${v} <span class="muted">(${pct(v, n)}%)</span></li>`).join("") || `<li class="muted">–</li>`);
    // Eröffnungen
    const oo = wopt("openings"), ops = {};
    list.filter((g) => oo.color === "all" || g.c === oo.color).forEach((g) => { const o = (ops[g.op] = ops[g.op] || { n: 0, w: 0, d: 0, acc: [] }); o.n++; if (g.res === "w") o.w++; if (g.res === "d") o.d++; const a = accOf(g); if (a != null) o.acc.push(a); });
    // by win rate or accuracy: openings played at least twice (or once, if there are not enough), ties by games
    const opList = Object.entries(ops), many = opList.filter(([, o]) => o.n >= 2).length >= Math.min(3, opList.length) ? opList.filter(([, o]) => o.n >= 2) : opList;
    const opKey = { n: (o) => o.n, win: (o) => o.w / o.n, acc: (o) => (o.acc.length ? avg(o.acc) : -1) }[oo.sort] || ((o) => o.n);
    const opRows = (oo.sort === "n" ? opList : many).sort((a, b) => opKey(b[1]) - opKey(a[1]) || b[1].n - a[1].n).slice(0, oo.n).map(([k, o]) => `<tr><td>${esc(k && k !== "Unbekannt" ? k : t("Unknown"))}</td><td class="n">${o.n}</td><td class="n"><div class="mini-bar"><i style="width:${pct(o.w, o.n)}%"></i></div></td><td class="n"><b>${pct(o.w, o.n)}%</b></td>${oo.sort === "acc" ? `<td class="n">${f1(o.acc.length ? avg(o.acc) : null)}</td>` : ""}</tr>`).join("");
    const longGames = avg(list.map((g) => g.mv).filter(Boolean));
    return {
      kpis: { full: 1, html: `<div class="grid kpis" style="margin:0">
      <div class="card kpi"><div class="lbl">${t("Games")}</div><div class="val">${list.length}</div><div class="sub">${t("{w} wins · {d} draws · {l} losses", { w: W, d: D, l: L })}</div></div>
      <div class="card kpi"><div class="lbl">${t("Win rate")}</div><div class="val">${pct(W, list.length)}%</div><div class="sub">${t("White {w}% · Black {b}%", { w: pct(asW.filter((g) => g.res === "w").length, asW.length), b: pct(asB.filter((g) => g.res === "w").length, asB.length) })}</div></div>
      <div class="card kpi"><div class="lbl">${t("Avg. accuracy")}</div><div class="val">${f1(avg(accs))}</div><div class="sub">${t("from {n} reviewed games", { n: accs.length })}</div></div>
      <div class="card kpi"><div class="lbl">${t("Avg. game length")}</div><div class="val">${longGames ? Math.round(longGames) : "–"}</div><div class="sub">${t("moves per game")}</div></div></div>` },
      trend: { html: `<div class="card"><h2>${t("Rating · {mode}", { mode: MODES[main] || main })}${both() ? ` <span class="src-tag">${liMain ? "Lichess" : "chess.com"}</span>` : ""}</h2>${lineChart(series, { step: 25, color: "#8f9bff", fmt: (v) => Math.round(v) })}</div>` },
      results: { html: `<div class="card"><h2>${t("Results")}</h2><div class="donutwrap">${donut([{ v: W, c: "#5fd39a" }, { v: D, c: "#8d96a8" }, { v: L, c: "#ff6b6b" }])}
        <div class="legend" style="flex-direction:column;margin:0"><span><i style="background:#5fd39a"></i>${t("Wins {n}", { n: W })}</span><span><i style="background:#8d96a8"></i>${t("Draws {n}", { n: D })}</span><span><i style="background:#ff6b6b"></i>${t("Losses {n}", { n: L })}</span></div></div></div>` },
      heat: { html: `<div class="card"><h2>${t("Activity over the last {n} weeks", { n: wopt("heat").weeks })}</h2>${heatmap(hist().filter((g) => g.r === "chess"), wopt("heat").weeks)}</div>` },
      weekday: { html: `<div class="card"><h2>${t("Win rate by weekday")}</h2>${bars(wdItems, { color: "#8f9bff" })}</div>` },
      openings: { html: `<div class="card"><h2>${{ win: t("Openings by win rate"), acc: t("Openings by accuracy") }[oo.sort] || t("Most played openings")}${oo.color !== "all" ? " · " + (oo.color === "w" ? t("White") : t("Black")) : ""}</h2><table><thead><tr><th>${t("Opening")}</th><th class="n">${t("Games")}</th><th></th><th class="n">${t("Wins")}</th>${oo.sort === "acc" ? `<th class="n">${t("Accuracy")}</th>` : ""}</tr></thead><tbody>${opRows || `<tr><td class="muted" colspan="5">–</td></tr>`}</tbody></table></div>` },
      endings: { html: `<div class="card"><h2>${t("How games end")}</h2><div class="two"><div><h3 class="up">${t("Wins by")}</h3><ul class="plain">${termList(wins, W)}</ul></div><div><h3 class="down">${t("Losses by")}</h3><ul class="plain">${termList(losses, L)}</ul></div></div></div>` },
    };
  }

  // ---------- Anpassbare Übersicht: Widgets ----------
  // full: always the whole width; wide: wide by default; off: hidden until turned on
  // the order, on/off and width a new overview starts with (and "Reset" goes back to)
  const WIDGETS = [
    { id: "latest", name: "Latest game", desc: "Your newest game with a button to analyse it.", full: 1 },
    { id: "rating", name: "Ratings", desc: "Current rating per mode, its change and your record.", full: 1 },
    { id: "kpis", name: "Key figures", desc: "Games, win rate, accuracy and game length.", full: 1 },
    { id: "daily", name: "Daily puzzle", desc: "Today's puzzle from the training." },
    { id: "goal", name: "Rating goal", desc: "Set a target rating and follow your progress." },
    { id: "form", name: "Recent form", desc: "Your last ten games at a glance and your streaks." },
    { id: "trend", name: "Rating history", desc: "How your rating developed in the period." },
    { id: "opponents", name: "Stronger and weaker opponents", desc: "How you score against higher and lower rated players." },
    { id: "accTrend", name: "Accuracy trend", desc: "The accuracy of your reviewed games over time." },
    { id: "heat", name: "Activity", desc: "On which days you played." },
    { id: "quality", name: "Move quality", desc: "The labels of your moves in reviewed games." },
    { id: "results", name: "Results", desc: "Wins, draws and losses as a ring.", off: 1 },
    { id: "favs", name: "Favourite games", desc: "The games you marked with a star, one click away.", off: 1 },
    { id: "weekday", name: "Weekdays", desc: "Your win rate per weekday.", off: 1 },
    { id: "hours", name: "Time of day", desc: "Your win rate at night, in the morning, afternoon and evening.", off: 1 },
    { id: "colors", name: "White and Black", desc: "Results and favourite openings per colour.", off: 1 },
    { id: "rivals", name: "Frequent opponents", desc: "The players you meet most often and your score against them.", off: 1 },
    { id: "bestWins", name: "Best wins", desc: "Your wins against the highest rated opponents.", off: 1 },
    { id: "length", name: "Game length", desc: "Your win rate in short and long games.", off: 1 },
    { id: "openings", name: "Openings", desc: "Your most played openings and how they go." },
    { id: "endings", name: "How games end", desc: "Checkmate, resignation, time – how you win and lose." },
    { id: "profile", name: "Profile", desc: "Your chess.com and Lichess profile.", full: 1 },
  ];
  const WMAP = Object.fromEntries(WIDGETS.map((w) => [w.id, w]));
  // Settings of single widgets: [key, label, choices [value, label], default]. "period" is the widget's own period,
  // "" follows the filter above the overview.
  const PERIOD = () => ["period", t("Period"), [["", t("Like the filter above")], ["10", t("10 days")], ["30", t("30 days")], ["90", t("90 days")], ["365", t("12 months")], ["all", t("All time")], ["g20", t("Last {n} games", { n: 20 })], ["g50", t("Last {n} games", { n: 50 })], ["g100", t("Last {n} games", { n: 100 })]], ""];
  const NUM = (list, d) => ["n", t("Shown"), list.map((n) => [n, String(n)]), d];
  const WOPTS = {
    openings: () => [NUM([3, 5, 8, 10, 15], 8), ["sort", t("Sort by"), [["n", t("Most played")], ["win", t("Win rate")], ["acc", t("Accuracy")]], "n"], ["color", t("Colour"), [["all", t("Both")], ["w", t("White")], ["b", t("Black")]], "all"], PERIOD()],
    bestWins: () => [["by", t("Sort by"), [["oR", t("Opponent rating")], ["acc", t("Accuracy")], ["gap", t("Rating gap")]], "oR"], NUM([3, 5, 8, 10], 5), PERIOD()],
    accTrend: () => [PERIOD()],
    rivals: () => [NUM([4, 6, 10, 15], 6), ["sort", t("Sort by"), [["n", t("Games")], ["score", t("Score")]], "n"], PERIOD()],
    form: () => [NUM([5, 10, 15, 20], 10)],
    heat: () => [["weeks", t("Weeks"), [[13, "13"], [26, "26"], [52, "52"]], 26]],
    trend: () => [["mode", t("Mode"), [["", t("Most played")], ...Object.entries(MODES)], ""], PERIOD()],
    favs: () => [NUM([5, 8, 12, 20], 8)],
    opponents: () => [PERIOD()], results: () => [PERIOD()], weekday: () => [PERIOD()], hours: () => [PERIOD()],
    colors: () => [PERIOD()], length: () => [PERIOD()], endings: () => [PERIOD()], kpis: () => [PERIOD()],
  };
  function wopt(id) {
    const w = (Array.isArray(SET.widgets) ? SET.widgets : []).find((x) => x.id === id), o = (w && w.opt) || {}, out = {};
    (WOPTS[id] ? WOPTS[id]() : []).forEach(([k, , ch, d]) => { const v = o[k]; out[k] = v !== undefined && ch.some(([cv]) => String(cv) === String(v)) ? ch.find(([cv]) => String(cv) === String(v))[0] : d; });
    return out;
  }
  // the widgets with their own period are drawn from their own list of games, with a small label for the period
  function ownPeriod(W, ids) {
    ids.forEach((id) => {
      const p = wopt(id).period; if (!p) return;
      const list = filtered(p), b = list.length ? { ...statsBlock(list), ...extraBlock(list) } : {};
      const label = PERIOD()[2].find(([v]) => v === p)[1], tag = ` <span class="src-tag" title="${esc(t("Own period of this widget"))}">${esc(label)}</span>`;
      const html = b[id] && b[id].html;
      W[id] = { html: html ? (html.includes("</h2>") ? html.replace("</h2>", tag + "</h2>") : `<div class="w-tag">${tag}</div>${html}`) : `<div class="card"><h2>${t(WMAP[id].name)}${tag}</h2><p class="muted">${t("No games in this period.")}</p></div>` };
    });
    return W;
  }
  const isWide = (w) => !!WMAP[w.id].full || (w.size ? w.size === "wide" : !!WMAP[w.id].wide);
  let customizing = false, goalEditing = false;
  function widgetOrder() {
    const saved = Array.isArray(SET.widgets) ? SET.widgets : [];
    const out = saved.filter((w) => WMAP[w.id]);
    // a widget that is new since the order was saved goes to its usual place
    WIDGETS.forEach((d, i) => { if (!out.find((w) => w.id === d.id)) out.splice(Math.min(i, out.length), 0, { id: d.id, on: !d.off }); });
    return out;
  }
  // the buttons on a widget while customising
  function editBar(w, i, n) {
    const d = WMAP[w.id];
    const ctl = w.on
      ? `${d.full ? "" : `<button class="btn sm" data-wsize="${w.id}" title="${isWide(w) ? t("Make narrow") : t("Make wide")}">${isWide(w) ? t("Narrow") : t("Wide")}</button>`}<button class="btn sm w-x" data-whide="${w.id}" title="${t("Hide")}" aria-label="${t("Hide")}">✕</button>`
      : `<button class="btn sm primary" data-wshow="${w.id}">+ ${t("Show")}</button>`;
    const opt = WOPTS[w.id] && w.on ? `<button class="btn sm w-x" data-wopt="${w.id}" title="${t("Widget settings")}" aria-label="${t("Widget settings")}" aria-expanded="false">⚙</button>` : "";
    return `<span class="grip" aria-hidden="true">⠿</span><b>${t(d.name)}</b>${w.on ? "" : `<span class="w-off">${t("hidden")}</span>`}${opt}
      <span class="mv"><button class="icon" data-wmove="${w.id}:-1" ${i === 0 ? "disabled" : ""} aria-label="${t("Move up")}">↑</button><button class="icon" data-wmove="${w.id}:1" ${i === n - 1 ? "disabled" : ""} aria-label="${t("Move down")}">↓</button></span>${ctl}`;
  }
  // the bar above the widgets while customising; the widgets themselves carry their buttons
  function customizer(order) {
    if (!customizing) return "";
    const n = order.filter((w) => w.on).length;
    return `<div class="card custom cust-bar"><div class="custom-head"><div><h2>${t("Customise overview")}</h2><p>${t("Drag a widget to move it. Hidden widgets stay greyed out in their place: “Show” brings one back, “Hide” takes one away.")}</p></div>
      <div class="custom-btns"><span class="muted">${t("{n} of {m} shown", { n, m: order.length })}</span><button class="btn sm" id="custAll">${t("Show all")}</button><button class="btn sm danger" id="custReset">${t("Reset")}</button><button class="btn sm primary" id="custDone">${t("Done")}</button></div></div></div>`;
  }

  // ---------- Weitere Widgets ----------
  const RES_COL = { w: "#5fd39a", d: "#8d96a8", l: "#ff6b6b" };
  const score = (L) => (L.length ? Math.round(((L.filter((g) => g.res === "w").length + L.filter((g) => g.res === "d").length / 2) / L.length) * 100) : 0);
  const wdl = (L) => { const W = L.filter((g) => g.res === "w").length, D = L.filter((g) => g.res === "d").length; return { W, D, L: L.length - W - D }; };
  const wdlBar = (L) => { const r = wdl(L), n = L.length || 1; return `<div class="stack thin"><div style="width:${(r.W / n) * 100}%;background:${RES_COL.w}"></div><div style="width:${(r.D / n) * 100}%;background:${RES_COL.d}"></div><div style="width:${(r.L / n) * 100}%;background:${RES_COL.l}"></div></div>`; };
  const resWord = (r) => ({ w: t("Win"), l: t("Loss"), d: t("Draw") }[r]);
  const srcTag = (g) => (both() && SET.source === "all" ? ` <span class="src-tag">${isLi(g) ? "Lichess" : "chess.com"}</span>` : "");
  function extraBlock(list = filtered()) {
    if (!list.length) return {};
    const out = {};
    // Recent form: oldest of the last ten on the left
    const last = list.slice(0, wopt("form").n).reverse();
    let streak = 0; const sr = list[0].res; for (const g of list) { if (g.res !== sr) break; streak++; }
    let best = 0, run = 0; list.slice().reverse().forEach((g) => { run = g.res === "w" ? run + 1 : 0; best = Math.max(best, run); });
    const sw = { w: t(streak === 1 ? "{n} win in a row" : "{n} wins in a row", { n: streak }), l: t(streak === 1 ? "{n} loss in a row" : "{n} losses in a row", { n: streak }), d: t(streak === 1 ? "{n} draw in a row" : "{n} draws in a row", { n: streak }) }[sr];
    out.form = { html: `<div class="card"><h2>${t("Recent form")}</h2><div class="form-row">${last.map((g) => `<a class="fsq ${g.res}" ${TARGET} href="${glink(g)}" title="${esc(resWord(g.res) + " · " + t("vs {opp}", { opp: g.opp }) + " (" + (g.oR || "?") + ") · " + new Date(g.t * 1000).toLocaleDateString(KB_I18N.locale()))}">${{ w: t("W"), d: t("D"), l: t("L") }[g.res]}</a>`).join("")}</div>
      <div class="form-stats"><div><b class="${sr === "w" ? "up" : sr === "l" ? "down" : ""}">${sw}</b><small>${t("Current streak")}</small></div><div><b>${best}</b><small>${t("Longest winning streak in the period")}</small></div><div><b>${score(last)}%</b><small>${t("Score in the last {n} games", { n: last.length })}</small></div></div></div>` };
    // Opponents by rating difference
    const rated = list.filter((g) => g.me && g.oR);
    const grp = [[t("Weaker opponents"), t("100+ points below you"), (d) => d < -100], [t("Similar opponents"), t("within 100 points"), (d) => d >= -100 && d <= 100], [t("Stronger opponents"), t("100+ points above you"), (d) => d > 100]]
      .map(([l, sub, f]) => [l, sub, rated.filter((g) => f(g.oR - g.me))]);
    out.opponents = { html: `<div class="card"><h2>${t("Stronger and weaker opponents")}</h2>${rated.length ? `<div class="rows">${grp.map(([l, sub, L]) => `<div class="rrow"><div><b>${l}</b><small class="muted">${sub} · ${t(L.length === 1 ? "{n} game" : "{n} games", { n: L.length })}</small></div>${L.length ? `${wdlBar(L)}<b class="n">${score(L)}%</b>` : `<span class="muted">–</span><span></span>`}</div>`).join("")}</div><p class="note">${t("Percent = your score: a win counts 1, a draw ½.")}</p>` : `<p class="muted">${t("No rated games in this period.")}</p>`}</div>` };
    // Accuracy trend
    const accs = list.slice().reverse().map(accOf).filter((v) => v != null).slice(-60);
    out.accTrend = { html: `<div class="card"><h2>${t("Accuracy trend")}</h2>${lineChart(accs, { step: 5, color: "#26c2a3", fmt: (v) => Math.round(v), avgLine: true })}${accs.length < 2 ? `<p class="note">${t("Analyse a few games to see the trend.")}</p>` : ""}</div>` };
    // Time of day
    const slots = [[t("Night"), 0, 6], [t("Morning"), 6, 12], [t("Afternoon"), 12, 18], [t("Evening"), 18, 24]].map(([l, a, b]) => {
      const L = list.filter((g) => { const h = new Date(g.t * 1000).getHours(); return h >= a && h < b; });
      return { l, v: L.length ? pct(wdl(L).W, L.length) : null, title: t("{n} games", { n: L.length }) };
    });
    out.hours = { html: `<div class="card"><h2>${t("Win rate by time of day")}</h2>${bars(slots, { color: "#8f9bff" })}</div>` };
    // White and Black
    const col = (c) => {
      const L = list.filter((g) => g.c === c), ops = {};
      L.forEach((g) => { const o = (ops[g.op] = ops[g.op] || []); o.push(g); });
      const top = Object.entries(ops).filter(([k]) => k && k !== "Unbekannt").sort((a, b) => b[1].length - a[1].length).slice(0, 3);
      return `<div><h3>${c === "w" ? "♔ " + t("White") : "♚ " + t("Black")}</h3><div class="big-n">${pct(wdl(L).W, L.length)}%<small> ${t("wins")}</small></div>${wdlBar(L)}
        <small class="muted">${t("{w} wins · {d} draws · {l} losses", { w: wdl(L).W, d: wdl(L).D, l: wdl(L).L })}</small>
        <ul class="plain small">${top.map(([k, G]) => `<li><span>${esc(k)}</span><span class="muted">${G.length} · ${pct(wdl(G).W, G.length)}%</span></li>`).join("") || `<li class="muted">–</li>`}</ul></div>`;
    };
    out.colors = { html: `<div class="card"><h2>${t("White and Black")}</h2><div class="two">${col("w")}${col("b")}</div></div>` };
    // Frequent opponents
    const opp = {};
    list.forEach((g) => { const k = (isLi(g) ? "li:" : "cc:") + lc(g.opp); (opp[k] = opp[k] || []).push(g); });
    const ro = wopt("rivals"), riv = Object.values(opp).filter((L) => L.length >= 2).sort((a, b) => (ro.sort === "score" ? score(b) - score(a) : 0) || b.length - a.length).slice(0, ro.n);
    out.rivals = { html: `<div class="card"><h2>${t("Frequent opponents")}</h2>${riv.length ? `<table><thead><tr><th>${t("Opponent")}</th><th class="n">${t("Games")}</th><th class="n">${t("W / D / L")}</th><th class="n">${t("Score")}</th></tr></thead><tbody>${riv.map((L) => { const r = wdl(L); return `<tr><td><b>${plink(L[0])}</b>${srcTag(L[0])}</td><td class="n">${L.length}</td><td class="n">${r.W} / ${r.D} / ${r.L}</td><td class="n"><b>${score(L)}%</b></td></tr>`; }).join("")}</tbody></table>` : `<p class="muted">${t("You have not met anyone twice in this period.")}</p>`}</div>` };
    // Best wins
    const bo = wopt("bestWins"), bKey = { oR: (g) => g.oR, acc: (g) => accOf(g) ?? -1, gap: (g) => g.oR - (g.me || g.oR) }[bo.by] || ((g) => g.oR);
    const wins = list.filter((g) => g.res === "w" && g.oR && (bo.by !== "acc" || accOf(g) != null)).sort((a, b) => bKey(b) - bKey(a) || b.oR - a.oR).slice(0, bo.n);
    out.bestWins = { html: `<div class="card"><h2>${t("Best wins")}</h2>${wins.length ? `<ul class="plain wins">${wins.map((g) => `<li><a ${TARGET} href="${glink(g)}"><b class="or">${g.oR}</b><span><b>${esc(g.opp)}</b>${srcTag(g)}<small class="muted">${new Date(g.t * 1000).toLocaleDateString(KB_I18N.locale())} · ${MODES[g.tc] || g.tc} · ${g.c === "w" ? t("White") : t("Black")}${g.me ? " · " + t("you: {r}", { r: g.me }) : ""}${bo.by === "acc" ? " · " + t("accuracy {a}", { a: f1(accOf(g)) }) : bo.by === "gap" && g.me ? " · +" + (g.oR - g.me) : ""}</small></span></a></li>`).join("")}</ul>` : `<p class="muted">${bo.by === "acc" ? t("No reviewed wins in this period yet.") : t("No wins in this period yet.")}</p>`}</div>` };
    // Game length
    const lens = [[t("up to 25 moves"), 0, 25], [t("26–40"), 26, 40], [t("41–60"), 41, 60], [t("over 60"), 61, 1e9]].map(([l, a, b]) => {
      const L = list.filter((g) => g.mv && g.mv >= a && g.mv <= b);
      return { l, v: L.length ? pct(wdl(L).W, L.length) : null, title: t("{n} games", { n: L.length }) };
    });
    out.length = { html: `<div class="card"><h2>${t("Win rate by game length")}</h2>${bars(lens, { color: "#26c2a3" })}</div>` };
    return out;
  }

  // ---------- Wertungsziel ----------
  // every rating you have: chess.com per mode, Lichess per mode (no provisional ones)
  function ratingChoices() {
    const out = [], st = (PROFILE && PROFILE.stats) || {};
    if (user()) Object.entries(MODES).forEach(([k, name]) => { const s = st["chess_" + k]; if (s && s.last) out.push({ key: "cc:" + k, name: name + (liUser() ? " · chess.com" : ""), r: s.last.rating }); });
    if (liUser() && LIPROFILE) [["bullet", "bullet"], ["blitz", "blitz"], ["rapid", "rapid"], ["classical", "classical"], ["correspondence", "daily"]].forEach(([pk, k]) => { const pf = LIPROFILE.perfs && LIPROFILE.perfs[pk]; if (pf && pf.games && !pf.prov) out.push({ key: "li:" + k, name: (MODES[k] || k) + (user() ? " · Lichess" : ""), r: pf.rating }); });
    return out;
  }
  function goalCard() {
    const ch = ratingChoices(), g = SET.goal, cur = g && ch.find((c) => c.key === g.key);
    if (!ch.length) return "";
    if (!cur || goalEditing) {
      const pick = (cur || ch.slice().sort((a, b) => b.r - a.r)[0]);
      return `<div class="card goal"><h2>${t("Rating goal")}</h2><p>${t("Pick a mode and the rating you want to reach. Rechess shows how far you have come.")}</p>
        <div class="goal-form"><select id="goalKey">${ch.map((c) => `<option value="${c.key}" ${c.key === pick.key ? "selected" : ""}>${esc(c.name)} (${c.r})</option>`).join("")}</select>
        <input type="number" id="goalR" min="100" max="3500" step="25" value="${g && cur && goalEditing ? g.r : Math.ceil((pick.r + 100) / 50) * 50}" aria-label="${t("Target rating")}">
        <button class="btn primary sm" id="goalSet">${t("Set goal")}</button>${cur ? `<button class="btn sm" id="goalCancel">${t("Cancel")}</button>` : ""}</div></div>`;
    }
    const from = Math.min(g.from, g.r - 1), span = g.r - from, done = cur.r >= g.r;
    const p = Math.max(0, Math.min(1, (cur.r - from) / span));
    return `<div class="card goal"><h2>${t("Rating goal")} · ${esc(cur.name)}</h2>
      <div class="goal-nums"><b class="big-n">${cur.r}</b><span class="muted">→</span><b class="big-n target">${g.r}</b></div>
      <div class="goal-bar"><div style="width:${(p * 100).toFixed(1)}%"></div></div>
      <div class="goal-foot"><span class="${done ? "up" : ""}">${done ? t("Goal reached – time for a new one!") : t("{n} points to go", { n: g.r - cur.r })}</span><span class="muted">${t("Started at {r}", { r: g.from })}</span><button class="btn sm" id="goalEdit">${done ? t("New goal") : t("Change")}</button></div></div>`;
  }
  // ---------- Bewegung (nur Einstieg, respektiert „weniger Bewegung“) ----------
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function animate(v) {
    if (REDUCED) return;
    const root = $("#view-" + v);
    root.querySelectorAll(".w, .moment, .card.rate, .card.kpi").forEach((el, i) => { el.style.setProperty("--i", Math.min(i, 14)); el.classList.add("rise"); });
    root.querySelectorAll(".val, .range-val").forEach((el) => {
      const m = /^(\d+(?:\.\d+)?)(%?)$/.exec(el.textContent.trim());
      if (!m) return;
      const end = parseFloat(m[1]), dec = m[1].includes(".") ? 1 : 0, t0 = performance.now(), dur = 700;
      const step = (t) => {
        const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        el.textContent = (end * e).toFixed(dec) + m[2];
        if (k < 1) requestAnimationFrame(step); else el.textContent = m[1] + m[2];
      };
      requestAnimationFrame(step);
    });
  }
  function bindCustomize() {
    const cb = $("#custBtn"); if (cb) cb.onclick = () => { customizing = !customizing; route(); };
    // "Show all" and "Reset" draw the page again (keeping the scroll position); every other change happens in place
    const sv = (order) => { const y = scrollY; SET.widgets = order; saveSet(); route(); scrollTo(0, y); };
    const grid = document.querySelector(".wgrid.editing");
    if (grid) editMode(grid);
    function editMode(grid) {
    const secs = () => [...grid.querySelectorAll(":scope > [data-wdrag]")];
    // the order as it stands in the page, with the settings of each widget
    const save = () => {
      const by = Object.fromEntries(widgetOrder().map((w) => [w.id, w]));
      SET.widgets = secs().map((el) => by[el.dataset.wdrag]).filter(Boolean); saveSet();
      const n = SET.widgets.filter((w) => w.on).length, c = document.querySelector(".cust-bar .custom-btns .muted");
      if (c) c.textContent = t("{n} of {m} shown", { n, m: SET.widgets.length });
    };
    // a widget's buttons drawn again (after a change, or because it moved to the first or last place)
    const bar = (el) => {
      const L = secs(), i = L.indexOf(el), w = widgetOrder().find((x) => x.id === el.dataset.wdrag);
      el.classList.toggle("off", !w.on); el.classList.toggle("full", isWide(w));
      el.querySelector(".w-edit").innerHTML = editBar(w, i, L.length);
      bindBar(el);
    };
    const bars = () => secs().forEach((el, i, L) => { const [up, dn] = el.querySelectorAll("[data-wmove]"); up.disabled = i === 0; dn.disabled = i === L.length - 1; });
    // the other widgets slide to their new places instead of jumping (FLIP)
    const flip = (change, keep) => {
      const L = secs(), before = new Map(L.map((e) => [e, e.getBoundingClientRect()]));
      change();
      if (REDUCED) return;
      L.forEach((e) => {
        if (e === keep) return;
        const a = before.get(e), b = e.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
        if (dx || dy) e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
      });
    };
    const upd = (el, f) => { const o = widgetOrder().map((w) => (w.id === el.dataset.wdrag ? f(w) : w)); SET.widgets = o; flip(() => bar(el)); save(); };
    // a widget drawn again with its current settings, nothing else on the page changes
    const redraw = (el) => {
      const id = el.dataset.wdrag, d = WMAP[id], W = buildWidgets(), html = W[id] && W[id].html;
      el.querySelector(".w-body").innerHTML = html || `<div class="card w-ph"><h2>${t(d.name)}</h2><p class="muted">${t(d.desc)}</p><p class="muted">${t("Nothing to show here yet.")}</p></div>`;
    };
    // the settings of a widget open inside it, below its bar
    const options = (el) => {
      const id = el.dataset.wdrag, old = el.querySelector(".w-opt"), btn = el.querySelector("[data-wopt]");
      if (old) { old.remove(); if (btn) btn.setAttribute("aria-expanded", "false"); return; }
      const cur = wopt(id), box = document.createElement("div");
      box.className = "w-opt";
      box.innerHTML = WOPTS[id]().map(([k, label, ch]) => `<label><span>${esc(label)}</span><select data-k="${k}">${ch.map(([v, l]) => `<option value="${esc(String(v))}" ${String(v) === String(cur[k]) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`).join("");
      el.querySelector(".w-edit").after(box);
      if (btn) btn.setAttribute("aria-expanded", "true");
      box.querySelectorAll("select").forEach((sel) => (sel.onchange = () => {
        const o = widgetOrder(), w = o.find((x) => x.id === id), def = WOPTS[id]().find(([k]) => k === sel.dataset.k);
        const v = typeof def[3] === "number" ? +sel.value : sel.value;
        w.opt = { ...(w.opt || {}), [sel.dataset.k]: v };
        if (String(v) === String(def[3])) delete w.opt[sel.dataset.k]; // the default needs no entry
        if (!Object.keys(w.opt).length) delete w.opt;
        SET.widgets = o; saveSet(); redraw(el);
      }));
      const first = box.querySelector("select"); if (first) first.focus();
    };
    function bindBar(el) {
      const b = (sel, fn) => { const x = el.querySelector(sel); if (x) x.onclick = (e) => { e.stopPropagation(); fn(); }; };
      b("[data-wopt]", () => options(el));
      b("[data-whide]", () => { const o = el.querySelector(".w-opt"); if (o) o.remove(); upd(el, (w) => ({ ...w, on: false })); });
      b("[data-wshow]", () => upd(el, (w) => ({ ...w, on: true })));
      b("[data-wsize]", () => upd(el, (w) => ({ ...w, size: isWide(w) ? "narrow" : "wide" })));
      el.querySelectorAll("[data-wmove]").forEach((x) => (x.onclick = (e) => {
        e.stopPropagation();
        const dir = +x.dataset.wmove.split(":")[1], L = secs(), i = L.indexOf(el), other = L[i + dir];
        if (!other) return;
        flip(() => grid.insertBefore(el, dir < 0 ? other : other.nextElementSibling));
        bars(); save();
        const nb = el.querySelector(`[data-wmove="${el.dataset.wdrag}:${dir}"]`); if (nb && !nb.disabled) nb.focus();
      }));
    }
    secs().forEach(bindBar);

    // Dragging, like on a phone home screen: the widget itself lifts off and follows the pointer (no copy, so nothing
    // starts again), an empty hole keeps its place, and the hole moves as soon as the widget's middle is over another one.
    // Mouse: starts after a few pixels. Touch: at once on the widget's bar, after a short hold on its content (so it scrolls).
    let D = null;
    const others = () => secs().filter((e) => e !== D.el);
    const over = () => {
      const cx = D.x - D.dx + D.w / 2, cy = D.y - D.dy + D.h / 2;
      return others().find((e) => { const r = e.getBoundingClientRect(); return cx > r.left && cx < r.right && cy > r.top && cy < r.bottom; }) || null;
    };
    const place = () => {
      const el = over();
      if (el === D.last) return; // the hole moved for this widget already: wait until the middle has left it
      D.last = el;
      if (!el) return;
      const holeFirst = el.compareDocumentPosition(D.hole) & Node.DOCUMENT_POSITION_PRECEDING; // the hole is before it
      flip(() => grid.insertBefore(D.hole, holeFirst ? el.nextElementSibling : el), D.el);
    };
    const scroller = () => {
      if (!D || !D.on) return;
      const edge = 70, y = D.y, v = y < edge + 60 ? -(edge + 60 - y) : y > innerHeight - edge ? y - (innerHeight - edge) : 0;
      if (v) { scrollBy(0, v * 0.3); place(); }
      D.raf = requestAnimationFrame(scroller);
    };
    const move = () => { if (D && D.on) D.el.style.transform = `translate(${D.x - D.x0}px, ${D.y - D.y0}px) scale(1.02)`; };
    const lift = () => {
      const el = D.el, r = el.getBoundingClientRect();
      D.dx = D.x0 - r.left; D.dy = D.y0 - r.top; D.w = r.width; D.h = r.height; D.left = r.left; D.top = r.top;
      const hole = document.createElement("div");
      hole.className = "w-hole" + (el.classList.contains("full") ? " full" : ""); hole.style.height = r.height + "px";
      grid.insertBefore(hole, el); D.hole = hole;
      el.classList.add("lifted");
      Object.assign(el.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
      D.on = true; D.last = null;
      document.body.classList.add("w-dragging");
      window.addEventListener("touchmove", noScroll, { passive: false }); // the finger moves the widget now, not the page
      if (navigator.vibrate && D.touch) try { navigator.vibrate(10); } catch {}
      move();
      D.raf = requestAnimationFrame(scroller);
    };
    const drop = () => {
      const d = D; D = null; if (!d) return;
      clearTimeout(d.hold); cancelAnimationFrame(d.raf);
      window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", drop); window.removeEventListener("pointercancel", drop);
      if (!d.on) return;
      window.removeEventListener("touchmove", noScroll);
      document.body.classList.remove("w-dragging");
      const from = d.el.getBoundingClientRect();
      grid.insertBefore(d.el, d.hole); d.hole.remove();
      d.el.classList.remove("lifted"); d.el.removeAttribute("style");
      const to = d.el.getBoundingClientRect();
      if (!REDUCED) d.el.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(1.02)` }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" });
      bars(); save();
    };
    function onMove(e) {
      if (!D) return;
      D.x = e.clientX; D.y = e.clientY;
      if (!D.on) {
        const far = Math.hypot(D.x - D.x0, D.y - D.y0) > (D.touch ? 8 : 3);
        if (far && D.touch && !D.bar) { drop(); return; } // the finger moved before the hold: it scrolls
        if (far) lift();
        return;
      }
      e.preventDefault(); move(); place();
    }
    function noScroll(e) { e.preventDefault(); }
    secs().forEach((el) => {
      el.ondragstart = (e) => e.preventDefault(); // no native drag of images or links inside
      el.onpointerdown = (e) => {
        if (D || e.button > 0 || e.target.closest("button, a, input, select, label, .w-opt")) return;
        const bar = !!e.target.closest(".w-edit");
        D = { el, bar, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, touch: e.pointerType !== "mouse", on: false };
        if (D.touch && !bar) D.hold = setTimeout(() => D && !D.on && lift(), 300);
        if (e.pointerType === "mouse") e.preventDefault(); // no text selection while dragging
        window.addEventListener("pointermove", onMove, { passive: false });
        window.addEventListener("pointerup", drop); window.addEventListener("pointercancel", drop);
      };
    });
    }
    const done = $("#custDone"); if (done) done.onclick = () => { customizing = false; route(); };
    const all = $("#custAll"); if (all) all.onclick = () => sv(widgetOrder().map((w) => ({ ...w, on: true })));
    const rs = $("#custReset"); if (rs) rs.onclick = () => sv(undefined);
    // rating goal
    const gs = $("#goalSet");
    if (gs) gs.onclick = () => {
      const key = $("#goalKey").value, r = Math.round(+$("#goalR").value), c = ratingChoices().find((x) => x.key === key);
      if (!c || !(r > 0)) return;
      if (r <= c.r) { toast(t("Pick a rating above your current one ({r}).", { r: c.r })); return; }
      const keep = SET.goal && SET.goal.key === key && c.r < SET.goal.r ? SET.goal.from : c.r; // a changed goal keeps its start, a reached one starts anew
      SET.goal = { key, r, from: Math.min(keep, c.r) }; goalEditing = false; saveSet(); route();
    };
    const gk = $("#goalKey"); if (gk) gk.onchange = () => { const c = ratingChoices().find((x) => x.key === gk.value); if (c) $("#goalR").value = Math.ceil((c.r + 100) / 50) * 50; };
    const ge = $("#goalEdit"); if (ge) ge.onclick = () => { goalEditing = true; route(); };
    const gc = $("#goalCancel"); if (gc) gc.onclick = () => { goalEditing = false; route(); };
  }

  // ---------- Lokale Analyse ----------
  function analysisBlock() {
    const mine = hist().filter((h) => GAMES[h.id] && GAMES[h.id].cnt);
    const tot = {}, accs = [];
    mine.forEach((h) => {
      const g = GAMES[h.id], color = h.c;
      Object.entries(g.cnt[color] || {}).forEach(([k, v]) => (tot[k] = (tot[k] || 0) + v));
      const a = g.acc && g.acc[color]; if (a != null) accs.push(a);
    });
    const moves = Object.values(tot).reduce((a, b) => a + b, 0) || 1;
    return {
      quality: { html: `<div class="card"><h2>${t("Move quality")}${mine.length ? ` · ${t("{n} games", { n: mine.length })}` : ""} ${mine.length ? `<a href="#performance" class="more">${t("View blunders")}</a>` : ""}</h2>${mine.length ? `<div class="stack">${ORDER.filter((k) => tot[k]).map((k) => `<div style="width:${(tot[k] / moves) * 100}%;background:${CLS[k].col}" title="${CLS[k].name}: ${tot[k]}"></div>`).join("")}</div>
        <div class="legend">${ORDER.filter((k) => tot[k]).map((k) => `<span><i style="background:${CLS[k].col}"></i>${CLS[k].name} ${tot[k]} (${pct(tot[k], moves)}%)</span>`).join("")}</div>
        <p style="margin-top:12px">${t("Avg. local accuracy")}: <b style="color:var(--text)">${f1(avg(accs))}</b></p>` : `<p class="muted">${t("No game analysed yet.")}</p>`}</div>` },
    };
  }
  // one Lichess game as PGN (no clocks or engine comments: Rechess analyses it itself)
  async function liPgn(id) {
    const r = await fetch(`https://lichess.org/game/export/${encodeURIComponent(id)}?clocks=false&evals=false&literate=false`, { headers: { Accept: "application/x-chess-pgn" } });
    if (!r.ok) throw new Error(t("Lichess answered with error {n}", { n: r.status }));
    return r.text();
  }
  async function monthArchive(u, t, cache) {
    const d = new Date(t * 1000);
    const key = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    if (!cache[key]) cache[key] = ((await api(`/player/${enc(u)}/games/${key}`)) || {}).games || [];
    return cache[key];
  }
  const BATCH_SIZES = [3, 5, 10, 20, 50, 100];
  const todoIds = () => hist().filter((h) => h.r === "chess" && !GAMES[h.id]).map((h) => h.id);
  function batchPanel() {
    const todo = todoIds().length, running = batch && batch.running;
    const body = running
      ? `<div class="prog"><div style="width:${(batch.progress * 100).toFixed(1)}%"></div></div><p class="muted batch-text">${esc(batch.text)}</p><button class="btn danger batchCancel">${t("Cancel")}</button>`
      : `<div class="batch-row"><select class="batchN" aria-label="${t("Number of games")}">${BATCH_SIZES.filter((n) => n < todo).map((n) => `<option value="${n}" ${n === 5 ? "selected" : ""}>${t("Latest {n}", { n })}</option>`).join("")}<option value="all" ${todo <= 5 ? "selected" : ""}>${t("All {n} unanalysed", { n: todo })}</option></select><button class="btn primary batchGo" ${todo ? "" : "disabled"}>${t("Analyse games")}</button><label class="batchMax" title="${t("Uses all processor cores for this run only. Your computer may get slow and loud meanwhile.")}"><input type="checkbox" class="batchMaxCb" ${SET.batchMax ? "checked" : ""}> ${t("Maximum speed")}</label></div>${batch && batch.done ? `<p class="up batch-text">${esc(batch.text)}</p>` : `<p class="muted batch-text">${todo ? t("{n} games not analysed yet.", { n: todo }) : t("All games are analysed.")}</p>`}`;
    return `<div class="batch-panel" data-batch>${body}</div>`;
  }
  const batchEls = () => document.querySelectorAll(".view:not([hidden]) [data-batch]");
  function bindBatch() {
    batchEls().forEach((el) => {
      const go = el.querySelector(".batchGo");
      if (go) go.onclick = () => {
        const v = el.querySelector(".batchN").value, all = todoIds();
        const ids = v === "all" ? all : all.slice(0, +v);
        if (ids.length > 100 && !confirm(t("Analyse {n} games? This can take a long time. You can cancel at any time; games that are finished are kept.", { n: ids.length }))) return;
        const cb = el.querySelector(".batchMaxCb"); SET.batchMax = !!(cb && cb.checked); saveSet();
        runBatch(ids);
      };
      const c = el.querySelector(".batchCancel");
      if (c) c.onclick = () => { batch.cancel = true; batch.text = t("Cancelling …"); updateBatchBar(); };
    });
  }
  // Nur das Analyse-Feld wird neu gezeichnet, nie die ganze Seite
  function refreshAnalysis() {
    batchEls().forEach((el) => { el.outerHTML = batchPanel(); });
    bindBatch();
  }
  function updateBatchBar() {
    if (!batch) return;
    batchEls().forEach((el) => {
      const b = el.querySelector(".prog > div"); if (b) b.style.width = (batch.progress * 100).toFixed(1) + "%";
      const x = el.querySelector(".batch-text"); if (x) x.textContent = batch.text;
    });
  }
  const MONTHS = {}; // monthly archives already loaded in this session
  // Analyses one game of the history and saves it (pgn: when already loaded)
  async function analyseOne(h, engine, cache, onProgress, isCancelled, pgn) {
    if (!pgn && isLi(h)) pgn = await liPgn(h.id);
    else if (!pgn) { const g = (await monthArchive(user(), h.t, MONTHS)).find((x) => String(x.url).endsWith("/" + h.id)); pgn = g && g.pgn; }
    if (!pgn) throw new Error("no pgn");
    const r = await FGRCore.analyseGame({ pgn, engine, depth: SET.depth, model: SET.model, cache, isCancelled, onProgress });
    const H = r.headers;
    GAMES = (await chrome.storage.local.get("games")).games || {}; // another tab may have saved a game in the meantime
    GAMES[h.id] = { id: h.id, kind: h.k, white: H.White, black: H.Black, result: H.Result, date: H.Date, tc: H.TimeControl, eco: H.ECO,
      plies: r.plies, acc: r.acc, cnt: r.cnt, depth: SET.depth, preset: SET.preset, model: SET.model, ts: Date.now(), graph: r.graph, moments: r.moments, phase: r.phase };
    await chrome.storage.local.set({ games: GAMES, ["rv:" + h.id]: FGRCore.packReview(r) });
  }
  async function runBatch(ids) {
    const u = asReal(user), HH = REAL ? REAL.HIST : HIST; // your history, also while another player's page is open
    batch = { running: true, progress: 0, text: t("Starting engine …"), cancel: false };
    refreshAnalysis();
    // "Maximum speed" is for this run only: all cores instead of the chosen preset
    const cfg = { workers: SET.batchMax ? Math.max(2, CORES) : (PRESETS[SET.preset] || PRESETS.balanced).workers, model: SET.model, quick: SET.quick, quickDepth: SET.quickDepth, decisive: SET.decisive };
    let engine = null, failed = "";
    const store = await chrome.storage.local.get("fgr-poscache");
    const cache = store["fgr-poscache"] || {};
    const monthCache = {};
    let ok = 0;
    try {
      engine = await FGRCore.openEngine(cfg);
      for (let i = 0; i < ids.length; i++) {
        if (batch.cancel) break;
        const h = HH[ids[i]];
        if (!h) continue;
        batch.text = t("Game {i} of {n}: vs {opp} …", { i: i + 1, n: ids.length, opp: h.opp });
        updateBatchBar();
        let pgn = null;
        if (!isLi(h)) {
          const g = (await monthArchive(u, h.t, monthCache)).find((x) => String(x.url).endsWith("/" + h.id));
          if (!g || !g.pgn) continue;
          pgn = g.pgn;
        }
        try {
          await analyseOne(h, engine, cache, (p) => { batch.progress = (i + p) / ids.length; updateBatchBar(); }, () => batch.cancel, pgn);
          ok++;
        } catch (e) { if (batch.cancel) break; if (/^engine:/.test(e.message)) throw e; } // a game that cannot be read is skipped, a broken engine ends the run
      }
    } catch (e) { failed = e.message; } finally {
      if (engine) engine.close();
      await chrome.storage.local.set({ "fgr-poscache": FGRCore.cacheTrim(cache) });
    }
    batch = { running: false, done: true, text: failed ? t("Stopped after {n} games: {msg}", { n: ok, msg: failed }) : batch.cancel ? t("Cancelled – {n} games saved.", { n: ok }) : t("Done: {n} games analysed.", { n: ok }) };
    refreshAnalysis();
    leaveGuest(); // load() replaces the globals: the other player's page is entered again by route()
    await load(); route(); // erst zum Schluss die Seite neu zeichnen
  }

  // ---------- Leistung (Schlüsselmomente) ----------
  const boardSvg = KBBoard.svg;
  function myMoments() {
    const out = [], acc = { o: [], m: [], e: [] };
    myGames().forEach((g) => {
      const color = sideOf(g);
      const h = HIST[g.id];
      if (g.phase && g.phase[color]) ["o", "m", "e"].forEach((k) => g.phase[color][k] != null && acc[k].push(g.phase[color][k]));
      (g.moments || []).filter((m) => m.c === color).forEach((m) => out.push({ ...m, g, color, opp: color === "w" ? g.black : g.white, ts: (h && h.t) || g.ts / 1000 }));
    });
    return { moments: out, phases: { o: avg(acc.o), m: avg(acc.m), e: avg(acc.e) } };
  }
  function viewPerformance() {
    if (!anyUser()) return noAccount();
    const { moments, phases } = myMoments();
    const n = myGames().length;
    if (!n) return `<div class="card empty"><div class="big">◎</div><h2>${t("No analysed games yet")}</h2><p>${t("Your blunders, mistakes and brilliant moves appear here with a board view once games are analysed.")}</p>
      <div style="max-width:360px;margin:12px auto 0">${batchPanel()}</div></div>`;
    const stale = myGames().filter((g) => !g.moments && HIST[g.id]).map((g) => g.id);
    const cnt = (...k) => moments.filter((m) => k.includes(m.cls)).length;
    const bad = cnt("blunder", "mistake", "miss"), good = cnt("brilliant", "great");
    const phaseItems = [[t("Opening"), phases.o], [t("Middlegame"), phases.m], [t("Endgame"), phases.e]].map(([l, v]) => ({ l, v: v == null ? null : Math.round(v), c: v == null ? "#444" : v >= 75 ? "#81b64c" : v >= 55 ? "#f7c631" : "#fa412d" }));
    const weakest = phaseItems.filter((p) => p.v != null).sort((a, b) => a.v - b.v)[0];
    const staleBox = stale.length ? `<div class="card custom" style="margin-bottom:16px"><div class="custom-head"><div><h2 style="margin:0">${t(stale.length === 1 ? "{n} game without key moments" : "{n} games without key moments", { n: stale.length })}</h2><p style="margin:4px 0 0">${t("These analyses predate the key-moments view. Brilliant moves and blunders from them only appear after a new analysis.")}</p></div><button class="btn primary" id="reStale">${t("Re-analyse now")}</button></div></div>` : "";
    const batchCard = `<div class="card" style="margin-bottom:16px"><div class="custom-head"><div><h2 style="margin:0">${t("Analyse games")}</h2><p style="margin:4px 0 8px">${t("More analysed games mean more key moments here.")}</p></div></div>${batchPanel()}</div>`;
    return `${staleBox}${batchCard}<div class="grid kpis">
      <div class="card kpi"><div class="lbl">${t("Analysed games")}</div><div class="val">${n}</div><div class="sub">${t("Basis of this evaluation")}</div></div>
      <div class="card kpi"><div class="lbl">${t("Blunders & mistakes")}</div><div class="val down">${bad}</div><div class="sub">${t("{n} per game", { n: f1(bad / n) })}</div></div>
      <div class="card kpi"><div class="lbl">${t("Brilliant & great")}</div><div class="val up">${good}</div><div class="sub">${t("{n} per game", { n: f1(good / n) })}</div></div>
      <div class="card kpi"><div class="lbl">${t("Weakest phase")}</div><div class="val" style="font-size:24px">${weakest ? weakest.l : "–"}</div><div class="sub">${weakest ? t("Avg. accuracy {n}", { n: weakest.v }) : t("not enough data")}</div></div>
    </div>
    <div class="card" style="margin-bottom:16px"><h2>${t("Accuracy by game phase")}</h2>${bars(phaseItems, { suffix: "" })}
      <p class="muted" style="margin:10px 0 0">${t("Opening = first 10 moves, endgame = little material on the board. Green from 75, yellow from 55.")}</p></div>
    <div class="grid two-cards">${qualityCard()}${trendCard()}</div>
    <div class="sect-head"><h2 class="sect">${t("Biggest blunders")}</h2><a class="btn sm" href="#training/weaknesses">${t("All {n} in Training", { n: bad })}</a></div>
    <div id="momentGridBad" class="moment-grid"></div>
    <h2 class="sect">${t("Best moves")}</h2>
    <div id="momentGridGood" class="moment-grid"></div>`;
  }
  // Move quality over all analysed games (your moves only)
  function qualityCard() {
    const tot = {}; let n = 0;
    myGames().forEach((g) => { const c = g.cnt[sideOf(g)] || {}; Object.keys(c).forEach((k) => { tot[k] = (tot[k] || 0) + c[k]; n += c[k]; }); });
    return `<div class="card"><h2>${t("Your moves by quality")}</h2>${bars(ORDER.map((k) => ({ l: CLS[k].name, lh: `<span class="badge sm" style="background:${CLS[k].col}">${CLS[k].sym}</span>`, v: n ? Math.round(((tot[k] || 0) / n) * 100) : 0, c: CLS[k].col, title: `${CLS[k].name}: ${tot[k] || 0}` })), { suffix: "%" })}
      <p class="muted" style="margin:10px 0 0">${t("Share of your moves in each category, over {n} moves.", { n })}</p></div>`;
  }
  // Accuracy of your last analysed games
  function trendCard() {
    const L = myGames().filter((g) => g.acc).map((g) => { const col = sideOf(g), h = HIST[g.id]; return { v: g.acc[col] == null ? null : Math.round(g.acc[col]), ts: (h && h.t) || g.ts / 1000 }; }).filter((x) => x.v != null).sort((a, b) => a.ts - b.ts).slice(-12);
    return `<div class="card"><h2>${t("Accuracy of your latest games")}</h2>${bars(L.map((x) => ({ l: new Date(x.ts * 1000).toLocaleDateString(KB_I18N.locale(), { day: "numeric", month: "numeric" }), v: x.v, c: x.v >= 75 ? "#81b64c" : x.v >= 55 ? "#f7c631" : "#fa412d" })), { suffix: "" })}
      <p class="muted" style="margin:10px 0 0">${t("Oldest on the left. The average of the shown games is {n}.", { n: L.length ? Math.round(L.reduce((s, x) => s + x.v, 0) / L.length) : "–" })}</p></div>`;
  }
  function momentCard(m) {
    const bad = BAD.includes(m.cls), info = CLS[m.cls], from = m.uci.slice(0, 2), to = m.uci.slice(2, 4);
    return `<div class="card moment"><div class="mhead"><span class="badge" style="background:${info.col}">${info.sym}</span><b>${info.name}</b><span class="muted" style="margin-left:auto">${t("Move {n}", { n: Math.ceil(m.p / 2) })}</span></div>
      ${boardSvg(m.fen, m.color === "b", [from, to], bad ? m.best : null)}
      <div class="mtext">${bad ? `${t("You")}: <b>${esc(m.san)}</b> <span class="muted">(${t("−{n}% win chance", { n: m.loss })})</span><br>${t("Better")}: <b class="up">${esc(m.bestSan || "–")}</b>` : `<b>${esc(m.san)}</b> <span class="muted">${t("was {cls}", { cls: info.name.toLowerCase() })}</span>`}</div>
      <div class="mfoot"><span class="muted">${t("vs {opp}", { opp: esc(m.opp || "?") })} · ${new Date(m.ts * 1000).toLocaleDateString(KB_I18N.locale())}</span>
        <span class="actions">${bad ? `<button class="btn sm primary" data-train="${esc(TRAINING.keyOf({ id: m.g.id, p: m.p }))}">${t("Train")}</button>` : ""}<a class="btn sm" ${TARGET} href="${gameUrl(m.g.kind, m.g.id, m.p)}">${isLi(m.g) && !window.KB_WEB ? "Lichess ↗" : t("Open")}</a></span></div></div>`;
  }
  function renderMoments() {
    const { moments } = myMoments();
    const bad = moments.filter((m) => BAD.includes(m.cls)).sort((a, b) => b.loss - a.loss).slice(0, 6);
    const good = moments.filter((m) => ["brilliant", "great", "tricky"].includes(m.cls)).sort((a, b) => (a.cls === b.cls ? b.ts - a.ts : ["brilliant", "great", "tricky"].indexOf(a.cls) - ["brilliant", "great", "tricky"].indexOf(b.cls))).slice(0, 6);
    const empty = (txt) => `<div class="card empty" style="grid-column:1/-1"><p>${txt}</p></div>`;
    $("#momentGridBad").innerHTML = bad.map(momentCard).join("") || empty(t("No entries in this category."));
    $("#momentGridGood").innerHTML = good.map(momentCard).join("") || empty(t("No entries in this category."));
    document.querySelectorAll("[data-train]").forEach((b) => (b.onclick = () => TRAINING.openMistake(b.dataset.train)));
  }
  function bindPerformance() {
    if ($("#momentGridBad")) renderMoments();
    const rs = $("#reStale"); if (rs) rs.onclick = async () => {
      const ids = myGames().filter((g) => !g.moments && HIST[g.id]).map((g) => g.id);
      rs.disabled = true; rs.textContent = t("Analysing …"); toast(t("Analysis running – this takes a moment"));
      await runBatch(ids); route();
    };
  }


  // ---------- Training (training.js, shared with the phone app) ----------
  const TRAINING = KBTraining.create({
    cls: CLS, user: anyUser, toast: (m) => toast(m),
    moments: () => myMoments().moments.map((m) => ({ ...m, id: m.g.id })),
    engine: () => ({ model: SET.model, depth: SET.depth }), open: (cfg) => FGRCore.openEngine(cfg),
    // the coach starts at the user's rating: the main chess.com rating, else the newest game
    rating: () => {
      const s = (PROFILE && PROFILE.stats) || {};
      for (const k of ["rapid", "blitz", "daily", "bullet"]) { const x = s["chess_" + k]; if (x && x.last && x.last.rating) return x.last.rating; }
      const h = Object.values(HIST).filter(mineH).sort((a, b) => b.t - a.t)[0]; return h ? h.me : 0;
    },
    maia: () => SET.maia !== false,
    storage: { get: async () => (await chrome.storage.local.get("train")).train, set: (v) => chrome.storage.local.set({ train: v }) },
    go: (sub) => goTraining(sub),
    noMistakes: () => `<div style="max-width:360px;margin:12px auto 0">${batchPanel()}</div>`,
    background: {
      pending: () => (batch && batch.running ? 0 : todoIds().filter((id) => !BG_FAILED.has(id)).length),
      start: async () => {},
      async next(onProgress, isCancelled) {
        const id = todoIds().find((x) => !BG_FAILED.has(x)), h = id && HIST[id];
        if (!h) return null;
        onProgress(0, h.opp);
        if (!bgEngine) bgEngine = await FGRCore.openEngine({ workers: PRESETS.eco.workers, model: SET.model, quick: SET.quick, quickDepth: SET.quickDepth, decisive: SET.decisive });
        const cache = (await chrome.storage.local.get("fgr-poscache"))["fgr-poscache"] || {};
        try { await analyseOne(h, bgEngine, cache, (p) => onProgress(p, h.opp), isCancelled); }
        catch (e) { if (isCancelled()) throw e; BG_FAILED.add(id); if (/^engine:/.test(e.message)) throw e; } // an unreadable game is skipped
        await chrome.storage.local.set({ "fgr-poscache": FGRCore.cacheTrim(cache) });
        return { label: h.opp };
      },
      stop: () => { if (bgEngine) bgEngine.close(); bgEngine = null; },
    },
  });
  const BG_FAILED = new Set(); let bgEngine = null;
  function goTraining(sub) { const h = "#training/" + sub; if (location.hash === h) route(); else location.hash = h; }

  // ---------- Other players: shown in their own view, nothing of it is saved ----------
  // While it is open the globals (settings, history, profiles) are swapped for the other player's, so every widget and
  // the games table work unchanged; REAL keeps yours. Leaving the view (any other page) swaps them back.
  let GUEST = null, REAL = null;
  const NAME_RE = /^[A-Za-z0-9_-]{2,30}$/;
  const plink = (g) => (NAME_RE.test(g.opp || "") ? `<a class="plink" href="#player/${isLi(g) ? "li" : "cc"}/${encodeURIComponent(g.opp)}" title="${esc(t("Look at {name}", { name: g.opp }))}">${esc(g.opp)}</a>` : esc(g.opp));
  const swap = (o) => { const cur = { SET, HIST, PROFILE, LIPROFILE, ACCOUNT, LIACCOUNT }; ({ SET, HIST, PROFILE, LIPROFILE, ACCOUNT, LIACCOUNT } = o); return cur; };
  function asReal(fn) { if (!REAL) return fn(); const g = swap(REAL); REAL = null; try { return fn(); } finally { REAL = swap(g); } }
  function enterGuest() {
    if (REAL || !GUEST) return;
    const g = GUEST;
    REAL = swap({ SET: { ...SET, username: g.src === "cc" ? g.name : "", lichess: g.src === "li" ? g.name : "", source: "all", goal: null }, HIST: g.hist, PROFILE: g.profile, LIPROFILE: g.liprofile, ACCOUNT: null, LIACCOUNT: null });
  }
  function leaveGuest() {
    if (!REAL) return;
    swap(REAL); REAL = null;
    if (syncLater !== null) { const f = syncLater; syncLater = null; setTimeout(() => sync(f), 0); }
  }
  const GUEST_W = ["profile", "rating", "kpis", "form", "trend", "results", "opponents", "colors", "openings", "endings", "rivals", "bestWins", "heat", "length"];
  const guestView = () => location.hash.startsWith("#player/");
  function guestFor(src, name) {
    if (GUEST && GUEST.src === src && lc(GUEST.name) === lc(name)) return;
    leaveGuest();
    GUEST = { src, name, hist: {}, profile: null, liprofile: null, arch: [], aidx: 0, until: 0, more: false, loading: false, err: "" };
    guestLoad(true);
  }
  async function guestLoad(first) {
    const g = GUEST;
    g.loading = true; g.err = "";
    if (!first && guestView()) route();
    // show what is there already (the profile, the first games) instead of waiting for the whole batch
    const paint = () => {
      if (GUEST !== g) return;
      if (REAL) { PROFILE = g.profile; LIPROFILE = g.liprofile; } // the swapped-in values were still empty
      if (guestView()) route();
    };
    try {
      if (g.src === "cc") {
        if (first) {
          const u = enc(g.name);
          const [player, stats, arc] = await Promise.all([api(`/player/${u}`), api(`/player/${u}/stats`), api(`/player/${u}/games/archives`)]);
          if (!player) throw new Error(t("Account “{u}” not found", { u: g.name }));
          g.name = player.username || g.name; addRecent("cc", g.name);
          g.profile = { username: g.name, player, stats, fetchedAt: Date.now() };
          g.arch = ((arc && arc.archives) || []).slice().reverse(); g.aidx = 0;
          paint();
        }
        const stop = Math.min(g.arch.length, g.aidx + 3); // three months at a time
        while (g.aidx < stop && GUEST === g) {
          const data = (await getJson(g.arch[g.aidx++])) || {};
          (data.games || []).forEach((x) => { if (x.white && x.black) { const c = compact(x, g.name); if (c) g.hist[c.id] = c; } });
          if (g.aidx < stop) paint();
        }
        g.more = g.aidx < g.arch.length;
      } else {
        if (first) {
          const p = await liJson(`https://lichess.org/api/user/${encodeURIComponent(g.name)}`);
          if (!p || p.disabled) throw new Error(t("Lichess account “{u}” not found", { u: g.name }));
          g.name = p.username || g.name; addRecent("li", g.name);
          g.liprofile = { username: g.name, perfs: p.perfs || {}, count: p.count || {}, createdAt: p.createdAt, title: p.title || "", flair: p.flair || "", fetchedAt: Date.now() };
          paint();
        }
        // Lichess sends a game stream at roughly 20 games a second: read it as it comes and redraw now and then,
        // fewer games on the first page so it fills quickly
        const max = first ? 100 : 200, r = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(g.name)}?max=${max}${g.until ? "&until=" + g.until : ""}&opening=true&accuracy=true&clocks=false&evals=false`, { headers: { Accept: "application/x-ndjson" } });
        if (r.status === 429) throw new Error(t("Lichess is busy right now. Try again in a minute."));
        if (!r.ok) throw new Error(t("Lichess answered with error {n}", { n: r.status }));
        let n = 0, oldest = 0, buf = "", last = Date.now();
        const take = (l) => {
          if (!l.trim()) return;
          const x = JSON.parse(l); n++;
          if (x.createdAt && (!oldest || x.createdAt < oldest)) oldest = x.createdAt;
          const c = compactLi(x, g.name); if (c) g.hist[c.id] = c;
        };
        const rd = r.body.getReader(), dec = new TextDecoder();
        for (;;) {
          const { done, value } = await rd.read();
          if (GUEST !== g) { rd.cancel().catch(() => {}); break; } // another player was opened meanwhile
          buf += done ? dec.decode() : dec.decode(value, { stream: true });
          const lines = buf.split("\n"); buf = done ? "" : lines.pop();
          lines.forEach(take);
          if (done) break;
          if (Date.now() - last > 1500) { last = Date.now(); paint(); }
        }
        g.more = n === max;
        if (oldest) g.until = oldest - 1;
      }
    } catch (e) { g.err = e instanceof TypeError ? t("No connection to {site}.", { site: g.src === "li" ? "Lichess" : "chess.com" }) : e.message; }
    g.loading = false;
    paint();
  }
  function viewPlayer() {
    const g = GUEST, site = g.src === "li" ? "Lichess" : "chess.com";
    const head = `<div class="card guest-head"><div><small class="muted">${t("You are looking at another player. Nothing of it is saved to your account.")}</small>
      <h2>${esc(g.name)} <span class="src-tag">${site}</span></h2></div><a class="btn" href="#overview">${t("Back to my overview")}</a></div>`;
    if (g.err && !g.profile && !g.liprofile) return head + `<div class="card empty"><div class="big">?</div><h2>${esc(g.err)}</h2><p>${t("Check the spelling and the site (chess.com or Lichess).")}</p></div>`;
    if (!g.profile && !g.liprofile) return head + `<div class="card empty"><div class="big">⟳</div><h2>${t("Loading data for {u} …", { u: esc(g.name) })}</h2></div>`;
    const W = ownPeriod({ profile: { html: profileCard() }, rating: { html: ratingCards() }, ...statsBlock(), ...extraBlock() }, GUEST_W);
    const body = GUEST_W.filter((id) => W[id] && W[id].html).map((id) => `<section class="w${WMAP[id].full || (W[id].full) ? " full" : ""}" data-wid="${id}">${W[id].html}</section>`).join("");
    const n = Object.keys(g.hist).length, err = g.err ? `<p class="down" role="alert">${esc(g.err)}</p>` : "";
    const span = g.loading ? t("Loading games … {n} so far.", { n }) : g.src === "cc" ? t("Games of the last {n} months are loaded.", { n: g.aidx }) : t("The last {n} games are loaded.", { n });
    return `${head}${filterBar()}<div class="wgrid">${body}</div>
      <div class="card" style="margin-top:16px"><div class="custom-head"><div><h2 style="margin:0">${t("Games of {name}", { name: esc(g.name) })}</h2><p style="margin:4px 0 8px">${span} ${t("Click a game to analyse it, or an opponent to look at them.")}</p>${err}</div>
      ${g.more ? `<button class="btn" id="guestMore" ${g.loading ? "disabled" : ""}>${g.loading ? t("Loading …") : t("Load older games")}</button>` : ""}</div>
      <div class="table-tools"><input type="text" id="q" placeholder="${t("Search opponent, opening …")}" value="${esc(query)}">
      <select id="sort"><option value="t">${t("Newest first")}</option><option value="acc">${t("Best accuracy")}</option><option value="accAsc">${t("Worst accuracy")}</option><option value="opp">${t("Strongest opponents")}</option></select></div><div id="gamesTable"></div></div>`;
  }
  function bindPlayer() {
    bindOverview();
    const m = $("#guestMore"); if (m) m.onclick = () => { if (GUEST && !GUEST.loading) guestLoad(false); };
    if ($("#gamesTable")) bindGames();
  }
  // the players you looked at last: suggestions in the search field (same list as the phone app)
  const recentPlayers = () => { try { return (JSON.parse(localStorage.getItem("kb-recent-players")) || []).filter((r) => r && (r.src === "cc" || r.src === "li") && NAME_RE.test(r.name)); } catch { return []; } };
  function addRecent(src, name) {
    const L = [{ src, name }, ...recentPlayers().filter((r) => !(r.src === src && lc(r.name) === lc(name)))].slice(0, 8);
    try { localStorage.setItem("kb-recent-players", JSON.stringify(L)); } catch {}
    fillRecent();
  }
  function fillRecent() {
    const dl = $("#pRecentList"); if (!dl) return;
    dl.innerHTML = recentPlayers().map((r) => `<option value="${esc(r.name)}">${r.src === "li" ? "Lichess" : "chess.com"}</option>`).join("");
  }
  // the search field at the top: a name, a profile link of chess.com or Lichess
  function bindSearch() {
    const f = $("#pSearch"); if (!f) return;
    fillRecent();
    $("#pName").oninput = () => { const r = recentPlayers().find((x) => lc(x.name) === lc($("#pName").value.trim())); if (r) $("#pSrc").value = r.src; }; // a suggestion picked: its site too
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (window.KBTTT && KBTTT.USER.test($("#pName").value)) { // a Take Take Take profile: the player's Lichess account
        try { const n = await tttToLichess($("#pName").value.trim()); $("#pName").value = ""; $("#pName").blur(); location.hash = `#player/li/${encodeURIComponent(n)}`; } catch (ex) { toast(ex.message); }
        return;
      }
      const raw = $("#pName").value.trim(), li = /lichess\.org/i.test(raw);
      const n = raw.replace(/^@/, "").replace(/^.*\/(?:member|@)\/([^/?#]+).*$/i, "$1");
      if (!NAME_RE.test(n)) { toast(t("Enter a username.")); return; }
      $("#pName").value = ""; $("#pName").blur();
      location.hash = `#player/${li ? "li" : $("#pSrc").value}/${encodeURIComponent(n)}`;
    };
  }

  // ---------- Partien ----------
  let sortKey = "t", query = "", shown = 100, favOnly = false;
  function viewGames(sub) {
    if (sub === "favs") favOnly = true;
    return `<div class="card"><div class="table-tools">
      <input type="text" id="q" placeholder="${t("Search opponent, opening …")}" value="${esc(query)}">
      <select id="sort"><option value="t">${t("Newest first")}</option><option value="acc">${t("Best accuracy")}</option><option value="accAsc">${t("Worst accuracy")}</option><option value="opp">${t("Strongest opponents")}</option></select>
      <button class="btn${favOnly ? " primary" : ""}" id="favOnly" aria-pressed="${favOnly}">★ ${t("Favourites")} <span class="muted" id="favN">${hist().filter((g) => isFav(g.id)).length}</span></button>
      <span style="flex:1"></span><button class="btn" id="exportBtn">${t("Export (JSON)")}</button></div><div id="gamesTable"></div></div>`;
  }
  function renderGamesTable() {
    let L = hist();
    const q = query.trim().toLowerCase();
    if (q) L = L.filter((g) => [g.opp, g.op, g.tc].join(" ").toLowerCase().includes(q));
    const fav = favOnly && !REAL; // another player's games carry no stars
    if (fav) L = L.filter((g) => isFav(g.id));
    if (sortKey === "acc") L.sort((a, b) => (accOf(b) ?? -1) - (accOf(a) ?? -1));
    else if (sortKey === "accAsc") L.sort((a, b) => (accOf(a) ?? 101) - (accOf(b) ?? 101));
    else if (sortKey === "opp") L.sort((a, b) => (b.oR || 0) - (a.oR || 0));
    if (!L.length) { $("#gamesTable").innerHTML = `<p class="muted" style="padding:24px;text-align:center">${fav && !q ? t("No favourites yet. Click the star next to a game to find it here quickly.") : Object.keys(HIST).length ? t("No matches.") : t("No games loaded yet – click “Refresh” at the top.")}</p>`; return; }
    const rows = L.slice(0, shown).map((g) => {
      const a = GAMES[g.id], an = a && a.cnt && a.cnt[g.c] || {};
      const cc = g.acc && g.acc[0] != null;
      return `<tr><td>${favBtn(g)}<b>${plink(g)}</b> <span class="muted">(${g.oR || "?"})</span><div class="muted">${new Date(g.t * 1000).toLocaleDateString(KB_I18N.locale())} · ${MODES[g.tc] || g.tc}${g.r !== "chess" ? " · " + esc(g.r) : ""}${both() && SET.source === "all" ? ` · ${isLi(g) ? "Lichess" : "chess.com"}` : ""} · ${g.c === "w" ? t("White") : t("Black")}</div></td>
      <td><span class="pill ${g.res}">${{ w: t("Win"), l: t("Loss"), d: t("Draw") }[g.res]}</span><div class="muted">${HOW[g.how] || esc(g.how)}</div></td>
      <td>${g.me || "–"}</td>
      <td><span class="acc-n">${f1(accOf(g))}</span>${cc ? ` <span class="muted">/ ${f1(g.acc[1])}</span>` : ""}<div class="muted">${cc ? (isLi(g) ? "Lichess" : "chess.com") : a ? t("local") : ""}</div></td>
      <td>${a ? `<span style="color:#fa412d">${an.blunder || 0}</span> · <span style="color:#ffa459">${an.mistake || 0}</span> · <span style="color:#ff7769">${an.miss || 0}</span>` : `<span class="muted">–</span>`}</td>
      <td>${a ? spark(a.graph) : ""}</td>
      <td class="actions"><a class="btn sm" ${TARGET} href="${glink(g)}">${isLi(g) && !window.KB_WEB ? "Lichess ↗" : a ? t("View") : t("Analyse")}</a></td></tr>`;
    }).join("");
    $("#gamesTable").innerHTML = `<table><thead><tr><th>${t("Opponent")}</th><th>${t("Result")}</th><th>${t("Rating")}</th><th>${t("Accuracy")}</th><th title="${t("Blunders · Mistakes · Misses")}">${t("Errors")}</th><th>${t("Trend")}</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      ${L.length > shown ? `<div style="text-align:center;margin-top:14px"><button class="btn" id="more">${t("Show more ({n})", { n: L.length - shown })}</button></div>` : ""}`;
    const m = $("#more"); if (m) m.onclick = () => { shown += 100; renderGamesTable(); };
    bindFavs($("#gamesTable"), () => { const n = $("#favN"); if (n) n.textContent = hist().filter((g) => isFav(g.id)).length; if (favOnly) renderGamesTable(); });
  }
  function bindGames() {
    $("#q").oninput = (e) => { query = e.target.value; shown = 100; renderGamesTable(); };
    $("#sort").value = sortKey; $("#sort").onchange = (e) => { sortKey = e.target.value; renderGamesTable(); };
    const fo = $("#favOnly");
    if (fo) { if (REAL) fo.hidden = true; fo.onclick = () => { favOnly = !favOnly; fo.classList.toggle("primary", favOnly); fo.setAttribute("aria-pressed", String(favOnly)); shown = 100; if (!favOnly && location.hash === "#games/favs") history.replaceState(null, "", "#games"); renderGamesTable(); }; }
    if ($("#exportBtn")) $("#exportBtn").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify({ history: hist(), analyses: Object.values(GAMES) }, null, 2)], { type: "application/json" }));
      a.download = "kibitz-export.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    };
    renderGamesTable();
  }

  // ---------- Einstellungen ----------
  function depthInfo(d) {
    if (d <= 10) return t("Very fast. Good for a rough overview, but misses tactical subtleties.");
    if (d <= 14) return t("Fast with solid accuracy – recommended for most games.");
    if (d <= 18) return t("More accurate, noticeably slower. Good for important games.");
    return t("Very thorough, but much slower and more demanding. The gain in accuracy gets small beyond depth ~20.");
  }
  const SET_TABS = { general: "General", board: "Board & sound", analysis: "Analysis", account: "Accounts", sync: "Sync & data", ...(window.KB_WEB ? {} : { extension: "Extension" }) };
  let setTab = "general";
  function viewSettings(sub) {
    if (SET_TABS[sub]) setTab = sub;
    const detected = ACCOUNT && ACCOUNT.username;
    const langs = KB_I18N.languages();
    const PAGES = {
      general: () => `<div class="card"><h2>${t("Language")}</h2>
      <div class="field"><label class="t" for="lang">${t("Interface language")}</label>
        <select id="lang">${langs.map((l) => `<option value="${l.code}" ${SET.lang === l.code ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select>
        <div class="hint">${t("Your language is missing? Translations are welcome as a pull request on {link}.", { link: `<a href="https://github.com/wladermisch/rechess/blob/main/CONTRIBUTING.md#translations" target="_blank" rel="noopener">GitHub</a>` })}</div></div></div>
    <div class="card"><h2>${t("Documentation")}</h2>
      <p>${t("How Rechess works, what the settings do and how moves are rated: the documentation on our website explains it.")}</p>
      <a class="btn" href="${FGRCore.SITE}documentation/" target="_blank" rel="noopener">${t("Open the documentation")}</a></div>
    <div class="card"><h2>${t("Appearance")}</h2>
      <div class="field switch"><div><b>${t("Show Support button in the header")}</b><div class="hint">${t("The Ko-fi button at the top right of this dashboard.")}</div></div><input type="checkbox" id="showKofi" ${SET.showKofi !== false ? "checked" : ""}></div>
</div>
    <div class="card"><h2>${t("Introduction")}</h2>
      <p>${t("The short tour from your first visit: where to analyse, train, customise and look up players.")}</p>
      <button class="btn" id="tourAgain">${t("Show the tour again")}</button></div>
    <div class="card support"><h2>${t("Support Rechess")}</h2>
      <p>${t("Rechess is free and its source code is public. Donations help cover the one-time Chrome Web Store fee ($5) so you can install it directly from the store.")}</p>
      <a class="btn kofi" href="https://ko-fi.com/wladermisch" target="_blank" rel="noopener"><span aria-hidden="true">☕</span> ${t("Support on Ko-fi")}</a></div>`,
      board: () => `<div class="card wide"><div id="boardPrefs"></div></div>`,
      sync: () => syncPage() + `
    <div class="card"><h2>${t("Stored on this device")}</h2>
      <p>${t("Stored: {hist} games in history · {games} deep analyses · {cache} cached positions. Everything stays local in your browser.", { hist: `<b>${Object.keys(HIST).length}</b>`, games: `<b>${Object.keys(GAMES).length}</b>`, cache: `<b id="cacheN">…</b>` })}</p>${window.KB_WEB ? `<p class="hint">${window.KB_EXT && KB_EXT() ? t("Connected to the Rechess extension (version {v}). Analyses and your username are shared both ways.", { v: esc(KB_EXT()) }) : t("On a computer with the Rechess extension installed, analyses and your username are shared with this app automatically.")}</p>` : ""}
      <div class="row-btns"><button class="btn" id="clrCache">${t("Clear position cache")}</button><button class="btn danger" id="clrGames">${t("Delete deep analyses")}</button><button class="btn danger" id="clrHist">${t("Delete history")}</button><button class="btn" id="reset">${t("Reset settings")}</button></div></div>
    <div class="card"><h2>${t("Settings as a file")}</h2>
      <p>${t("All settings in one file, to keep or to load on another device. Without sync, without a server.")}</p>
      <p class="hint">${t("Performance settings stay on each computer. Games and analyses are not part of the file.")}</p>
      <div class="row-btns"><button class="btn primary" id="setExport">${t("Export settings")}</button><button class="btn" id="setImport">${t("Import settings")}</button><input type="file" id="setFile" accept=".json,application/json" hidden></div></div>`,
      extension: () => `<div class="card"><h2>${t("Version and updates")}</h2>
      <div id="extVer" class="ext-ver"><p class="muted">${t("Checking …")}</p></div>
      <div class="row-btns"><button class="btn primary" id="updCheck">${t("Check for updates")}</button><span id="updAct"></span></div>
      <div id="updProg" class="upd-prog" hidden><div class="upd-track"><i></i></div><p class="upd-msg" role="status"></p></div>
      <div class="field switch"><div><b>${t("Show update notices")}</b><div class="hint">${t("A bar at the top of the dashboard when a new version is out. Checked at most once an hour.")}</div></div><input type="checkbox" id="updNotice" ${SET.updNotice !== false ? "checked" : ""}></div>
      <div class="row-btns"><a class="btn" href="https://github.com/wladermisch/rechess/releases" target="_blank" rel="noopener">${t("What's new")}</a><a class="btn" href="https://github.com/wladermisch/rechess/issues/new/choose" target="_blank" rel="noopener">${t("Report a problem")}</a></div></div>
    <div class="card"><h2>${t("Extension folder")}</h2>
      <p>${t("“Update now” writes the new version into the folder you loaded Rechess from. Chrome asks for that folder once; Rechess remembers it.")}</p>
      <div id="extFolder"><p class="muted">…</p></div>
      <div class="row-btns"><button class="btn" id="extForget">${t("Forget the folder")}</button><button class="btn" id="extReload">${t("Restart the extension")}</button></div>
      <div class="hint">${t("Restarting reloads Rechess from its folder, like the reload button under Extensions. Open chess.com tabs need a reload too.")}</div></div>
    <div class="card"><h2>${t("On chess.com and Lichess")}</h2>
      <div class="field switch"><div><b>${t("Hide chess.com's own engine row")}</b><div class="hint">${t("The “Analysis” switch with the engine name above the move list. Hidden while Rechess is open, because the game is already analysed.")}</div></div><input type="checkbox" id="hideEngineRow" ${SET.hideEngineRow !== false ? "checked" : ""}></div>
      <div class="field switch"><div><b>${t("Show Rechess on chess.com and Lichess")}</b><div class="hint">${t("The Rechess entry in chess.com's left navigation and the Rechess button at the top of Lichess. Takes effect on open tabs immediately.")}</div></div><input type="checkbox" id="showNav" ${SET.showNav !== false ? "checked" : ""}></div></div>`,
      analysis: () => `<div class="card wide"><h2>${t("Analyse games")}</h2>
      <p>${t("Move quality and mistake statistics need analysed games. Pick how many of your games Rechess should check in the background – or all of them. You can cancel at any time; finished games are kept.")}</p>${batchPanel()}</div>
    <div class="card wide"><h2>${t("Engine")}</h2>
      <div class="field"><label class="t" for="model">${t("Model")}</label>
        <select id="model"><option value="lite" ${SET.model !== "full" ? "selected" : ""}>Stockfish 19 Lite (~2 MB) – ${t("recommended")}</option><option value="full" ${SET.model === "full" ? "selected" : ""}>Stockfish 19 Full (~95 MB) – ${t("download")}</option></select>
        <div class="engbox" id="engBox"></div>
        <div class="hint">${t("Lite is small, starts instantly and is very strong on browser hardware. Full is a bigger network: slightly more accurate, but about twice as slow and it uses more memory (at most 3 engines run at once). It is downloaded once and stays in your browser.")}</div></div>
      ${`<div class="field"><label class="t">Maia 3 · ${t("human-like moves")}</label><div class="engbox" id="maiaBox"></div>
        <div class="field switch" style="margin-top:8px"><div><b>${t("Enable Maia move estimation")}</b><div class="hint">${t("Calculates which moves players of the mover's rating would most likely have played, and shows them in the review. Off: nothing is calculated and nothing is shown. The download stays.")}</div></div><input type="checkbox" id="maiaOn" ${SET.maia !== false ? "checked" : ""}></div>
        <div class="hint">${t("Maia predicts which move players of your rating would choose. In the review it shows next to each move how likely a human would have played it. Optional download, runs fully in your browser.")}</div></div>`}
      <div class="field"><label class="t">${t("Analysis depth")}</label>
        <div class="range-row"><input type="range" id="depth" min="8" max="24" step="1" value="${SET.depth}"><div class="range-val" id="depthVal">${SET.depth}</div></div>
        <div class="hint" id="depthInfo">${depthInfo(SET.depth)}</div></div>
    </div>
    <div class="card wide"><h2>${t("Performance")}</h2>
      <div class="modes" id="modes">${Object.entries(PRESETS).map(([k, m]) => `<div class="mode ${SET.preset === k ? "sel" : ""}" data-k="${k}"><div>${m.icon} <b>${m.name}</b></div><div class="w">${m.workers}×</div><small>${m.desc}</small></div>`).join("")}</div>
      <div class="row-btns" style="margin:4px 0 10px"><button class="btn primary" id="autoTune">⚙ ${t("Set up for this computer")}</button></div>
      <div class="hint" id="autoInfo">${t("Picks preset, analysis depth and fast first pass from your processor cores and memory, for a good balance of speed and load. Your engine model is kept unless it is too heavy for this computer.")}</div>
      <div class="hint">${t("Your computer reports {n} logical cores. “×” is the number of parallel engines, each analysing different positions.", { n: `<b>${CORES}</b>` })}</div>
      <hr style="border:0;border-top:1px solid var(--line);margin:18px 0">
      <div class="field switch"><div><b>${t("Fast first pass")}</b><div class="hint">${t("Every position is checked shallowly first. If it is already clearly decided, it is not analysed deeper – saves a lot of time.")}</div></div><input type="checkbox" id="quick" ${SET.quick ? "checked" : ""}></div>
      <div class="field" style="max-width:520px"><label class="t">${t("Counts as “decided” from")}</label>
        <div class="range-row"><input type="range" id="decisive" min="300" max="3000" step="50" value="${SET.decisive}"><div class="range-val" id="decVal" style="font-size:16px">±${(SET.decisive / 100).toFixed(1)}</div></div>
        <div class="hint">${t("Pawn units of advantage. Lower = faster, but less accurate in narrowly winning positions.")}</div></div>
    </div>`,
      account: () => `<div class="card wide acc-card"><h2>${t("Your chess accounts")}</h2>
      <div class="field"><label class="t">${t("Connected account")}</label>
        <div class="chip" style="font-size:14px"><span class="dot-live" style="background:${anyUser() ? "#81b64c" : "#fa412d"}"></span> ${anyUser() ? [user() && `chess.com: ${esc(user())}`, liUser() && `Lichess: ${esc(liUser())}`].filter(Boolean).join(" · ") : t("Not connected")}</div>
        <div class="hint">${detected ? t("Detected automatically from chess.com: {name}.", { name: `<b>${esc(detected)}</b>` }) : t("Sign in on chess.com and your name is detected automatically.")}</div></div>
      <div class="field"><label class="t" for="username">${t("Use a different name (optional)")}</label>
        <input type="text" id="username" placeholder="${t("e.g. {name}", { name: esc(detected || t("your-name")) })}" value="${esc(SET.username)}"><div class="hint">${t("Leave empty to use the detected account. Only public data is loaded.")}</div></div>
      <div class="field"><label class="t" for="liname">${t("Lichess account (optional)")}</label>
        <input type="text" id="liname" placeholder="${esc((LIACCOUNT && LIACCOUNT.username) || t("Lichess username"))}" value="${esc(SET.lichess)}"><div class="hint">${LIACCOUNT && LIACCOUNT.username ? t("Detected on lichess.org: {name}.", { name: `<b>${esc(LIACCOUNT.username)}</b>` }) + " " : ""}${t("Your Lichess games count in the statistics, the weaknesses and the training too. With both accounts the overview has a source filter.")} ${t("Play on Take Take Take? Enter your Lichess name here, or paste the link to your Take Take Take profile: your games there are Lichess games.")}${window.KB_WEB ? "" : " " + t("Lichess games open on Lichess, whose analysis is free.")}</div></div>
      <div class="field"><label class="t" for="months">${t("Load history for")}</label>
        <select id="months">${[[3, t("3 months")], [6, t("6 months")], [12, t("12 months")], [24, t("24 months")], [0, t("All months")]].map(([v, l]) => `<option value="${v}" ${SET.historyMonths === v ? "selected" : ""}>${l}</option>`).join("")}</select>
        <div class="hint">${t("Only key figures per game are stored (result, rating, opponent, opening …), no move lists.")}${SYNC.last ? ` ${t("Last sync: {date}.", { date: new Date(SYNC.last).toLocaleString(KB_I18N.locale()) })}` : ""}</div></div>
      <div class="row-btns"><button class="btn primary" id="syncNow">⟳ ${t("Load new games")}</button><button class="btn" id="syncFull">${t("Reload everything")}</button></div>
    </div>`,

    };
    return `<div class="trn-tabs" role="tablist">${Object.keys(SET_TABS).map((k) => `<button role="tab" aria-selected="${k === setTab}" class="${k === setTab ? "on" : ""}" data-settab="${k}">${t(SET_TABS[k])}</button>`).join("")}</div>
    <div class="set-grid">${PAGES[setTab]()}</div>`;
  }
  // Engine download boxes under the model selector (and Maia on the web app)
  async function renderEng() {
    const sel = $("#model"), box = $("#engBox");
    if (!box || !sel) return;
    const id = sel.value;
    if (SET.model === "full" && !(await KBEngines.installed("full"))) { SET.model = "lite"; saveSet(); }
    KBEngines.box(id, box, { t, toast, onChange: (ok) => { SET.model = ok ? id : "lite"; if (!ok) sel.value = "lite"; saveSet(); if (ok) toast(t("Model saved")); } });
    const mb = $("#maiaBox");
    if (mb) KBEngines.box("maia", mb, { t, toast });
  }
  // Chooses settings from the hardware the browser reports (cores, memory) – a balance of speed and load, not the maximum
  async function autoTune() {
    const cores = CORES, mem = navigator.deviceMemory || 4; // deviceMemory is capped at 8 by the browser
    const weak = cores <= 2 || mem <= 2, strong = cores >= 8 && mem >= 8;
    SET.preset = cores <= 3 ? "eco" : "balanced";
    SET.depth = weak ? 12 : strong ? 16 : 14;
    SET.quick = true; SET.quickDepth = 8;
    SET.decisive = weak ? 1200 : strong ? 2000 : 1500;
    let note = "";
    if (SET.model === "full" && (cores < 6 || mem < 8)) { SET.model = "lite"; note = " " + t("Switched to Stockfish Lite, because Full is too heavy for this computer."); }
    await saveSet();
    toast(t("Settings adjusted"));
    render("settings");
    const info = $("#autoInfo");
    if (info) info.innerHTML = `<b>${t("Detected {c} logical cores (threads), memory reported by the browser: at least {m} GB (browsers report 8 GB at most).", { c: cores, m: navigator.deviceMemory >= 8 ? "8+" : (navigator.deviceMemory || "?") })}</b> ${t("Set: {preset} preset, depth {d}, fast first pass on (decided from ±{x}).", { preset: PRESETS[SET.preset].name, d: SET.depth, x: (SET.decisive / 100).toFixed(1) })}${note}`;
  }
  // ---------- Settings file: the same setup on every device ----------
  const DEVICE_KEYS = ["preset", "model", "quick", "quickDepth", "decisive"]; // depend on this computer
  const plain = (v) => JSON.parse(JSON.stringify(v));
  // Settings from a file or from another device are checked value by value before they are used: the page builds
  // HTML from some of them, so only well-formed values of the expected kind get through.
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
  const fin = (v) => typeof v === "number" && Number.isFinite(v);
  const prim = (v) => (typeof v === "string" && v.length <= 200 && !/[<>"'`]/.test(v)) || fin(v) || typeof v === "boolean";
  const SET_CHECK = {
    lang: (v) => typeof v === "string" && /^([a-z]{2,3}(-[A-Za-z]{2,4})?)?$/.test(v),
    username: (v) => typeof v === "string" && (v === "" || NAME_RE.test(v)),
    lichess: (v) => typeof v === "string" && (v === "" || NAME_RE.test(v)),
    accounts: (v) => Array.isArray(v) && v.filter((x) => typeof x === "string" && NAME_RE.test(x)).slice(0, 20),
    source: (v) => ["all", "cc", "li"].includes(v),
    newsSeen: (v) => Array.isArray(v) && v.filter((x) => typeof x === "string" && /^\w{1,20}$/.test(x)).slice(0, 10),
    goal: (v) => v === null || (isObj(v) && typeof v.key === "string" && /^(cc|li):[a-z]{3,15}$/.test(v.key) && fin(v.r) && fin(v.from)),
    favs: (v) => isObj(v) && Object.fromEntries(Object.entries(v).filter(([k, x]) => /^[\w:-]{1,100}$/.test(k) && fin(x)).slice(0, 5000)),
    // widgets unknown here (from a newer version) or malformed drop out, the rest of the layout stays
    widgets: (v) => Array.isArray(v) && v.filter((w) => isObj(w) && WMAP[w.id] && typeof w.on === "boolean" && (w.size === undefined || w.size === "wide" || w.size === "narrow")).slice(0, 60)
      .map((w) => { const o = isObj(w.opt) ? Object.fromEntries(Object.entries(w.opt).filter(([k, x]) => /^\w{1,20}$/.test(k) && prim(x))) : null; return { id: w.id, on: w.on, ...(w.size ? { size: w.size } : {}), ...(o && Object.keys(o).length ? { opt: o } : {}) }; }),
  };
  function cleanSettings(inc) {
    const out = {};
    Object.entries(isObj(inc) ? inc : {}).forEach(([k, v]) => {
      if (!/^\w{1,40}$/.test(k) || DEVICE_KEYS.includes(k)) return;
      if (SET_CHECK[k]) { const c = SET_CHECK[k](v); if (c === true) out[k] = v; else if (c) out[k] = c; return; } // true: as it is, else the cleaned value
      if (k in DEFAULTS && DEFAULTS[k] !== null) { if (typeof v === typeof DEFAULTS[k] && prim(v)) out[k] = v; return; }
      if (prim(v)) out[k] = v; // a setting of a newer version: plain values only
    });
    return out;
  }
  function cleanBoard(b) {
    if (!isObj(b)) return null;
    const out = {};
    ["pieces", "colors", "sounds"].forEach((k) => { if (typeof b[k] === "string" && /^[\w-]{1,30}$/.test(b[k])) out[k] = b[k]; });
    if (fin(b.volume)) out.volume = Math.max(0, Math.min(100, Math.round(b.volume)));
    if (typeof b.sound === "boolean") out.sound = b.sound;
    return out;
  }
  function exportSettings() {
    const settings = plain(SET); DEVICE_KEYS.forEach((k) => delete settings[k]);
    const file = { app: "rechess", kind: "settings", version: 1, exported: new Date().toISOString(), settings, board: KBBoard.prefs(), recentPlayers: recentPlayers() }; // board and sound live in this browser's own storage
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
    a.download = `rechess-settings-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast(t("Settings exported"));
  }
  async function importSettings(text) {
    let f;
    try { f = JSON.parse(text); } catch { toast(t("This file is not a Rechess settings file.")); return; }
    if (!f || f.app !== "rechess" || f.kind !== "settings" || !f.settings || typeof f.settings !== "object" || Array.isArray(f.settings)) { toast(t("This file is not a Rechess settings file.")); return; }
    SET = { ...DEFAULTS, ...SET, ...cleanSettings(plain(f.settings)) };
    await saveSet();
    const b = cleanBoard(f.board); if (b) KBBoard.setPrefs(b);
    if (Array.isArray(f.recentPlayers)) try { localStorage.setItem("kb-recent-players", JSON.stringify(f.recentPlayers.slice(0, 8))); fillRecent(); } catch {}
    if (SET.lang && SET.lang !== KB_I18N.current()) KB_I18N.setLang(SET.lang); // redraws the page itself
    applyPrefs(); updateChip(); route();
    toast(t("Settings imported"));
    if (anyUser()) sync(false);
  }
  // ---------- Sync between devices through a sync server (sync.js does the talking and the encryption) ----------
  // What is synced is the same as in the settings file: all settings but the performance ones, board and sound,
  // the players you looked at. syncAcc: the account on this device, syncBase: the state of the last sync.
  let SACC = null, SBASE = null, SLIST = null, sBusy = false, sPick = "", sChanged = 0;
  const localDoc = () => {
    const settings = plain(SET); DEVICE_KEYS.forEach((k) => delete settings[k]);
    const board = plain(KBBoard.prefs()); delete board.v;
    return { v: 1, settings, board, recent: recentPlayers() };
  };
  async function applyDoc(doc) {
    const keep = Object.fromEntries(DEVICE_KEYS.filter((k) => k in SET).map((k) => [k, SET[k]]));
    SET = { ...DEFAULTS, ...cleanSettings(plain(doc.settings || {})), ...keep };
    await saveSet();
    const b = cleanBoard(doc.board); if (b) KBBoard.setPrefs(b);
    if (Array.isArray(doc.recent)) try { localStorage.setItem("kb-recent-players", JSON.stringify(doc.recent.slice(0, 8))); fillRecent(); } catch {}
    if (SET.lang && SET.lang !== KB_I18N.current()) KB_I18N.setLang(SET.lang); // redraws the page itself
    else { applyPrefs(); updateChip(); if (!customizing && !location.hash.startsWith("#training")) { const y = scrollY; route(); scrollTo(0, y); } }
  }
  const syncErr = (e) => {
    const c = e && e.code;
    return c === "offline" ? t("The sync server cannot be reached.") : c === "decrypt" ? t("The data on the server cannot be read with this ID.") : c === "new-accounts" || c === "rate" ? t("The server gets too many requests from your address. Try again later.")
      : c === "full" ? t("This server takes no new accounts.") : c === "too-big" ? t("The settings are larger than this server allows.") : c === "not-a-server" ? t("There is no Rechess sync server at this address.")
      : t("Sync failed ({code}).", { code: (e && (e.code || e.message)) || "?" });
  };
  async function saveAcc() { await chrome.storage.local.set({ syncAcc: SACC, syncBase: SBASE }); }
  async function syncNow(manual) {
    if (!SACC || sBusy || REAL) return;
    sBusy = true; paintSync();
    try {
      const r = await KBSync.run(SACC, localDoc(), SBASE, SACC.first);
      if (r.changed) await applyDoc(r.doc);
      SBASE = r.doc; SACC = { ...SACC, rev: r.rev, last: Date.now(), err: "" }; delete SACC.first;
      await saveAcc();
      if (manual) toast(r.changed ? t("Synced – settings from another device were applied") : t("Synced"));
    } catch (e) {
      SACC = { ...SACC, err: syncErr(e) }; await saveAcc();
      if (manual) toast(SACC.err);
    }
    sBusy = false; sChanged = 0; paintSync();
  }
  // a change here goes out a few seconds after the last edit; what other devices changed comes in every few minutes
  // and when the page is opened again
  function watchSync() {
    setInterval(() => {
      if (!SACC || sBusy || REAL) return;
      if (KBSync.eq(localDoc(), SBASE)) { sChanged = 0; return; }
      if (!sChanged) sChanged = Date.now(); else if (Date.now() - sChanged > 3000) syncNow();
    }, 2000);
    setInterval(() => { if (document.visibilityState === "visible") syncNow(); }, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && SACC && Date.now() - (SACC.last || 0) > 30000) syncNow(); });
  }
  async function loadSync() {
    const r = await chrome.storage.local.get(["syncAcc", "syncBase"]);
    SACC = r.syncAcc && r.syncAcc.id ? r.syncAcc : null; SBASE = r.syncBase || null;
    watchSync();
    if (SACC) setTimeout(() => syncNow(), 1500);
  }
  const mask = (id) => id.replace(/^(rechess-\w{4})-.*-(\w{4})$/, "$1-••••-••••-••••-••••-••••-$2");
  function accountText(acc) {
    const when = new Date(acc.created || Date.now()).toLocaleString(KB_I18N.locale());
    return [
      t("RECHESS SYNC ACCOUNT"), "",
      t("This file belongs to Rechess, the chess game review at https://rechess.pages.dev/ (browser extension and web app). It holds the ID of your sync account, which keeps your settings the same on all your computers and browsers."), "",
      t("Account ID:"), acc.id, "",
      t("Server: {name}", { name: acc.name || acc.url }), t("Address: {url}", { url: acc.url }), t("Created: {date}", { date: when }), "",
      t("Using it on another device:"),
      "1. " + t("Open the Rechess dashboard (extension or https://rechess.pages.dev/app/) and go to Settings → Sync."),
      "2. " + t("Pick the server above, click “I already have an account” and enter the ID or load this file."),
      "3. " + t("Your settings arrive within a few seconds and stay in step from then on."), "",
      t("Good to know:"),
      "- " + t("Whoever has this ID can read and change your synced settings. Keep it to yourself."),
      "- " + t("There is no password and no e-mail address: if the ID is lost, the account cannot be recovered."),
      "- " + t("Everything is encrypted on your device before it is sent. The server sees neither this ID nor your settings."),
      "- " + t("The same ID works on every Rechess sync server: to move, pick another server in Settings → Sync."),
    ].join("\r\n") + "\r\n";
  }
  function saveAccFile() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([accountText(SACC)], { type: "text/plain;charset=utf-8" }));
    a.download = "rechess-sync-account.txt"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    SACC = { ...SACC, saved: true }; saveAcc(); paintSync(true);
  }
  // the status line in the Sync tab
  function syncStatus() {
    if (!SACC) return "";
    const dot = (c) => `<span class="dot-live" style="background:${c}"></span>`;
    if (sBusy) return `${dot("#f6c043")} ${t("Syncing …")}`;
    if (SACC.err) return `${dot("#fa412d")} ${esc(SACC.err)}`;
    return SACC.last ? `${dot("#81b64c")} ${t("In sync · last sync {date}", { date: new Date(SACC.last).toLocaleString(KB_I18N.locale()) })}` : `${dot("#9ba1bd")} ${t("Not synced yet")}`;
  }
  function paintSync(full) {
    if (!location.hash.startsWith("#settings/sync")) return;
    if (full) { render("settings/sync"); return; }
    const e = $("#syncStatus"); if (e) e.innerHTML = syncStatus();
  }
  const capText = (c) => (c && c.analyses ? t("settings and analyses") : t("settings"));
  // a server below the floors in server/core.js (MIN) is not offered: settings might not fit there
  const fits = (i) => !!(i && i.version === 1 && i.capabilities && i.capabilities.settings && i.limits && i.limits.settingsBytes >= 64 * 1024 && (!i.capabilities.analyses || (i.limits.analysesBytes >= 25 * 1024 * 1024 && i.limits.maxItems >= 2000)));
  const keepText = (i) => { const d = i && i.limits && i.limits.deleteAfterDays; return d ? t("Unused accounts are removed after {n} months.", { n: Math.round(d / 30) }) : t("Keeps accounts until you delete them."); };
  function serverList(current) {
    return `<div class="srv-list" id="srvList" role="radiogroup" aria-label="${esc(t("Sync server"))}">${(SLIST || []).map((s) => `<label class="srv${s.url === sPick ? " on" : ""}">
      <input type="radio" name="srv" value="${esc(s.url)}" ${s.url === sPick ? "checked" : ""}>
      <span class="srv-main"><span class="srv-top"><b>${esc(s.name)}</b>${s.url === current ? `<span class="src-tag">${t("in use")}</span>` : ""}<span class="srv-st" data-st="${esc(s.url)}">${t("checking …")}</span></span>
        ${s.operator || s.location ? `<small class="muted">${esc([s.operator, s.location].filter(Boolean).join(" · "))}</small>` : ""}
        <small class="srv-url">${esc(s.url.replace(/^https:\/\//, ""))}</small><span class="srv-meta" data-meta="${esc(s.url)}"></span></span></label>`).join("") || `<p class="muted">${t("Loading the list of servers …")}</p>`}</div>
      <div class="field" style="margin-top:12px"><label class="t" for="srvOwn">${t("Another server (address)")}</label>
        <div class="row-btns" style="margin:0"><input type="text" id="srvOwn" placeholder="https://sync.example.org" style="flex:1;min-width:220px"><button class="btn" id="srvCheck">${t("Add")}</button></div></div>`;
  }
  async function checkServers() {
    for (const s of SLIST || []) {
      const el = () => document.querySelector(`[data-st="${CSS.escape(s.url)}"]`);
      const meta = () => document.querySelector(`[data-meta="${CSS.escape(s.url)}"]`);
      const paint = () => { const e = el(), m = meta(); if (e) e.innerHTML = s.live; if (m) m.innerHTML = s.meta || ""; };
      if (s.live) { paint(); continue; }
      KBSync.info(s.url).then((i) => {
        s.info = i; if (!s.operator && i.operator) s.operator = i.operator; if (!s.location && i.location) s.location = i.location;
        s.live = fits(i) ? `<span class="up">● ${t("online")}</span>` : `<span class="down">● ${t("not compatible")}</span>`;
        const d = i.limits && i.limits.deleteAfterDays;
        s.meta = fits(i) ? `<em>${esc(capText(i.capabilities))}</em><em title="${esc(keepText(i))}">${esc(d ? t("Unused accounts: {n} months", { n: Math.round(d / 30) }) : t("Accounts are kept"))}</em>` : "";
      }, () => { s.live = `<span class="down">● ${t("not reachable")}</span>`; }).then(paint);
    }
  }
  async function ensureList() {
    if (!SLIST) { SLIST = await KBSync.servers(); if (!sPick) sPick = (SACC && SACC.url) || SLIST[0].url; if (SACC && !SLIST.some((s) => s.url === SACC.url)) SLIST.push({ url: SACC.url, name: SACC.name || SACC.url }); if (location.hash.startsWith("#settings/sync")) render("settings/sync"); }
    checkServers();
  }
  function syncPage() {
    const what = `<details class="sync-what"><summary>${t("What is synced?")}</summary><p class="hint">${t("Synced: all settings, the layout of your overview with the widget settings, your rating goal, favourites, board and sound, and the players you looked at. Performance settings stay on each computer. Analyses are not synced yet.")}</p></details>`;
    if (!SACC) return `<div class="card wide"><h2>${t("Sync between devices")}</h2>
      <p>${t("Your settings on all your devices, encrypted before they leave this one.")}</p>${what}
      <h3 class="srv-h">${t("1. Pick a server")}</h3>${serverList("")}
      <h3 class="srv-h">${t("2. Your account")}</h3>
      <div class="row-btns"><button class="btn primary" id="syncNew">${t("Create a new account")}</button><button class="btn" id="syncHave">${t("I already have an account")}</button></div>
      <div id="syncJoin" hidden><div class="field"><label class="t" for="syncId">${t("Account ID")}</label>
        <div class="row-btns" style="margin:0"><input type="text" id="syncId" placeholder="rechess-XXXX-XXXX-…" spellcheck="false" autocomplete="off" style="flex:1;min-width:260px;font-family:ui-monospace,Consolas,monospace"><button class="btn" id="syncFile">${t("Load account file")}</button><input type="file" id="syncFileIn" accept=".txt,text/plain" hidden></div>
        <div class="hint">${t("Enter the ID from your account file, or load the file itself.")}</div></div>
        <button class="btn primary" id="syncJoinGo">${t("Connect")}</button></div>
      <p class="hint" style="margin-top:16px">${t("Want to run a sync server yourself? It runs on Windows and Linux, with Docker or on Cloudflare: {link}.", { link: `<a href="https://github.com/wladermisch/rechess/tree/main/server#readme" target="_blank" rel="noopener">${t("how to host a server")}</a>` })}</p></div>`;
    const fresh = !SACC.saved ? `<div class="card sync-save wide"><h2>${t("Save your account ID now")}</h2>
      <p>${t("You need it to connect another device. There is no password and no e-mail: without the ID the account cannot be recovered.")}</p>
      <code class="sync-id big">${esc(SACC.id)}</code>
      <div class="row-btns"><button class="btn primary" data-sync="file">${t("Save account file (.txt)")}</button><button class="btn" data-sync="copy">${t("Copy ID")}</button></div></div>` : "";
    return fresh + `<div class="card wide"><h2>${t("Sync between devices")}</h2>
      <p>${t("Connected to {server}.", { server: `<b>${esc(SACC.name || SACC.url)}</b>` })} <span class="muted">${esc(SACC.url)}</span>${SACC.keep ? ` <span class="muted">· ${esc(SACC.keep)}</span>` : ""}</p>
      <p id="syncStatus" class="sync-status">${syncStatus()}</p>${what}
      <div class="field"><label class="t">${t("Account ID")}</label><code class="sync-id" id="syncIdShow">${esc(mask(SACC.id))}</code>
        <div class="row-btns" style="margin-top:8px"><button class="btn sm" data-sync="show">${t("Show")}</button><button class="btn sm" data-sync="copy">${t("Copy ID")}</button><button class="btn sm" data-sync="file">${t("Save account file (.txt)")}</button></div></div>
      <div class="row-btns"><button class="btn primary" data-sync="now">⟳ ${t("Sync now")}</button><button class="btn" data-sync="move">${t("Change server")}</button><button class="btn" data-sync="leave">${t("Disconnect this device")}</button><button class="btn danger" data-sync="delete">${t("Delete account on the server")}</button></div>
      <div id="syncMove" hidden><h3 class="srv-h">${t("Move to another server")}</h3><p class="hint">${t("Your ID stays the same. Your settings are uploaded to the new server; the old one keeps its copy until you delete it there.")}</p>${serverList(SACC.url)}<button class="btn primary" id="syncMoveGo" style="margin-top:12px">${t("Move here")}</button></div></div>`;
  }
  async function pickedServer() {
    const url = KBSync.normUrl(sPick);
    if (!url) throw new Error(t("Pick a server first."));
    let i; try { i = await KBSync.info(url); } catch { throw new Error(t("There is no Rechess sync server at this address.")); }
    if (!fits(i)) throw new Error(t("This server does not meet the minimum limits of Rechess (an older or changed server)."));
    return { url, name: i.name || url, info: i };
  }
  function bindSync() {
    if (!$("#syncNew") && !$("[data-sync]")) return;
    ensureList();
    const list = $("#srvList");
    if (list) list.onchange = (e) => { if (e.target.name === "srv") { sPick = e.target.value; document.querySelectorAll(".srv").forEach((l) => l.classList.toggle("on", l.querySelector("input").checked)); } };
    const own = $("#srvCheck");
    if (own) own.onclick = async () => {
      const url = KBSync.normUrl($("#srvOwn").value);
      if (!url) { toast(t("Enter an https:// address.")); return; }
      try { const i = await KBSync.info(url); SLIST = SLIST || []; if (!SLIST.some((s) => s.url === url)) SLIST.push({ url, name: i.name || url, operator: i.operator, location: i.location }); sPick = url; render("settings/sync"); ensureList(); }
      catch { toast(t("There is no Rechess sync server at this address.")); }
    };
    const go = async (id, first) => {
      try {
        const s = await pickedServer();
        SACC = { id, url: s.url, name: s.name, keep: keepText(s.info), created: Date.now(), rev: 0, first, saved: first === "remote" };
        SBASE = null; await saveAcc();
        render("settings/sync"); await syncNow(true);
      } catch (e) { toast(e.message); }
    };
    const nw = $("#syncNew"); if (nw) nw.onclick = async () => go(await KBSync.newId(), "local");
    const hv = $("#syncHave"); if (hv) hv.onclick = () => { $("#syncJoin").hidden = false; $("#syncId").focus(); };
    const fb = $("#syncFile"); if (fb) fb.onclick = () => $("#syncFileIn").click();
    const fi = $("#syncFileIn");
    if (fi) fi.onchange = async (e) => {
      const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return;
      const text = await f.text(), id = await KBSync.parseId(text);
      if (!id) { toast(t("No valid account ID in this file.")); return; }
      $("#syncId").value = id;
      const m = /https?:\/\/[^\s)]+/g, urls = (text.match(m) || []).map(KBSync.normUrl).filter((u) => u && !/rechess\.pages\.dev/.test(u));
      if (urls[0]) { sPick = urls[0]; SLIST = SLIST || []; if (!SLIST.some((s) => s.url === urls[0])) SLIST.push({ url: urls[0], name: urls[0] }); document.querySelectorAll('#srvList input[name="srv"]').forEach((r) => { r.checked = r.value === sPick; r.closest(".srv").classList.toggle("on", r.checked); }); }
      toast(t("Account file read"));
    };
    const jg = $("#syncJoinGo");
    if (jg) jg.onclick = async () => { const id = await KBSync.parseId($("#syncId").value); if (!id) { toast(t("This is not a valid account ID. Check it for typos.")); return; } go(id, "remote"); };
    document.querySelectorAll("[data-sync]").forEach((b) => (b.onclick = async () => {
      const k = b.dataset.sync;
      if (k === "now") syncNow(true);
      else if (k === "show") { const e = $("#syncIdShow"); const shown = e.textContent === SACC.id; e.textContent = shown ? mask(SACC.id) : SACC.id; b.textContent = shown ? t("Show") : t("Hide"); }
      else if (k === "copy") { try { await navigator.clipboard.writeText(SACC.id); toast(t("ID copied")); SACC = { ...SACC, saved: true }; saveAcc(); } catch { toast(t("Copying is not allowed here – select the ID and copy it by hand.")); } }
      else if (k === "file") saveAccFile();
      else if (k === "move") { $("#syncMove").hidden = !$("#syncMove").hidden; }
      else if (k === "leave") {
        if (!confirm(t("Disconnect this device? The account and its data on the server stay; you can connect again with your ID."))) return;
        SACC = null; SBASE = null; await chrome.storage.local.remove(["syncAcc", "syncBase"]); render("settings/sync"); toast(t("Disconnected"));
      } else if (k === "delete") {
        if (!confirm(t("Delete the account and all its data on {server}? The settings on this device stay. This cannot be undone.", { server: SACC.name || SACC.url }))) return;
        try { await KBSync.remove(SACC); SACC = null; SBASE = null; await chrome.storage.local.remove(["syncAcc", "syncBase"]); render("settings/sync"); toast(t("Account deleted on the server")); }
        catch (e) { toast(syncErr(e)); }
      }
    }));
    const mg = $("#syncMoveGo");
    if (mg) mg.onclick = async () => {
      try {
        const s = await pickedServer();
        if (s.url === SACC.url) { toast(t("This is the server in use.")); return; }
        SACC = { ...SACC, url: s.url, name: s.name, keep: keepText(s.info), rev: 0, first: "local", err: "" }; SBASE = null; await saveAcc();
        render("settings/sync"); await syncNow(true);
      } catch (e) { toast(e.message); }
    };
  }
  function bindSettings() {
    bindSync();
    const on = (id, ev, fn) => { const e = $(id); if (e) e.addEventListener(ev, fn); }; // only the open tab is in the page
    document.querySelectorAll("[data-settab]").forEach((b) => (b.onclick = () => { location.hash = "#settings/" + b.dataset.settab; }));
    if ($("#cacheN")) chrome.storage.local.get("fgr-poscache").then((r) => { const e = $("#cacheN"); if (e) e.textContent = Object.keys(r["fgr-poscache"] || {}).length; });
    if ($("#boardPrefs")) KBBoard.settings($("#boardPrefs"), toast);
    on("#tourAgain", "click", () => { location.hash = "#overview"; setTimeout(startTour, 500); });
    on("#showKofi", "change", (e) => { SET.showKofi = e.target.checked; saveSet(); applyPrefs(); toast(t("Saved")); });
    on("#showNav", "change", (e) => { SET.showNav = e.target.checked; saveSet(); toast(t("Saved")); });
    on("#updNotice", "change", (e) => { SET.updNotice = e.target.checked; saveSet(); if (!e.target.checked) $("#updBar").hidden = true; toast(t("Saved")); });
    on("#updCheck", "click", async (e) => { e.target.disabled = true; await renderExtTab(true); e.target.disabled = false; toast(t("Checked")); });
    on("#extForget", "click", async () => { await KBUpdater.forget(); toast(t("Folder forgotten")); renderExtTab(false); });
    on("#extReload", "click", () => chrome.runtime.reload());
    if ($("#extVer")) renderExtTab(false);
    on("#lang", "change", async (e) => { SET.lang = e.target.value; KB_I18N.setLang(SET.lang); await saveSet(); applyLang(); route(); });
    on("#depth", "input", (e) => { SET.depth = +e.target.value; $("#depthVal").textContent = SET.depth; $("#depthInfo").textContent = depthInfo(SET.depth); });
    on("#depth", "change", () => { saveSet(); toast(t("Depth saved")); });
    on("#autoTune", "click", autoTune);
    on("#hideEngineRow", "change", (e) => { SET.hideEngineRow = e.target.checked; saveSet(); toast(t("Saved")); });
    on("#maiaOn", "change", (e) => { SET.maia = e.target.checked; saveSet(); toast(t("Saved")); });
    on("#model", "change", async (e) => {
      const id = e.target.value;
      if (await KBEngines.installed(id)) { SET.model = id; saveSet(); toast(t("Model saved")); }
      renderEng();
    });
    renderEng();
    on("#username", "change", async (e) => {
      SET.username = e.target.value.trim(); await saveSet(); updateChip(); toast(t("Account saved")); sync(true);
    });
    on("#liname", "change", async (e) => {
      try { SET.lichess = await tttToLichess(e.target.value.trim()); } catch (ex) { toast(ex.message); return; }
      e.target.value = SET.lichess; await saveSet(); updateChip(); toast(t("Account saved")); sync(false);
    });
    on("#months", "change", (e) => { SET.historyMonths = +e.target.value; saveSet(); toast(t("Saved – takes effect on the next sync")); });
    on("#syncNow", "click", () => sync(false));
    on("#syncFull", "click", () => { SYNC = { months: {} }; sync(true); });
    on("#quick", "change", (e) => { SET.quick = e.target.checked; saveSet(); toast(t("Saved")); });
    on("#decisive", "input", (e) => { SET.decisive = +e.target.value; $("#decVal").textContent = "±" + (SET.decisive / 100).toFixed(1); });
    on("#decisive", "change", () => { saveSet(); toast(t("Saved")); });
    document.querySelectorAll(".mode").forEach((m) => (m.onclick = () => {
      SET.preset = m.dataset.k; saveSet();
      document.querySelectorAll(".mode").forEach((x) => x.classList.toggle("sel", x === m)); toast(t("Performance: {name}", { name: PRESETS[SET.preset].name }));
    }));
    on("#clrCache", "click", async () => { await chrome.storage.local.remove("fgr-poscache"); render("settings"); toast(t("Cache cleared")); });
    on("#clrGames", "click", async () => { if (confirm(t("Delete all deep analyses?"))) { await chrome.storage.local.set({ games: {}, deleted: Object.keys(GAMES).slice(-2000) }); GAMES = {}; await chrome.storage.local.remove(Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("rv:"))); render("settings"); toast(t("Deleted")); } });
    on("#clrHist", "click", async () => { if (confirm(t("Delete the loaded history? It can be reloaded at any time."))) { HIST = {}; SYNC = { months: {} }; PROFILE = null; LIPROFILE = null; await chrome.storage.local.remove(["hist", "sync", "profile", "liprofile"]); render("settings"); toast(t("Deleted")); } });
    on("#setExport", "click", exportSettings);
    on("#setImport", "click", () => $("#setFile").click());
    on("#setFile", "change", async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) importSettings(await f.text()); });
    on("#reset", "click", async () => { SET = { ...DEFAULTS }; await saveSet(); render("settings"); toast(t("Reset")); });
  }

  // ---------- Erklärungen ----------
  const RULES = tmap({
    brilliant: "A strong piece sacrifice that is still (almost) the best move and does not worsen the position.",
    great: "The best move, clearly better than every alternative – often the only good move.",
    tricky: "Not the best move, but a sacrifice or threat that leaves your opponent only one good reply. Very rare.",
    best: "Matches the engine's first choice.", excellent: "Almost as good as the best move (loses ≤ 2% win chance).",
    good: "Solid, small loss (≤ 5%).", book: "A typical opening move in a balanced position (heuristic, not a real opening database).",
    inaccuracy: "Loses 5–10% win chance.", mistake: "Loses 10–20% win chance.",
    miss: "A mistake right after an opponent's mistake – the chance was not used.", blunder: "Loses more than 20% win chance.",
  });
  // ---------- Update notice (looks at the latest GitHub release, at most once an hour) ----------
  const vnum = (v) => String(v).replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  const vNewer = (a, b) => { const x = vnum(a), y = vnum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  // what runs, what lies in the folder, and the newest release (asked at most once an hour unless forced)
  async function updState(force) {
    const cur = chrome.runtime.getManifest().version;
    let disk = null;
    try { disk = (await (await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" })).json()).version; } catch { /* not readable: skip */ }
    const { upd } = await chrome.storage.local.get("upd");
    let info = upd, err = "";
    if (force || !info || Date.now() - info.at > 3600e3) {
      try {
        const r = await fetch("https://api.github.com/repos/wladermisch/rechess/releases/latest", { headers: { Accept: "application/vnd.github+json" } });
        if (!r.ok) throw new Error("GitHub " + r.status);
        const d = await r.json(); info = { at: Date.now(), tag: d.tag_name, url: d.html_url, dismissed: upd && upd.tag === d.tag_name ? upd.dismissed : false };
        await chrome.storage.local.set({ upd: info });
      } catch (e) { err = e instanceof TypeError ? t("No connection to GitHub.") : e.message; }
    }
    return { cur, disk, info, err };
  }
  // the extension tab of the settings: versions, a manual check, the remembered folder
  async function renderExtTab(force) {
    const box = $("#extVer"); if (!box) return;
    const S = await updState(force), U = window.KBUpdater, type = U ? await U.installType() : null, unpacked = type === "development", canWrite = U ? await U.available() : false;
    const latest = S.info && S.info.tag ? S.info.tag.replace(/^v/, "") : null;
    const rows = [[t("Running"), S.cur], [t("In the folder"), S.disk || "–"], [t("Newest release"), latest || "–"], [t("Installed as"), unpacked ? t("unpacked folder") : type ? t("from a store") : "–"]];
    const state = S.disk && vNewer(S.disk, S.cur) ? t("A newer version is already in the folder. Restart the extension to use it.")
      : latest && vNewer(latest, S.cur) ? t("Rechess {v} is available.", { v: latest }) : latest ? t("Rechess is up to date.") : S.err || "";
    box.innerHTML = `<dl class="ext-dl">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl><p class="${latest && vNewer(latest, S.cur) ? "up" : "muted"}">${esc(state)}${S.info && S.info.at ? ` <span class="muted">· ${t("Last checked {time}", { time: new Date(S.info.at).toLocaleString(KB_I18N.locale(), { dateStyle: "short", timeStyle: "short" }) })}</span>` : ""}</p>`;
    const act = $("#updAct"); act.innerHTML = "";
    if (S.disk && vNewer(S.disk, S.cur)) { act.innerHTML = `<button class="btn" id="updRel">${t("Reload now")}</button>`; $("#updRel").onclick = async () => { await chrome.storage.local.set({ updDone: S.disk }); chrome.runtime.reload(); }; }
    else if (latest && vNewer(latest, S.cur) && unpacked && !canWrite) act.innerHTML = `<a class="btn" href="${esc(S.info.url || "https://github.com/wladermisch/rechess/releases/latest")}" target="_blank" rel="noopener">${t("Download manually")}</a>`; // this browser can't write to the folder
    else if (latest && vNewer(latest, S.cur) && canWrite) {
      act.innerHTML = `<button class="btn" id="updRun">${t("Update now")}</button>`;
      $("#updRun").onclick = runUpdate;
    }
    const f = $("#extFolder"), name = U ? await U.folderName() : null;
    if (f) f.innerHTML = `<p>${!unpacked ? t("Installed from a store: the store updates Rechess by itself.") : !canWrite ? t("This browser can't write to the folder. Replace the files by hand and restart the extension.") : name ? t("Remembered folder: {name}", { name: `<b>${esc(name)}</b>` }) : t("No folder remembered yet. Chrome asks for it at the first update.")}</p>`;
    const fg = $("#extForget"); if (fg) fg.disabled = !name;
  }
  // "Update now" (from the notice or the settings): runs in Settings → Extension, with a progress bar.
  // Started straight from the click, because Chrome only asks for the folder right after one.
  let updating = false;
  async function runUpdate() {
    const U = window.KBUpdater; if (!U || updating) return;
    if (location.hash !== "#settings/extension") { history.replaceState(null, "", "#settings/extension"); render("settings/extension"); }
    const box = $("#updProg"); if (!box) return;
    const bar = box.querySelector("i"), msg = box.querySelector(".upd-msg"), btns = () => document.querySelectorAll("#updCheck, #updRun, #updRel");
    updating = true; $("#updBar").hidden = true; box.hidden = false; box.classList.remove("err"); bar.style.width = "0%";
    btns().forEach((b) => (b.disabled = true)); box.scrollIntoView({ block: "center", behavior: "smooth" });
    const say = (m) => (msg.textContent = m), prog = (f, m) => { bar.style.width = (f * 100).toFixed(1) + "%"; if (m) msg.textContent = m; };
    try { await U.run(say, prog); }
    catch (e) {
      box.classList.add("err"); bar.style.width = "100%";
      say(e && e.name === "AbortError" ? t("Update cancelled. Nothing was changed.") : t("Update failed: {msg}", { msg: (e && e.message) || e }));
      btns().forEach((b) => (b.disabled = false)); updating = false;
    }
  }
  async function checkUpdate() {
    if (window.KB_WEB) return;
    const { updNote } = await chrome.storage.local.get("updNote");
    if (updNote) { await chrome.storage.local.remove("updNote"); toast(t("Rechess was updated to {v}.", { v: updNote })); }
    const cur = chrome.runtime.getManifest().version, num = (v) => String(v).replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
    const newer = (a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
    // files replaced by hand but the extension not reloaded: the folder already holds a newer version than the one running
    let disk = null;
    try { disk = (await (await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" })).json()).version; } catch { /* not readable: skip */ }
    if (disk && newer(disk, cur)) {
      $("#updText").textContent = t("Rechess {v} is already in your folder, but {c} is still running. Reload the extension to start it.", { v: disk, c: cur });
      const go = $("#updGo"); go.hidden = false; go.textContent = t("Reload now");
      go.onclick = async () => { await chrome.storage.local.set({ updDone: disk }); chrome.runtime.reload(); };
      $("#updLink").hidden = true; $("#updClose").onclick = () => ($("#updBar").hidden = true);
      $("#updBar").hidden = false;
      return;
    }
    if (SET.updNotice === false) return;
    const { info } = await updState(false);
    if (!info || info.dismissed || !newer(info.tag, cur)) return;
    $("#updText").textContent = t("Rechess {v} is available (you have {c}).", { v: info.tag.replace(/^v/, ""), c: cur });
    const a = $("#updLink"); a.href = /^https:\/\/github\.com\//.test(info.url) ? info.url : "https://github.com/wladermisch/rechess/releases/latest"; a.textContent = t("Download update");
    $("#updClose").onclick = async () => { $("#updBar").hidden = true; await chrome.storage.local.set({ upd: { ...info, dismissed: true } }); };
    $("#updBar").hidden = false;
    // an unpacked copy can update itself: one click, the files in its folder are replaced and it restarts
    const U = window.KBUpdater;
    if (U && (await U.available())) {
      const go = $("#updGo");
      go.hidden = false; go.textContent = t("Update now"); a.textContent = t("Download manually");
      go.onclick = runUpdate; // the update runs in Settings → Extension, with a progress bar
    }
  }

  // ---------- Router ----------
  let lastHash = "";
  function render(hash) {
    const parts = hash.split("/"), [view, sub] = parts;
    let v = TITLES[view] ? view : "overview";
    if (v === "player") {
      let name = parts.slice(2).join("/"); try { name = decodeURIComponent(name); } catch {}
      if ((sub === "cc" || sub === "li") && NAME_RE.test(name)) { guestFor(sub, name); enterGuest(); } else v = "overview";
    }
    if (v !== "player") leaveGuest();
    const ps = $("#pSearch"); if (ps) ps.style.display = v === "settings" ? "none" : ""; // looking up players has nothing to do with the settings
    document.querySelectorAll(".view").forEach((s) => (s.hidden = s.id !== "view-" + v));
    document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.view === v));
    const [ttl, desc] = titleOf(v); $("#pageTitle").textContent = v === "player" ? GUEST.name : ttl; $("#pageSub").textContent = desc;
    if (v !== "training" && TRAINING.isOpen() && hash !== lastHash) TRAINING.close(true); // browser back while a puzzle is open
    if (v !== "training") TRAINING.stopBackground();
    lastHash = hash;
    $("#view-" + v).innerHTML = { overview: viewOverview, performance: viewPerformance, training: () => TRAINING.view(sub), games: () => viewGames(sub), settings: () => viewSettings(sub), player: viewPlayer }[v]();
    updateChip();
    if (v === "games") bindGames();
    if (v === "performance") bindPerformance();
    if (v === "training") TRAINING.bind($("#view-training"));
    if (v === "settings") bindSettings();
    if (v === "overview") bindOverview();
    if (v === "player") bindPlayer();
    bindBatch();
    animate(v);
  }
  // ---------- First visit: a short guided tour (tour.js) ----------
  function startTour() {
    const steps = [
      { title: t("Welcome to Rechess"), text: t("Rechess reviews your games with Stockfish on your own computer. A quick tour of the most important places – it takes half a minute.") },
      { sel: ".card.latest .btn.primary", title: t("Analyse your latest game"), text: t("One click and every move is rated: best, mistake, blunder, with the better move, an evaluation bar and your accuracy.") },
      { sel: '#nav a[data-view="performance"]', title: t("Performance"), text: t("Your blunders and brilliant moves from all analysed games, sorted by opening, middlegame and endgame.") },
      { sel: '#nav a[data-view="training"]', title: t("Training"), text: t("A daily puzzle, a coach to play against, your own mistakes as exercises, openings and endgames.") },
      { sel: "#custBtn", title: t("Make the overview yours"), text: t("Turn widgets on and off, drag them into order and make them wide or narrow.") },
      { sel: "#pSearch", title: t("Look at other players"), text: t("Ratings, statistics and games of any chess.com or Lichess player. A click on an opponent's name works too.") },
      window.KB_WEB
        ? { sel: "#accChip", title: t("Share and keep going"), text: t("In every analysis, Share copies a link that opens it for anyone, no account needed. Your accounts and settings are up here.") }
        : { title: t("On chess.com"), text: t("Open a finished game on chess.com: the Rechess panel appears next to the board and rates every move. Your own moves on the board are rated too, and ⤴ copies a link to share the analysis.") },
      // last: the offer to sync right away (skipped if this device is connected already)
      ...(SACC ? [] : [{ sel: '#nav a[data-view="settings"]', title: t("Rechess on all your devices"), text: t("Sync your settings, overview and favourites to your other computers and browsers. It takes a minute and is encrypted on this device."), action: { label: t("Set up sync"), run: () => { location.hash = "#settings/sync"; } } }]),
    ];
    KBTour.start(steps, { onDone: () => { SET.tourDone = true; saveSet(); } });
  }
  function maybeTour() {
    if (SET.tourDone || REAL || !anyUser() || !window.KBTour || KBTour.isOpen() || location.hash.slice(1).split("/")[0] !== "overview" && location.hash) return;
    if (!document.querySelector("#view-overview .wgrid")) return; // still loading
    setTimeout(() => { if (!SET.tourDone && !KBTour.isOpen() && !REAL && document.querySelector("#view-overview .wgrid")) startTour(); }, 700);
  }
  function bindOverview() {
    maybeTour();
    bindNews();
    bindCustomize();
    if (!customizing) bindFavs($("#view-overview"), () => { const y = scrollY; route(); scrollTo(0, y); });
    document.querySelectorAll("[data-daily-tile]").forEach((b) => (b.onclick = () => { if (TRAINING.dailyDone()) goTraining("daily"); else TRAINING.openDaily(); }));
    document.querySelectorAll(".profile img").forEach((i) => (i.onerror = () => (i.style.visibility = "hidden")));
    const P = $("#fPeriod"), M = $("#fMode");
    if (P) { P.onchange = () => { filt.period = P.value; route(); }; M.onchange = () => { filt.mode = M.value; route(); }; }
    const S = $("#fSrc"); if (S) S.onchange = () => { SET.source = S.value; saveSet(); route(); };
    const ml = $("#manualLiBtn");
    if (ml) ml.onclick = async () => {
      let v = $("#manualLi").value.trim(); if (!v) return;
      try { v = await tttToLichess(v); } catch (ex) { toast(ex.message); return; }
      SET.lichess = v; await saveSet(); updateChip(); route(); sync(true);
    };
    const mb = $("#manualBtn");
    if (mb) mb.onclick = async () => {
      const v = $("#manualUser").value.trim(); if (!v) return;
      SET.username = v; await saveSet(); updateChip(); route(); sync(true);
    };
  }
  const route = () => render(location.hash.slice(1) || "overview");
  $("#accChip").onclick = (e) => { e.stopPropagation(); const m = $("#accMenu"); m.hidden = !m.hidden; $("#accChip").setAttribute("aria-expanded", String(!m.hidden)); if (!m.hidden) renderAccountMenu(); };
  document.addEventListener("click", (e) => { if (!e.target.closest("#accWrap")) closeMenu(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
  // a new page cross-fades into the old one (View Transitions); within a page (filters, customising) it is drawn at once
  let shownView = "";
  window.addEventListener("hashchange", () => {
    const v = location.hash.slice(1).split("/")[0] || "overview", other = v !== shownView;
    shownView = v;
    if (other && document.startViewTransition && !REDUCED && !(window.KBTour && KBTour.isOpen())) document.startViewTransition(route); else route();
  });
  bindSearch();
  $("#syncBtn").onclick = () => (anyUser() ? sync(false) : toast(t("No account connected")));

  function applyPrefs() { $("#kofiBtn").style.display = SET.showKofi === false ? "none" : ""; }
  function applyLang() { KB_I18N.applyDom(); updateChip(); applyPrefs(); }
  KB_I18N.onChange(() => { SET.lang = KB_I18N.current(); applyLang(); route(); });
  Promise.all([load(), KB_I18N.ready]).then(() => {
    KB_I18N.setLang(SET.lang || (KB_I18N.browserLang ? KB_I18N.browserLang() : "en")); SET.lang = KB_I18N.current(); applyLang(); // the browser language until the user picks one
    route(); checkUpdate(); loadSync();
    requestAnimationFrame(() => document.documentElement.classList.add("kb-ready")); // the page shows once it is filled and translated
    // Beim Öffnen automatisch abgleichen, wenn Daten älter als 15 Minuten sind
    if (anyUser() && (!SYNC.last || Date.now() - SYNC.last > 5 * 60 * 1000 || (SYNC.user || "") !== user() || (SYNC.li || "") !== liUser())) sync((SYNC.user || "") !== user());
  });
  chrome.storage.onChanged.addListener(async (ch) => {
    if (REAL) { if (ch.settings && ch.settings.newValue) REAL.SET = { ...DEFAULTS, ...ch.settings.newValue }; if (ch.account || ch.games || ch.liaccount) { leaveGuest(); await load(); route(); } return; }
    if (ch.settings && ch.settings.newValue) SET = { ...DEFAULTS, ...ch.settings.newValue }; // changed in the panel on chess.com
    if (batch && batch.running) return;
    if (ch.account || ch.games || ch.liaccount) { await load(); if (!location.hash.startsWith("#settings") && !location.hash.startsWith("#training")) route(); } // Training redraws itself
    // a name just detected on chess.com or lichess.org: load its games right away
    if ((ch.account || ch.liaccount) && anyUser() && ((SYNC.user || "") !== user() || (SYNC.li || "") !== liUser())) sync(false);
  });
})();
