// Runs first, before any other script or style of the app.
// Computers get the dashboard (dash.html). Going there right away saves loading the whole phone app first and
// showing it for a moment; app.js still does it for the cases left here. Same device test as in app.js.
(() => {
  try {
    const q = new URLSearchParams(location.search), v = q.get("view") || sessionStorage.getItem("kb-view");
    if (q.get("view")) sessionStorage.setItem("kb-view", q.get("view"));
    const desk = !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
    if (!desk || v === "mobile") return;
    // the phone app itself handles: a game, a shared analysis, a player, a link shared to the app, the first start
    const own = /^#\/(s|game|player)\//.test(location.hash) || ["url", "text", "title"].some((k) => q.has(k));
    const named = ["kb-user", "kb-lichess"].some((k) => { try { return !!JSON.parse(localStorage.getItem(k) || '""'); } catch { return false; } });
    if (!own && named) {
      const ret = sessionStorage.getItem("kb-ret") || "";
      document.documentElement.classList.add("kb-go"); // nothing of this page shows while the browser moves on
      location.replace(/^dash\.html(#[\w/-]*)?$/.test(ret) ? ret : "dash.html");
      return;
    }
    document.documentElement.classList.add("kb-pre"); // stays hidden until app.js has switched to the computer layout
    setTimeout(() => document.documentElement.classList.remove("kb-pre"), 3000); // never stay hidden
  } catch { /* storage blocked */ }
})();
