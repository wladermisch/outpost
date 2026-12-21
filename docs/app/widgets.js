// Overview widgets for the phone app: the same cards as the overview of the computer dashboard (form, rating goal, key
// figures, rating history, results, opponents, activity, weekdays, openings, how games end), in one column, from the
// games of the last 90 days. Which widgets show and in which order is set with "Customise" (kept in localStorage).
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
    { id: "form", name: "Recent form", desc: "Your last ten games at a glance and your streaks." },
    { id: "goal", name: "Rating goal", desc: "Set a target rating and follow your progress." },
    { id: "kpis", name: "Key figures", desc: "Games, win rate, accuracy and game length." },
    { id: "trend", name: "Rating history", desc: "How your rating developed in the period." },
    { id: "results", name: "Results", desc: "Wins, draws and losses as a ring." },
    { id: "opponents", name: "Stronger and weaker opponents", desc: "How you score against higher and lower rated players." },
    { id: "heat", name: "Activity", desc: "On which days you played, over the last 13 weeks." },
    { id: "weekday", name: "Win rate by weekday", desc: "On which days you win most." },
    { id: "openings", name: "Most played openings", desc: "Your openings and how often you win with them." },
    { id: "endings", name: "How games end", desc: "Checkmate, time, resignation: how you win and lose." },
  ];
  const order = () => {
    const saved = LS.get("kb-mwidgets", null), known = new Set(LIST.map((w) => w.id));
    const o = Array.isArray(saved) ? saved.filter((w) => w && known.has(w.id)) : [];
    LIST.forEach((w) => { if (!o.some((x) => x.id === w.id)) o.push({ id: w.id, on: true }); });
    return o;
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
  function heatmap(list) {
    const cell = 13, gap = 3, weeks = 13, byDay = {}; // the 90 days the overview covers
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
  function build(games, ratings) {
    const W = {}, list = games, n = list.length, modes = MODES();
    if (n) {
      const last = list.slice(0, 10).reverse(), sr = list[0].res;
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
      const main = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0], inMode = list.filter((g) => g.tc === main);
      const liMain = inMode.filter((g) => g.src === "li").length * 2 > inMode.length;
      const series = inMode.filter((g) => (g.src === "li") === liMain && g.me).reverse().map((g) => g.me);
      W.trend = card(t("Rating · {mode}", { mode: modes[main] || main }), lineChart(series, { step: 25 }));
      W.results = card(t("Results"), `<div class="w-donut">${donut([{ v: r.W, c: RES_COL.w }, { v: r.D, c: RES_COL.d }, { v: r.L, c: RES_COL.l }])}
        <div class="w-legend"><span><i style="background:${RES_COL.w}"></i>${t("Wins {n}", { n: r.W })}</span><span><i style="background:${RES_COL.d}"></i>${t("Draws {n}", { n: r.D })}</span><span><i style="background:${RES_COL.l}"></i>${t("Losses {n}", { n: r.L })}</span></div></div>`);
      const rated = list.filter((g) => g.me && g.oR);
      const grp = [[t("Weaker opponents"), t("100+ points below you"), (d) => d < -100], [t("Similar opponents"), t("within 100 points"), (d) => d >= -100 && d <= 100], [t("Stronger opponents"), t("100+ points above you"), (d) => d > 100]].map(([l, sub, f]) => [l, sub, rated.filter((g) => f(g.oR - g.me))]);
      W.opponents = card(t("Stronger and weaker opponents"), rated.length ? `<div class="w-rows">${grp.map(([l, sub, L]) => `<div class="w-rrow"><div><b>${l}</b><small class="muted">${sub} · ${t(L.length === 1 ? "{n} game" : "{n} games", { n: L.length })}</small></div>${L.length ? `${wdlBar(L)}<b class="n">${score(L)}%</b>` : `<span class="muted">–</span><span></span>`}</div>`).join("")}</div><p class="hint">${t("Percent = your score: a win counts 1, a draw ½.")}</p>` : `<p class="muted">${t("No rated games in this period.")}</p>`);
      W.heat = card(t("Activity over the last {n} weeks", { n: 13 }), heatmap(list));
      const wd = Array.from({ length: 7 }, () => ({ n: 0, w: 0 }));
      list.forEach((g) => { const d = (new Date(g.t * 1000).getDay() + 6) % 7; wd[d].n++; if (g.res === "w") wd[d].w++; });
      W.weekday = card(t("Win rate by weekday"), bars([t("Mon"), t("Tue"), t("Wed"), t("Thu"), t("Fri"), t("Sat"), t("Sun")].map((l, i) => ({ l, v: wd[i].n ? pct(wd[i].w, wd[i].n) : null }))));
      const ops = {};
      list.forEach((g) => { if (!g.op) return; const o = (ops[g.op] = ops[g.op] || { n: 0, w: 0 }); o.n++; if (g.res === "w") o.w++; });
      const opRows = Object.entries(ops).sort((a, b) => b[1].n - a[1].n).slice(0, 6);
      W.openings = card(t("Most played openings"), opRows.length ? `<table class="w-table"><thead><tr><th>${t("Opening")}</th><th class="n">${t("Games")}</th><th class="n">${t("Wins")}</th></tr></thead><tbody>${opRows.map(([k, o]) => `<tr><td>${esc(k)}</td><td class="n">${o.n}</td><td class="n"><b>${pct(o.w, o.n)}%</b></td></tr>`).join("")}</tbody></table>` : `<p class="muted">–</p>`);
      const how = HOW(), wins = {}, losses = {};
      list.forEach((g) => { if (g.res === "w") wins[g.how] = (wins[g.how] || 0) + 1; else if (g.res === "l") losses[g.how] = (losses[g.how] || 0) + 1; });
      const top = (o, tot) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `<li><b>${how[k] || esc(k)}</b> ${v} <span class="muted">(${pct(v, tot)}%)</span></li>`).join("") || `<li class="muted">–</li>`;
      W.endings = card(t("How games end"), `<div class="w-two"><div><h4 class="up">${t("Wins by")}</h4><ul class="w-plain">${top(wins, r.W)}</ul></div><div><h4 class="down">${t("Losses by")}</h4><ul class="w-plain">${top(losses, r.L)}</ul></div></div>`);
    }
    // rating goal
    if (ratings.length) {
      const g = LS.get("kb-mgoal", null), cur = g && ratings.find((c) => c.key === g.key);
      if (!cur || build.editing) {
        const pick = cur || ratings.slice().sort((a, b) => b.r - a.r)[0];
        W.goal = card(t("Rating goal"), `<p class="hint">${t("Pick a mode and the rating you want to reach. Rechess shows how far you have come.")}</p>
          <div class="w-goalform"><select data-wgoal-key aria-label="${t("Mode")}">${ratings.map((c) => `<option value="${c.key}" ${c.key === pick.key ? "selected" : ""}>${esc(c.name)} (${c.r})</option>`).join("")}</select>
          <input type="number" inputmode="numeric" data-wgoal-r min="100" max="3500" step="25" value="${cur && build.editing ? g.r : Math.ceil((pick.r + 100) / 50) * 50}" aria-label="${t("Target rating")}">
          <button class="btn primary" data-wgoal-set>${t("Set goal")}</button>${cur ? `<button class="btn" data-wgoal-cancel>${t("Cancel")}</button>` : ""}</div>`);
      } else {
        const from = Math.min(g.from, g.r - 1), done = cur.r >= g.r, p = Math.max(0, Math.min(1, (cur.r - from) / (g.r - from)));
        W.goal = card(`${t("Rating goal")} · ${esc(cur.name)}`, `<div class="w-goalnums"><b>${cur.r}</b><span class="muted">→</span><b class="target">${g.r}</b></div>
          <div class="w-goalbar"><i style="width:${(p * 100).toFixed(1)}%"></i></div>
          <div class="w-goalfoot"><span class="${done ? "up" : ""}">${done ? t("Goal reached – time for a new one!") : t("{n} points to go", { n: g.r - cur.r })}</span><span class="muted">${t("Started at {r}", { r: g.from })}</span><button class="btn" data-wgoal-edit>${done ? t("New goal") : t("Change")}</button></div>`);
      }
    }
    return W;
  }

  let customizing = false;
  function customizer(o) {
    const M = Object.fromEntries(LIST.map((w) => [w.id, w]));
    return `<section class="card w-custom"><h3 class="w-h">${t("Customise overview")}</h3><p class="hint">${t("Turn widgets on or off and move them into the order you like.")}</p>
      <ul class="w-clist">${o.map((w, i) => `<li class="${w.on ? "on" : ""}"><label><input type="checkbox" data-wtoggle="${w.id}" ${w.on ? "checked" : ""}><span><b>${t(M[w.id].name)}</b><small>${t(M[w.id].desc)}</small></span></label>
        <span class="mv"><button class="icon" data-wmove="${i}:-1" ${i === 0 ? "disabled" : ""} aria-label="${t("Move up")}">↑</button><button class="icon" data-wmove="${i}:1" ${i === o.length - 1 ? "disabled" : ""} aria-label="${t("Move down")}">↓</button></span></li>`).join("")}</ul>
      <div class="w-cfoot"><button class="btn" data-wreset>${t("Reset")}</button><button class="btn primary" data-wdone>${t("Done")}</button></div></section>`;
  }

  // draws the overview into box; again on every change made there
  function render(box, data) {
    const draw = () => {
      const o = order(), W = build(data.games, data.ratings);
      const cards = o.filter((w) => w.on && W[w.id]).map((w) => W[w.id]).join("");
      box.innerHTML = `<div class="w-head"><h2>${t("Overview")}</h2><span class="muted">${t("Last 90 days")}${data.games.length ? " · " + t(data.games.length === 1 ? "{n} game" : "{n} games", { n: data.games.length }) : ""}</span><button class="btn small" data-wcust>${customizing ? t("Done") : t("Customise")}</button></div>
        ${customizing ? customizer(o) : ""}${cards || (data.loading ? `<div class="skel big" role="status" aria-label="${t("Loading your games …")}"></div>` : `<p class="hint">${t("No games in the last 90 days.")}</p>`)}`;
      const save = (x) => { LS.set("kb-mwidgets", x); draw(); };
      const q = (s) => box.querySelector(s);
      q("[data-wcust]").onclick = () => { customizing = !customizing; draw(); };
      if (customizing) {
        box.querySelectorAll("[data-wtoggle]").forEach((c) => (c.onchange = () => save(order().map((w) => (w.id === c.dataset.wtoggle ? { ...w, on: c.checked } : w)))));
        box.querySelectorAll("[data-wmove]").forEach((b) => (b.onclick = () => { const [i, d] = b.dataset.wmove.split(":").map(Number), x = order(); [x[i], x[i + d]] = [x[i + d], x[i]]; save(x); }));
        q("[data-wreset]").onclick = () => save(LIST.map((w) => ({ id: w.id, on: true })));
        q("[data-wdone]").onclick = () => { customizing = false; draw(); };
      }
      const gs = q("[data-wgoal-set]");
      if (gs) gs.onclick = () => {
        const key = q("[data-wgoal-key]").value, r = Math.round(+q("[data-wgoal-r]").value), cur = data.ratings.find((c) => c.key === key);
        if (!cur || !(r > 0)) return;
        const old = LS.get("kb-mgoal", null);
        LS.set("kb-mgoal", { key, r, from: old && old.key === key && build.editing ? old.from : cur.r }); build.editing = false; draw();
      };
      const gc = q("[data-wgoal-cancel]"); if (gc) gc.onclick = () => { build.editing = false; draw(); };
      const ge = q("[data-wgoal-edit]"); if (ge) ge.onclick = () => { build.editing = true; draw(); };
    };
    draw();
  }
  return { render };
})();
