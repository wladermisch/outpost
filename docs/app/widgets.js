// Overview widgets for the phone app: the same cards as on the computer dashboard, in one column. "Customise" works
// on the widgets themselves: hidden ones stay greyed out in their place, each has move, hide and settings buttons,
// and they can be dragged by their bar. Kept in localStorage: kb-mwidgets (order, on/off, settings of each widget),
// kb-mperiod (the period of the overview), kb-mgoal (the rating goal).
window.KBWidgets = (() => {
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const f1 = (v) => (v == null ? "–" : (Math.round(v * 10) / 10).toLocaleString(KB_I18N.locale()));
  const LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  const RES_COL = { w: "#5fd39a", d: "#8d96a8", l: "#ff6b6b" };
  const MODES = () => ({ rapid: t("Rapid"), blitz: t("Blitz"), bullet: t("Bullet"), daily: t("Daily"), classical: t("Classical") });
  const HOW = () => ({
    checkmated: t("Checkmate"), resigned: t("Resignation"), timeout: t("Timeout"), abandoned: t("Abandoned"), agreed: t("Draw agreed"),
    repetition: t("Repetition"), stalemate: t("Stalemate"), insufficient: t("Insufficient material"), "50move": t("50-move rule"),
    timevsinsufficient: t("Timeout vs. insufficient material"), win: t("Win"),
  });

  const LIST = [
    { id: "goal", name: "Rating goal", desc: "Set a target rating and follow your progress." },
    { id: "form", name: "Recent form", desc: "Your last ten games at a glance and your streaks." },
    { id: "kpis", name: "Key figures", desc: "Games, win rate, accuracy and game length." },
    { id: "trend", name: "Rating history", desc: "How your rating developed in the period." },
    { id: "opponents", name: "Stronger and weaker opponents", desc: "How you score against higher and lower rated players." },
    { id: "accTrend", name: "Accuracy trend", desc: "The accuracy of your reviewed games over time." },
    { id: "heat", name: "Activity", desc: "On which days you played." },
    { id: "results", name: "Results", desc: "Wins, draws and losses as a ring.", off: 1 },
    { id: "weekday", name: "Weekdays", desc: "Your win rate per weekday.", off: 1 },
    { id: "hours", name: "Time of day", desc: "Your win rate at night, in the morning, afternoon and evening.", off: 1 },
    { id: "colors", name: "White and Black", desc: "Results and favourite openings per colour.", off: 1 },
    { id: "rivals", name: "Frequent opponents", desc: "The players you meet most often and your score against them.", off: 1 },
    { id: "bestWins", name: "Best wins", desc: "Your wins against the highest rated opponents.", off: 1 },
    { id: "length", name: "Game length", desc: "Your win rate in short and long games.", off: 1 },
    { id: "openings", name: "Openings", desc: "Your most played openings and how they go." },
    { id: "endings", name: "How games end", desc: "Checkmate, resignation, time – how you win and lose." },
  ];
  const MAP = Object.fromEntries(LIST.map((w) => [w.id, w]));
  const order = () => {
    const saved = LS.get("kb-mwidgets", null);
    const o = Array.isArray(saved) ? saved.filter((w) => w && MAP[w.id] && typeof w.on === "boolean") : [];
    LIST.forEach((w, i) => { if (!o.some((x) => x.id === w.id)) o.splice(Math.min(i, o.length), 0, { id: w.id, on: !w.off }); });
    return o;
  };
  // the period of the whole overview, and the widgets' own periods (same choices as on the computer, up to a year)
  const PERIODS = () => [["30", t("30 days")], ["90", t("90 days")], ["365", t("12 months")]];
  const period = () => { const p = String(LS.get("kb-mperiod", "90")); return PERIODS().some(([v]) => v === p) ? p : "90"; };
  const OWN = () => ["period", t("Period"), [["", t("Like the overview")], ["10", t("10 days")], ["30", t("30 days")], ["90", t("90 days")], ["365", t("12 months")], ["g20", t("Last {n} games", { n: 20 })], ["g50", t("Last {n} games", { n: 50 })], ["g100", t("Last {n} games", { n: 100 })]], ""];
  const NUM = (list, d) => ["n", t("Shown"), list.map((n) => [n, String(n)]), d];
  const OPTS = {
    openings: () => [NUM([3, 5, 8, 10], 6), ["sort", t("Sort by"), [["n", t("Most played")], ["win", t("Win rate")], ["acc", t("Accuracy")]], "n"], ["color", t("Colour"), [["all", t("Both")], ["w", t("White")], ["b", t("Black")]], "all"], OWN()],
    bestWins: () => [["by", t("Sort by"), [["oR", t("Opponent rating")], ["acc", t("Accuracy")], ["gap", t("Rating gap")]], "oR"], NUM([3, 5, 8], 5), OWN()],
    rivals: () => [NUM([4, 6, 10], 6), ["sort", t("Sort by"), [["n", t("Games")], ["score", t("Score")]], "n"], OWN()],
    form: () => [NUM([5, 10, 15, 20], 10)],
    heat: () => [["weeks", t("Weeks"), [[13, "13"], [26, "26"], [52, "52"]], 13]],
    trend: () => [["mode", t("Mode"), [["", t("Most played")], ...Object.entries(MODES())], ""], OWN()],
    accTrend: () => [OWN()], kpis: () => [OWN()], opponents: () => [OWN()], results: () => [OWN()], weekday: () => [OWN()],
    hours: () => [OWN()], colors: () => [OWN()], length: () => [OWN()], endings: () => [OWN()],
  };
  function opt(id) {
    const w = order().find((x) => x.id === id), o = (w && w.opt) || {}, out = {};
    (OPTS[id] ? OPTS[id]() : []).forEach(([k, , ch, d]) => { const c = ch.find(([v]) => String(v) === String(o[k])); out[k] = c ? c[0] : d; });
    return out;
  }
  // how many days of games the overview needs: its period, or longer if a widget asks for more
  function need() {
    let d = +period();
    order().forEach((w) => { if (!w.on) return; const p = opt(w.id).period; if (/^\d+$/.test(p || "")) d = Math.max(d, +p); if (w.id === "heat") d = Math.max(d, opt("heat").weeks * 7); });
    return Math.min(d, 366);
  }
  const listFor = (games, p) => {
    if (/^g\d+$/.test(p)) return games.slice(0, +p.slice(1));
    const since = Date.now() / 1000 - (+p || +period()) * 86400;
    return games.filter((g) => g.t >= since);
  };

  // ---------- charts (plain SVG, sized for a phone) ----------
  function lineChart(values, { w = 360, h = 170, step = 10, color = "#8f9bff" } = {}) {
    if (values.length < 2) return `<p class="muted">${t("Not enough data for a trend.")}</p>`;
    if (values.length > 120) { const k = Math.ceil(values.length / 120); values = values.filter((_, i) => i % k === 0 || i === values.length - 1); }
    const pad = { l: 34, r: 6, t: 8, b: 10 };
    const lo = Math.min(...values), hi = Math.max(...values);
    const min = Math.floor((lo - step * 0.3) / step) * step, max = Math.max(Math.ceil((hi + step * 0.3) / step) * step, min + step);
    const X = (i) => pad.l + (i / (values.length - 1)) * (w - pad.l - pad.r), Y = (v) => pad.t + (1 - (v - min) / (max - min)) * (h - pad.t - pad.b);
    const line = values.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
    const grid = [min, (min + max) / 2, max].map((v) => `<line x1="${pad.l}" x2="${w - pad.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#262c50"/><text x="2" y="${Y(v) + 4}">${Math.round(v)}</text>`).join("");
    const dots = values.length <= 30 ? values.map((v, i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="3" fill="#131734" stroke="${color}" stroke-width="2"/>`).join("") : "";
    const id = "wg" + Math.random().toString(36).slice(2, 7);
    return `<svg class="w-chart" viewBox="0 0 ${w} ${h}" width="100%"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".32"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
      ${grid}<polygon points="${pad.l},${h - pad.b} ${line} ${w - pad.r},${h - pad.b}" fill="url(#${id})"/><polyline points="${line}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linejoin="round"/>${dots}</svg>`;
  }
  function donut(parts, size = 120) {
    const tot = parts.reduce((s, p) => s + p.v, 0), r = 48, C = 2 * Math.PI * r;
    let off = 0;
    const arcs = parts.map((p) => { const len = tot ? (p.v / tot) * C : 0, s = `<circle r="${r}" cx="60" cy="60" fill="none" stroke="${p.c}" stroke-width="16" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 60 60)"/>`; off += len; return s; }).join("");
    return `<svg viewBox="0 0 120 120" width="${size}" height="${size}"><circle r="${r}" cx="60" cy="60" fill="none" stroke="#262c50" stroke-width="16"/>${arcs}<text x="60" y="66" text-anchor="middle" style="fill:#fff;font-size:21px;font-weight:800">${tot}</text></svg>`;
  }
  function heatmap(list, weeks = 13) {
    const cell = weeks > 30 ? 9 : 13, gap = weeks > 30 ? 2 : 3, byDay = {};
    list.forEach((g) => { const d = new Date(g.t * 1000).toDateString(); byDay[d] = (byDay[d] || 0) + 1; });
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const start = new Date(today); start.setDate(today.getDate() - ((today.getDay() + 6) % 7) - (weeks - 1) * 7);
    const max = Math.max(1, ...Object.values(byDay));
    let s = "";
    for (let w = 0; w < weeks; w++) for (let d = 0; d < 7; d++) {
      const day = new Date(start); day.setDate(start.getDate() + w * 7 + d);
      if (day > today) continue;
      const n = byDay[day.toDateString()] || 0;
      s += `<rect x="${w * (cell + gap) + 30}" y="${d * (cell + gap)}" width="${cell}" height="${cell}" rx="3" fill="${n ? `rgba(122,136,255,${(0.25 + 0.75 * (n / max)).toFixed(2)})` : "#1d2246"}"><title>${day.toLocaleDateString(KB_I18N.locale())}: ${t(n === 1 ? "{n} game" : "{n} games", { n })}</title></rect>`;
    }
    const lbl = [t("Mon"), t("Wed"), t("Fri")].map((l, i) => `<text x="0" y="${i * 2 * (cell + gap) + 10}">${esc(l)}</text>`).join("");
    return `<svg class="w-chart" viewBox="0 0 ${weeks * (cell + gap) + 30} ${7 * (cell + gap)}" width="100%">${lbl}${s}</svg>`;
  }
  const bars = (items, color = "#8f9bff") => `<div class="w-bars">${items.map((it) => `<div class="w-bar"><div class="track"><div class="fill" style="height:${it.v == null ? 0 : Math.max(2, it.v)}%;background:${color}"></div></div><b>${it.v == null ? "–" : it.v + "%"}</b><small>${esc(it.l)}</small></div>`).join("")}</div>`;
  const wdl = (L) => { const W = L.filter((g) => g.res === "w").length, D = L.filter((g) => g.res === "d").length; return { W, D, L: L.length - W - D }; };
  const score = (L) => (L.length ? Math.round(((wdl(L).W + wdl(L).D / 2) / L.length) * 100) : 0);

  const wdlBar = (L) => { const r = wdl(L), n = L.length || 1; return `<div class="w-stack"><i style="width:${(r.W / n) * 100}%;background:${RES_COL.w}"></i><i style="width:${(r.D / n) * 100}%;background:${RES_COL.d}"></i><i style="width:${(r.L / n) * 100}%;background:${RES_COL.l}"></i></div>`; };
  const card = (title, body, cls = "") => `<section class="card w-card${cls ? " " + cls : ""}"><h3 class="w-h">${title}</h3>${body}</section>`;

  // ---------- the widgets ----------
  // games: [{ t (seconds), res, tc, me, oR, opp, op, how, mv, c, acc, src }], newest first; ratings: [{ key, name, r }]
  function blocks(list) {
    const W = {}, n = list.length, modes = MODES();
    if (!n) return W;
    const fo = opt("form"), last = list.slice(0, fo.n).reverse(), sr = list[0].res;
    let streak = 0; for (const g of list) { if (g.res !== sr) break; streak++; }
    let best = 0, run = 0; list.slice().reverse().forEach((g) => { run = g.res === "w" ? run + 1 : 0; best = Math.max(best, run); });
    const sw = { w: t(streak === 1 ? "{n} win in a row" : "{n} wins in a row", { n: streak }), l: t(streak === 1 ? "{n} loss in a row" : "{n} losses in a row", { n: streak }), d: t(streak === 1 ? "{n} draw in a row" : "{n} draws in a row", { n: streak }) }[sr];
    W.form = card(t("Recent form"), `<div class="w-form">${last.map((g) => `<span class="fsq ${g.res}" title="${esc(t("vs {opp}", { opp: g.opp }) + " (" + (g.oR || "?") + ")")}">${{ w: t("W"), d: t("D"), l: t("L") }[g.res]}</span>`).join("")}</div>
      <div class="w-three"><div><b class="${sr === "w" ? "up" : sr === "l" ? "down" : ""}">${sw}</b><small>${t("Current streak")}</small></div><div><b>${best}</b><small>${t("Longest winning streak in the period")}</small></div><div><b>${score(last)}%</b><small>${t("Score in the last {n} games", { n: last.length })}</small></div></div>`);
    const r = wdl(list), asW = list.filter((g) => g.c === "w"), asB = list.filter((g) => g.c === "b");
    const accs = list.map((g) => g.acc).filter((v) => v != null), lens = list.map((g) => g.mv).filter(Boolean);
    W.kpis = card(t("Key figures"), `<div class="w-kpis">
      <div><small>${t("Games")}</small><b>${n}</b><small>${t("{w} wins · {d} draws · {l} losses", { w: r.W, d: r.D, l: r.L })}</small></div>
      <div><small>${t("Win rate")}</small><b>${pct(r.W, n)}%</b><small>${t("White {w}% · Black {b}%", { w: pct(wdl(asW).W, asW.length), b: pct(wdl(asB).W, asB.length) })}</small></div>
      <div><small>${t("Avg. accuracy")}</small><b>${f1(avg(accs))}</b><small>${t("from {n} reviewed games", { n: accs.length })}</small></div>
      <div><small>${t("Avg. game length")}</small><b>${lens.length ? Math.round(avg(lens)) : "–"}</b><small>${t("moves per game")}</small></div></div>`);
    const cnt = {}; list.forEach((g) => (cnt[g.tc] = (cnt[g.tc] || 0) + 1));
    const tm = opt("trend").mode, main = tm && cnt[tm] ? tm : Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0], inMode = list.filter((g) => g.tc === main);
    const liMain = inMode.filter((g) => g.src === "li").length * 2 > inMode.length;
    W.trend = card(t("Rating · {mode}", { mode: modes[main] || main }), lineChart(inMode.filter((g) => (g.src === "li") === liMain && g.me).reverse().map((g) => g.me), { step: 25 }));
    W.results = card(t("Results"), `<div class="w-donut">${donut([{ v: r.W, c: RES_COL.w }, { v: r.D, c: RES_COL.d }, { v: r.L, c: RES_COL.l }])}
      <div class="w-legend"><span><i style="background:${RES_COL.w}"></i>${t("Wins {n}", { n: r.W })}</span><span><i style="background:${RES_COL.d}"></i>${t("Draws {n}", { n: r.D })}</span><span><i style="background:${RES_COL.l}"></i>${t("Losses {n}", { n: r.L })}</span></div></div>`);
    const rated = list.filter((g) => g.me && g.oR);
    const grp = [[t("Weaker opponents"), t("100+ points below you"), (d) => d < -100], [t("Similar opponents"), t("within 100 points"), (d) => d >= -100 && d <= 100], [t("Stronger opponents"), t("100+ points above you"), (d) => d > 100]].map(([l, sub, f]) => [l, sub, rated.filter((g) => f(g.oR - g.me))]);
    W.opponents = card(t("Stronger and weaker opponents"), rated.length ? `<div class="w-rows">${grp.map(([l, sub, L]) => `<div class="w-rrow"><div><b>${l}</b><small class="muted">${sub} · ${t(L.length === 1 ? "{n} game" : "{n} games", { n: L.length })}</small></div>${L.length ? `${wdlBar(L)}<b class="n">${score(L)}%</b>` : `<span class="muted">–</span><span></span>`}</div>`).join("")}</div><p class="hint">${t("Percent = your score: a win counts 1, a draw ½.")}</p>` : `<p class="muted">${t("No rated games in this period.")}</p>`);
    const ac = list.slice().reverse().map((g) => g.acc).filter((v) => v != null).slice(-60);
    W.accTrend = card(t("Accuracy trend"), lineChart(ac, { step: 5, color: "#26c2a3" }) + (ac.length < 2 ? `<p class="hint">${t("Analyse a few games to see the trend.")}</p>` : ""));
    const wd = Array.from({ length: 7 }, () => ({ n: 0, w: 0 }));
    list.forEach((g) => { const d = (new Date(g.t * 1000).getDay() + 6) % 7; wd[d].n++; if (g.res === "w") wd[d].w++; });
    W.weekday = card(t("Win rate by weekday"), bars([t("Mon"), t("Tue"), t("Wed"), t("Thu"), t("Fri"), t("Sat"), t("Sun")].map((l, i) => ({ l, v: wd[i].n ? pct(wd[i].w, wd[i].n) : null }))));
    const slots = [[t("Night"), 0, 6], [t("Morning"), 6, 12], [t("Afternoon"), 12, 18], [t("Evening"), 18, 24]].map(([l, a, b]) => { const L = list.filter((g) => { const h = new Date(g.t * 1000).getHours(); return h >= a && h < b; }); return { l, v: L.length ? pct(wdl(L).W, L.length) : null }; });
    W.hours = card(t("Win rate by time of day"), bars(slots));
    const col = (c) => {
      const L = list.filter((g) => g.c === c), ops = {};
      L.forEach((g) => { if (g.op) (ops[g.op] = ops[g.op] || []).push(g); });
      const top = Object.entries(ops).sort((a, b) => b[1].length - a[1].length).slice(0, 3);
      return `<div><h4>${c === "w" ? "♔ " + t("White") : "♚ " + t("Black")}</h4><b class="w-big">${pct(wdl(L).W, L.length)}%</b> <small class="muted">${t("wins")}</small>${wdlBar(L)}
        <ul class="w-plain">${top.map(([k, G]) => `<li>${esc(k)} <span class="muted">${G.length} · ${pct(wdl(G).W, G.length)}%</span></li>`).join("") || `<li class="muted">–</li>`}</ul></div>`;
    };
    W.colors = card(t("White and Black"), `<div class="w-two">${col("w")}${col("b")}</div>`);
    const ro = opt("rivals"), opp = {};
    list.forEach((g) => { const k = g.src + ":" + String(g.opp || "").toLowerCase(); (opp[k] = opp[k] || []).push(g); });
    const riv = Object.values(opp).filter((L) => L.length >= 2).sort((a, b) => (ro.sort === "score" ? score(b) - score(a) : 0) || b.length - a.length).slice(0, ro.n);
    W.rivals = card(t("Frequent opponents"), riv.length ? `<table class="w-table"><thead><tr><th>${t("Opponent")}</th><th class="n">${t("Games")}</th><th class="n">${t("Score")}</th></tr></thead><tbody>${riv.map((L) => `<tr><td>${esc(L[0].opp)}</td><td class="n">${L.length}</td><td class="n"><b>${score(L)}%</b></td></tr>`).join("")}</tbody></table>` : `<p class="muted">${t("You have not met anyone twice in this period.")}</p>`);
    const bo = opt("bestWins"), bKey = { oR: (g) => g.oR, acc: (g) => (g.acc == null ? -1 : g.acc), gap: (g) => g.oR - (g.me || g.oR) }[bo.by];
    const wins = list.filter((g) => g.res === "w" && g.oR && (bo.by !== "acc" || g.acc != null)).sort((a, b) => bKey(b) - bKey(a) || b.oR - a.oR).slice(0, bo.n);
    W.bestWins = card(t("Best wins"), wins.length ? `<ul class="w-plain w-wins">${wins.map((g) => `<li><b class="or">${g.oR}</b> <b>${esc(g.opp)}</b> <small class="muted">${new Date(g.t * 1000).toLocaleDateString(KB_I18N.locale())} · ${modes[g.tc] || esc(g.tc)}${bo.by === "acc" ? " · " + t("accuracy {a}", { a: f1(g.acc) }) : g.me ? " · " + t("you: {r}", { r: g.me }) : ""}</small></li>`).join("")}</ul>` : `<p class="muted">${bo.by === "acc" ? t("No reviewed wins in this period yet.") : t("No wins in this period yet.")}</p>`);
    const lensB = [[t("up to 25 moves"), 0, 25], [t("26–40"), 26, 40], [t("41–60"), 41, 60], [t("over 60"), 61, 1e9]].map(([l, a, b]) => { const L = list.filter((g) => g.mv && g.mv >= a && g.mv <= b); return { l, v: L.length ? pct(wdl(L).W, L.length) : null }; });
    W.length = card(t("Win rate by game length"), bars(lensB, "#26c2a3"));
    const oo = opt("openings"), ops = {};
    list.filter((g) => g.op && (oo.color === "all" || g.c === oo.color)).forEach((g) => { const o = (ops[g.op] = ops[g.op] || { n: 0, w: 0, acc: [] }); o.n++; if (g.res === "w") o.w++; if (g.acc != null) o.acc.push(g.acc); });
    let opList = Object.entries(ops);
    if (oo.sort !== "n") { const many = opList.filter(([, o]) => o.n >= 2); if (many.length >= Math.min(3, opList.length)) opList = many; }
    const oKey = { n: (o) => o.n, win: (o) => o.w / o.n, acc: (o) => (o.acc.length ? avg(o.acc) : -1) }[oo.sort];
    const opRows = opList.sort((a, b) => oKey(b[1]) - oKey(a[1]) || b[1].n - a[1].n).slice(0, oo.n);
    const oTitle = ({ win: t("Openings by win rate"), acc: t("Openings by accuracy") }[oo.sort] || t("Most played openings")) + (oo.color !== "all" ? " · " + (oo.color === "w" ? t("White") : t("Black")) : "");
    W.openings = card(oTitle, opRows.length ? `<table class="w-table"><thead><tr><th>${t("Opening")}</th><th class="n">${t("Games")}</th><th class="n">${t("Wins")}</th>${oo.sort === "acc" ? `<th class="n">${t("Accuracy")}</th>` : ""}</tr></thead><tbody>${opRows.map(([k, o]) => `<tr><td>${esc(k)}</td><td class="n">${o.n}</td><td class="n"><b>${pct(o.w, o.n)}%</b></td>${oo.sort === "acc" ? `<td class="n">${f1(o.acc.length ? avg(o.acc) : null)}</td>` : ""}</tr>`).join("")}</tbody></table>` : `<p class="muted">–</p>`);
    const how = HOW(), wn = {}, ls = {};
    list.forEach((g) => { if (g.res === "w") wn[g.how] = (wn[g.how] || 0) + 1; else if (g.res === "l") ls[g.how] = (ls[g.how] || 0) + 1; });
    const top = (o, tot) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `<li><b>${how[k] || esc(k)}</b> ${v} <span class="muted">(${pct(v, tot)}%)</span></li>`).join("") || `<li class="muted">–</li>`;
    W.endings = card(t("How games end"), `<div class="w-two"><div><h4 class="up">${t("Wins by")}</h4><ul class="w-plain">${top(wn, r.W)}</ul></div><div><h4 class="down">${t("Losses by")}</h4><ul class="w-plain">${top(ls, r.L)}</ul></div></div>`);
    return W;
  }
  function goalCard(ratings) {
    if (!ratings.length) return "";
    const g = LS.get("kb-mgoal", null), cur = g && ratings.find((c) => c.key === g.key);
    if (!cur || goalCard.editing) {
      const pick = cur || ratings.slice().sort((a, b) => b.r - a.r)[0];
      return card(t("Rating goal"), `<p class="hint">${t("Pick a mode and the rating you want to reach. Rechess shows how far you have come.")}</p>
        <div class="w-goalform"><select data-wgoal-key aria-label="${t("Mode")}">${ratings.map((c) => `<option value="${esc(c.key)}" ${c.key === pick.key ? "selected" : ""}>${esc(c.name)} (${+c.r})</option>`).join("")}</select>
        <input type="number" inputmode="numeric" data-wgoal-r min="100" max="3500" step="25" value="${cur && goalCard.editing ? +g.r : Math.ceil((pick.r + 100) / 50) * 50}" aria-label="${t("Target rating")}">
        <button class="btn primary" data-wgoal-set>${t("Set goal")}</button>${cur ? `<button class="btn" data-wgoal-cancel>${t("Cancel")}</button>` : ""}</div>`);
    }
    const from = Math.min(+g.from, +g.r - 1), done = cur.r >= g.r, p = Math.max(0, Math.min(1, (cur.r - from) / (g.r - from)));
    return card(`${t("Rating goal")} · ${esc(cur.name)}`, `<div class="w-goalnums"><b>${+cur.r}</b><span class="muted">→</span><b class="target">${+g.r}</b></div>
      <div class="w-goalbar"><i style="width:${(p * 100).toFixed(1)}%"></i></div>
      <div class="w-goalfoot"><span class="${done ? "up" : ""}">${done ? t("Goal reached – time for a new one!") : t("{n} points to go", { n: g.r - cur.r })}</span><span class="muted">${t("Started at {r}", { r: +g.from })}</span><button class="btn" data-wgoal-edit>${done ? t("New goal") : t("Change")}</button></div>`);
  }
  // every widget's HTML: from the overview's games, or from its own period (with a small label for it)
  function build(games, ratings) {
    const base = listFor(games, period()), W = blocks(base), hw = opt("heat").weeks;
    W.goal = goalCard(ratings);
    if (games.length) W.heat = card(t("Activity over the last {n} weeks", { n: hw }), heatmap(games, hw)); // by calendar, not by the period
    Object.keys(OPTS).forEach((id) => {
      const p = opt(id).period; if (!p) return;
      const b = blocks(listFor(games, p)), label = OWN()[2].find(([v]) => v === p)[1], tag = ` <span class="src-tag">${esc(label)}</span>`;
      W[id] = b[id] ? b[id].replace("</h3>", tag + "</h3>") : card(t(MAP[id].name) + tag, `<p class="muted">${t("No games in this period.")}</p>`);
    });
    return W;
  }

  // ---------- the overview and customising ----------
  let customizing = false, dragging = false, pending = null;
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ebar = (w, i, n) => {
    const d = MAP[w.id];
    return `<span class="grip" aria-hidden="true">⠿</span><b>${t(d.name)}</b>${w.on ? "" : `<span class="w-offtag">${t("hidden")}</span>`}
      <span class="w-ctl">${w.on && OPTS[w.id] ? `<button class="icon" data-wopt aria-label="${t("Widget settings")}">⚙</button>` : ""}<button class="icon" data-wmove="-1" ${i === 0 ? "disabled" : ""} aria-label="${t("Move up")}">↑</button><button class="icon" data-wmove="1" ${i === n - 1 ? "disabled" : ""} aria-label="${t("Move down")}">↓</button>
      ${w.on ? `<button class="icon" data-whide aria-label="${t("Hide")}">✕</button>` : `<button class="btn small primary" data-wshow>+ ${t("Show")}</button>`}</span>`;
  };
  const placeholder = (id) => card(t(MAP[id].name), `<p class="muted">${t(MAP[id].desc)}</p><p class="muted">${t("Nothing to show here yet.")}</p>`);

  function render(box, data) {
    const draw = () => {
      const o = order(), W = build(data.games, data.ratings), n = data.games.length;
      const slots = o.map((w, i) => {
        if (!customizing) return w.on && W[w.id] ? `<div class="w-slot" data-wid="${w.id}">${W[w.id]}</div>` : "";
        return `<div class="w-slot editing${w.on ? "" : " off"}" data-wid="${w.id}"><div class="w-ebar">${ebar(w, i, o.length)}</div><div class="w-body">${W[w.id] || placeholder(w.id)}</div></div>`;
      }).join("");
      box.innerHTML = `<div class="w-head"><h2>${t("Overview")}</h2>
        <select class="w-period" data-wperiod aria-label="${t("Period")}">${PERIODS().map(([v, l]) => `<option value="${v}" ${v === period() ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
        <span class="muted">${n ? t(n === 1 ? "{n} game" : "{n} games", { n: listFor(data.games, period()).length }) : ""}</span>
        <button class="btn small${customizing ? " primary" : ""}" data-wcust>${customizing ? t("Done") : t("Customise")}</button></div>
        ${customizing ? `<p class="hint w-chint">${t("Drag a widget by its bar to move it. Hidden widgets stay greyed out in their place: “Show” brings one back, ✕ takes one away.")} <button class="btn small" data-wreset>${t("Reset")}</button></p>` : ""}
        <div class="w-list${customizing ? " editing" : ""}">${slots || (data.loading ? `<div class="skel big" role="status" aria-label="${t("Loading your games …")}"></div>` : `<p class="hint">${t("No games in this period.")}</p>`)}</div>`;
      bind();
    };
    const q = (s) => box.querySelector(s);
    const list = () => q(".w-list");
    const slotsNow = () => [...list().querySelectorAll(":scope > .w-slot")];
    const saveOrder = (o) => LS.set("kb-mwidgets", o);
    // the order as it stands on the page, with each widget's settings
    const saveFromPage = () => { const by = Object.fromEntries(order().map((w) => [w.id, w])); saveOrder(slotsNow().map((el) => by[el.dataset.wid])); };
    const fixArrows = () => slotsNow().forEach((el, i, L) => { const [up, dn] = el.querySelectorAll("[data-wmove]"); if (up) up.disabled = i === 0; if (dn) dn.disabled = i === L.length - 1; });
    const flip = (change, keep) => {
      const L = slotsNow(), before = new Map(L.map((e) => [e, e.getBoundingClientRect()]));
      change();
      if (REDUCED) return;
      L.forEach((e) => { if (e === keep) return; const a = before.get(e), b = e.getBoundingClientRect(), dy = a.top - b.top; if (dy) e.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" }); });
    };
    // one widget drawn again (after hiding, showing or a changed setting), nothing else moves
    const redrawSlot = (el) => {
      const o = order(), i = o.findIndex((w) => w.id === el.dataset.wid), w = o[i], W = build(data.games, data.ratings);
      el.classList.toggle("off", !w.on);
      el.querySelector(".w-ebar").innerHTML = ebar(w, slotsNow().indexOf(el), o.length);
      el.querySelector(".w-body").innerHTML = W[w.id] || placeholder(w.id);
      bindSlot(el);
    };
    const setW = (id, f) => saveOrder(order().map((w) => (w.id === id ? f(w) : w)));
    function options(el) {
      const id = el.dataset.wid, old = el.querySelector(".w-opt");
      if (old) { old.remove(); return; }
      const cur = opt(id), boxO = document.createElement("div");
      boxO.className = "w-opt";
      boxO.innerHTML = OPTS[id]().map(([k, label, ch]) => `<label><span>${esc(label)}</span><select data-k="${k}">${ch.map(([v, l]) => `<option value="${esc(String(v))}" ${String(v) === String(cur[k]) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`).join("");
      el.querySelector(".w-ebar").after(boxO);
      boxO.querySelectorAll("select").forEach((sel) => (sel.onchange = () => {
        const def = OPTS[id]().find(([k]) => k === sel.dataset.k), v = typeof def[3] === "number" ? +sel.value : sel.value;
        setW(id, (w) => { const o2 = { ...(w.opt || {}), [sel.dataset.k]: v }; if (String(v) === String(def[3])) delete o2[sel.dataset.k]; const x = { ...w, opt: o2 }; if (!Object.keys(o2).length) delete x.opt; return x; });
        if (data.onNeed) data.onNeed(need()); // a longer period may need older games
        redrawSlot(el); el.querySelector(".w-ebar").after(boxO);
      }));
    }
    function bindSlot(el) {
      const b = (sel, fn) => { const x = el.querySelector(sel); if (x) x.onclick = (e) => { e.stopPropagation(); fn(); }; };
      b("[data-wopt]", () => options(el));
      b("[data-whide]", () => { const op = el.querySelector(".w-opt"); if (op) op.remove(); setW(el.dataset.wid, (w) => ({ ...w, on: false })); redrawSlot(el); });
      b("[data-wshow]", () => { setW(el.dataset.wid, (w) => ({ ...w, on: true })); redrawSlot(el); if (data.onNeed) data.onNeed(need()); });
      el.querySelectorAll("[data-wmove]").forEach((x) => (x.onclick = (e) => {
        e.stopPropagation();
        const dir = +x.dataset.wmove, L = slotsNow(), i = L.indexOf(el), other = L[i + dir]; if (!other) return;
        flip(() => list().insertBefore(el, dir < 0 ? other : other.nextElementSibling)); fixArrows(); saveFromPage();
      }));
    }
    // dragging by the bar: the widget follows the finger or mouse, a hole moves through the others
    let D = null;
    function startDrag(el, e) {
      const r = el.getBoundingClientRect();
      D = { el, y0: e.clientY, y: e.clientY, top: r.top, h: r.height, on: false, id: e.pointerId };
      window.addEventListener("pointermove", onMove, { passive: false }); window.addEventListener("pointerup", endDrag); window.addEventListener("pointercancel", endDrag);
    }
    function lift() {
      const el = D.el, r = el.getBoundingClientRect(), hole = document.createElement("div");
      hole.className = "w-hole"; hole.style.height = r.height + "px"; list().insertBefore(hole, el); D.hole = hole;
      Object.assign(el.style, { position: "fixed", left: r.left + "px", top: r.top + "px", width: r.width + "px", zIndex: 50 });
      el.classList.add("lifted"); D.on = true; dragging = true; document.body.classList.add("w-dragging");
      window.addEventListener("touchmove", noScroll, { passive: false });
      if (navigator.vibrate) try { navigator.vibrate(10); } catch {}
    }
    function onMove(e) {
      if (!D) return;
      D.y = e.clientY;
      if (!D.on) { if (Math.abs(D.y - D.y0) > 4) lift(); else return; }
      e.preventDefault();
      D.el.style.transform = `translateY(${D.y - D.y0}px) scale(1.02)`;
      const mid = D.top + D.h / 2 + (D.y - D.y0);
      const over = slotsNow().filter((x) => x !== D.el).find((x) => { const b = x.getBoundingClientRect(); return mid > b.top && mid < b.bottom; });
      if (over && over !== D.last) {
        D.last = over;
        const holeFirst = over.compareDocumentPosition(D.hole) & Node.DOCUMENT_POSITION_PRECEDING;
        flip(() => list().insertBefore(D.hole, holeFirst ? over.nextElementSibling : over), D.el);
      } else if (!over) D.last = null;
      const edge = 70; if (D.y < edge) scrollBy(0, -12); else if (D.y > innerHeight - edge) scrollBy(0, 12);
    }
    function endDrag() {
      const d = D; D = null; if (!d) return;
      window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", endDrag); window.removeEventListener("pointercancel", endDrag);
      if (!d.on) return;
      dragging = false;
      window.removeEventListener("touchmove", noScroll); document.body.classList.remove("w-dragging");
      const from = d.el.getBoundingClientRect();
      list().insertBefore(d.el, d.hole); d.hole.remove(); d.el.classList.remove("lifted"); d.el.removeAttribute("style");
      const to = d.el.getBoundingClientRect();
      if (!REDUCED) d.el.animate([{ transform: `translateY(${from.top - to.top}px) scale(1.02)` }, { transform: "none" }], { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" });
      fixArrows(); saveFromPage();
      if (pending) { const f = pending; pending = null; setTimeout(f, 250); } // the app wanted to draw meanwhile (new games)
    }
    function noScroll(e) { e.preventDefault(); }
    function bind() {
      q("[data-wcust]").onclick = () => { customizing = !customizing; draw(); };
      q("[data-wperiod]").onchange = (e) => { LS.set("kb-mperiod", e.target.value); if (data.onNeed) data.onNeed(need()); draw(); };
      const rs = q("[data-wreset]"); if (rs) rs.onclick = () => { LS.set("kb-mwidgets", null); draw(); };
      if (customizing) slotsNow().forEach((el) => {
        bindSlot(el);
        const bar = el.querySelector(".w-ebar");
        bar.onpointerdown = (e) => { if (D || e.button > 0 || e.target.closest("button, select")) return; e.preventDefault(); startDrag(el, e); };
      });
      const gs = q("[data-wgoal-set]");
      if (gs) gs.onclick = () => {
        const key = q("[data-wgoal-key]").value, r = Math.round(+q("[data-wgoal-r]").value), cur = data.ratings.find((c) => c.key === key);
        if (!cur || !(r > 0)) return;
        if (r <= cur.r) { if (data.toast) data.toast(t("Pick a rating above your current one ({r}).", { r: cur.r })); return; }
        const old = LS.get("kb-mgoal", null);
        LS.set("kb-mgoal", { key, r, from: old && old.key === key && goalCard.editing ? old.from : cur.r }); goalCard.editing = false; draw();
      };
      const gc = q("[data-wgoal-cancel]"); if (gc) gc.onclick = () => { goalCard.editing = false; draw(); };
      const ge = q("[data-wgoal-edit]"); if (ge) ge.onclick = () => { goalCard.editing = true; draw(); };
    }
    if (dragging) { pending = () => render(box, data); return; } // a drag is under way: draw when it ends
    draw();
  }
  return { render, need };
})();
