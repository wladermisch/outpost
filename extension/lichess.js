// On lichess.org: a Rechess button in the header (opens the dashboard) and the signed-in name, so the dashboard
// can load your Lichess games. Lichess analyses games itself for free, so nothing else is changed here.
KB_I18N.ready.then(() => {
  const alive = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch { return false; } };
  const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="22" height="22" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#6c7bff"/><path d="M22 49V25h17" fill="none" stroke="#fff" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M37 15.5 49 25 37 34.5z" fill="#fff"/><circle cx="22" cy="49" r="4.2" fill="#fff"/></svg>`;
  let show = true;

  // the name of the signed-in account: Lichess puts it on the body and in the menu button at the top right
  let reported = "";
  function report() {
    if (!alive()) return;
    const tag = document.querySelector("#user_tag");
    const name = (document.body && document.body.dataset.user) || (tag && tag.textContent.trim()) || "";
    if (!name || name === reported || !/^[\w-]{2,30}$/.test(name)) return;
    reported = name;
    chrome.storage.local.set({ liaccount: { username: name, ts: Date.now() } });
  }

  function addButton() {
    if (!alive() || !show || document.querySelector("[data-kibitz-li]")) return;
    const host = document.querySelector("header .site-buttons, #top .site-buttons");
    if (!host) return;
    const a = document.createElement("a");
    a.dataset.kibitzLi = "1";
    a.className = "link";
    a.href = "#";
    a.title = t("Rechess – open dashboard");
    a.setAttribute("aria-label", a.title);
    a.style.cssText = "display:flex;align-items:center;padding:0 .6em;height:var(--site-header-height,60px)";
    a.innerHTML = LOGO;
    a.addEventListener("click", (e) => {
      e.preventDefault();
      if (!alive()) { location.reload(); return; }
      try { chrome.runtime.sendMessage({ type: "open-dashboard" }); } catch { location.reload(); }
    });
    const dasher = host.querySelector(".dasher");
    host.insertBefore(a, dasher || null);
  }
  const removeButton = () => document.querySelectorAll("[data-kibitz-li]").forEach((n) => n.remove());

  chrome.storage.local.get("settings").then((r) => { show = !(r.settings && r.settings.showNav === false); show ? addButton() : removeButton(); });
  chrome.storage.onChanged.addListener((ch) => { if (ch.settings) { show = !(ch.settings.newValue && ch.settings.newValue.showNav === false); show ? addButton() : removeButton(); } });
  report(); addButton();
  // the menu with the name is built after the page loads
  [800, 2500, 6000].forEach((ms) => setTimeout(() => { report(); addButton(); }, ms));
});
