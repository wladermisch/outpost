// The new address takes over the data the old one sent along (see move.js): settings and training only where this
// address has none yet, analyses that are not here yet. Then it goes on to the page that was asked for.
(() => {
  const de = /^de\b/i.test(navigator.language || "");
  const T = de
    ? { h: "Outpost heißt jetzt Rechess", busy: "Deine Daten werden übernommen …", done: (n) => `Neuer Name, neue Adresse: <b>${location.host}</b>. Deine Einstellungen, dein Trainingsfortschritt${n ? ` und ${n} ${n === 1 ? "Analyse" : "Analysen"}` : ""} sind übernommen.`, none: `Neuer Name, neue Adresse: <b>${location.host}</b>.`, phone: "Rechess auf dem Home-Bildschirm? Entferne das alte Kibitz-Symbol und füge Rechess von hier neu hinzu (Teilen → Zum Home-Bildschirm).", go: "Weiter zu Rechess" }
    : { h: "Outpost is now Rechess", busy: "Taking over your data …", done: (n) => `New name, new address: <b>${location.host}</b>. Your settings, training progress${n ? ` and ${n} ${n === 1 ? "analysis" : "analyses"}` : ""} came along.`, none: `New name, new address: <b>${location.host}</b>.`, phone: "Rechess on your home screen? Remove the old Kibitz icon and add Rechess from here (Share → Add to Home Screen).", go: "Continue to Rechess" };
  const $ = (id) => document.getElementById(id);
  document.documentElement.lang = de ? "de" : "en";
  document.title = T.h; $("h").textContent = T.h; $("lede").textContent = T.busy; $("go").textContent = T.go;
  const [code, toRaw] = location.hash.slice(1).split("|");
  history.replaceState(null, "", location.pathname); // the data does not stay in the address bar or the history
  // where to go next: only a page of this site
  let to = "./";
  try {
    const rel = decodeURIComponent(toRaw || "");
    const u = new URL(rel.replace(/^\/+/, ""), location.origin + "/");
    if (u.origin === location.origin && !/\/move(\.html)?$/.test(u.pathname)) to = u.pathname + u.search + u.hash;
  } catch {}
  $("go").href = to;
  const open = (name, store, key) => new Promise((res) => {
    try {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(store, key ? { keyPath: key } : undefined);
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    } catch { res(null); }
  });
  const req = (r) => new Promise((res) => { r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
  const done = (r) => new Promise((res) => { r.oncomplete = r.onerror = r.onabort = () => res(); });
  async function unpack(c) {
    const raw = Uint8Array.from(atob(c.slice(1).replace(/-/g, "+").replace(/_/g, "/")), (x) => x.charCodeAt(0));
    const bytes = c[0] === "z" ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer()) : raw;
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  const finish = (n, ok) => {
    $("prog").hidden = true;
    $("lede").innerHTML = ok ? T.done(n) : T.none;
    if (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) { $("hint").textContent = T.phone; $("hint").hidden = false; }
    $("go").hidden = false; $("go").focus();
  };
  (async () => {
    if (!code) return finish(0, false);
    let data;
    try { data = await unpack(code); } catch { return finish(0, false); }
    if (!data || data.v !== 1) return finish(0, false);
    // settings in the browser's storage: what this address already has wins
    Object.entries(data.ls || {}).forEach(([k, v]) => { try { if (/^kb-/.test(k) && typeof v === "string" && localStorage.getItem(k) == null) localStorage.setItem(k, v); } catch {} });
    const d = await open("kibitz-desk", "kv");
    if (d) {
      for (const [k, v] of Object.entries(data.desk || {})) {
        if (!["settings", "train"].includes(k)) continue;
        if ((await req(d.transaction("kv").objectStore("kv").get(k))) == null) { const tx = d.transaction("kv", "readwrite"); tx.objectStore("kv").put(v, k); await done(tx); }
      }
    }
    // analyses: unpacked like a shared link, labels and accuracy computed again
    const g = await open("kibitz", "games", "id"), recs = Array.isArray(data.recs) ? data.recs : [];
    let n = 0;
    for (let i = 0; i < recs.length; i++) {
      const r = recs[i];
      $("prog").firstElementChild.style.width = ((i / recs.length) * 100).toFixed(1) + "%";
      if (!g || !r || typeof r.id !== "string" || typeof r.c !== "string") continue;
      if (await req(g.transaction("games").objectStore("games").get(r.id))) continue;
      try {
        const { extra, ...rec } = await FGRCore.unpackShare(r.c);
        const tx = g.transaction("games", "readwrite");
        tx.objectStore("games").put({ ...rec, id: r.id, kind: typeof r.k === "string" ? r.k : "live", ts: +r.t || Date.now(), depth: +r.d || null });
        await done(tx); n++;
      } catch { /* skipped */ }
      if (i % 10 === 9) await new Promise((res) => setTimeout(res)); // keeps the page responsive
    }
    finish(n, true);
  })();
})();
