// Ersetzt den "Game Review"/"Spielanalyse"-Button durch einen eigenen,
// der die lokale Analyse (Rechess) öffnet.
KB_I18N.ready.then(() => {
  // After the extension was reloaded or updated, tabs that are still open keep an orphaned copy of this script:
  // every chrome.* call there throws "Extension context invalidated". Notice that and stop quietly.
  const alive = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch { return false; } };
  const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="20" height="20" class="kb-logo" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#1e2450"/><path d="M42.32 18.26A18 18 0 1 0 49.93 31.43" fill="none" stroke="#7a88ff" stroke-width="5.5" stroke-linecap="round"/><path d="M49.19 22.96 56.71 30.84 43.16 32.02z" fill="#7a88ff" stroke="#7a88ff" stroke-width="1.5" stroke-linejoin="round"/><circle cx="32" cy="24.5" r="5.5" fill="#efeadf"/><path d="M27.6 31h8.8l2.8 10.5H24.8z" fill="#efeadf"/><rect x="22" y="40.5" width="20" height="5.5" rx="2" fill="#efeadf"/></svg>`;
  const TEXT_RE = /game review|review game|spielanalyse|partie analysieren|partieanalyse|analyse(r)? (la )?partie|revisión|revisar partida|analizza|review/i;
  const SELECTORS = [
    'a[href*="/analysis/game/"]',
    '[data-cy*="game-review"]',
    'button[class*="game-review"]',
    'a[class*="game-review"]',
    '[class*="game-over"] button',
    '[class*="game-over"] a',
    '[class*="game-review"] button',
    '[class*="game-review"] a',
    '.board-modal-component a, .board-modal-component button',
    '.board-modal-container-container a, .board-modal-container-container button',
  ];

  function parseGame(str) {
    // games against the coach or a bot (/game/coach/ID): their ids are not live game ids, the PGN comes from the page
    let m = /game\/(coach|computer)\/(\d{5,})/.exec(str);
    if (m) return { kind: m[1], id: m[2] };
    m = /(live|daily)\/(?:game\/)?(\d{5,})/.exec(str);
    if (m) return { kind: m[1], id: m[2] };
    m = /game\/(\d{5,})/.exec(str);
    if (m) return { kind: "", id: m[1] };
    m = /[#&?]g=(\d{5,})/.exec(str);
    if (m) return { kind: "live", id: m[1] };
    return null;
  }

  function currentGame(el) {
    const href = el && el.getAttribute && el.getAttribute("href");
    return (href && parseGame(href)) || parseGame(location.pathname + location.search + location.hash);
  }

  function open(el) {
    const g = currentGame(el);
    if (!g) {
      alert(t("Could not find a game ID in the URL."));
      return;
    }
    // Game-Over-Dialog schließen, falls der Klick von dort kam
    const modal = el && el.closest && el.closest(".board-modal-container-container, .board-modal-component");
    const close = modal && modal.querySelector('button[aria-label="Close"], button[aria-label="Schließen"]');
    if (close) close.click();
    // the extension was updated or reloaded since this page opened: this copy can no longer reach it. Reload the page,
    // the new copy starts the review on its own (the same hand-over as when the review opens from another page)
    if (!alive()) { sessionStorage.setItem("fgr-auto", JSON.stringify({ id: g.id, kind: g.kind, t: Date.now(), move: curMove() })); location.reload(); return; }
    window.__FGR.start(g.id, g.kind, curMove());
  }
  // Zug aus der URL (?move=N), damit „Analysieren“ direkt dort öffnet
  function curMove() {
    const m = /[?&]move=(\d+)/.exec(location.search);
    return m ? +m[1] + (/^\/analysis\//.test(location.pathname) ? 1 : 0) : 0; // the analysis page counts from 0
  }

  function isReviewButton(el) {
    if (el.dataset.fgr) return false;
    const href = el.getAttribute("href") || "";
    if (/\/analysis\/game\//.test(href)) return /cc-button/.test(el.className) || TEXT_RE.test((el.textContent || "").trim());
    const label = (el.textContent || "").trim();
    if (!label || label.length > 40) return false;
    return TEXT_RE.test(label) && !/analysis board|analyse-?brett|analysis$/i.test(label);
  }

  function replace(el) {
    const clone = el.cloneNode(true); // entfernt React-Handler
    clone.dataset.fgr = "1";
    clone.removeAttribute("disabled");
    clone.classList.remove("disabled");
    if (!clone.querySelector(".kb-logo")) clone.insertAdjacentHTML("afterbegin", LOGO);
    clone.title = t("Rechess – local analysis (free)");
    clone.addEventListener(
      "click",
      (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        open(clone);
      },
      true
    );
    el.replaceWith(clone);
  }

  // chess.com's own engine row (Analysis switch, engine name) – hidden on every game page, not only while the Rechess panel is open
  const rowStyle = (on) => {
    let st = document.getElementById("kb-hide-row");
    if (!on) { if (st) st.remove(); return; }
    if (!st) { st = document.createElement("style"); st.id = "kb-hide-row"; (document.head || document.documentElement).appendChild(st); }
    st.textContent = ".evaluation-settings-component{display:none!important}";
  };
  try {
    chrome.storage.local.get("settings").then((r) => rowStyle(!(r.settings && r.settings.hideEngineRow === false)));
    chrome.storage.onChanged.addListener((ch) => { if (ch.settings) rowStyle(!(ch.settings.newValue && ch.settings.newValue.hideEngineRow === false)); });
  } catch {}
  // Rechess-Eintrag in der linken Chess.com-Navigation → öffnet das Dashboard
  let showNav = true;
  chrome.storage.local.get("settings").then((r) => { showNav = !(r.settings && r.settings.showNav === false); if (!showNav) removeNav(); else addNavLink(); });
  chrome.storage.onChanged.addListener((ch) => { if (ch.settings) { showNav = !(ch.settings.newValue && ch.settings.newValue.showNav === false); showNav ? addNavLink() : removeNav(); } });
  const removeNav = () => document.querySelectorAll("[data-kibitz-nav]").forEach((n) => n.remove());
  function addNavLink() {
    if (!alive() || !showNav || document.querySelector("[data-kibitz-nav]")) return;
    const host = document.querySelector("#favorited-tabs");
    const model = host && (host.querySelector("[data-pin]") || host.firstElementChild);
    if (!model) return;
    const li = model.cloneNode(true);
    li.removeAttribute("data-pin"); li.removeAttribute("data-interaction"); li.dataset.kibitzNav = "1";
    li.querySelectorAll("*").forEach((n) => { if (n.hasAttribute("data-pin")) n.removeAttribute("data-pin"); });
    const a = li.querySelector("a");
    if (!a) return;
    a.setAttribute("href", "#"); a.removeAttribute("target"); a.title = t("Rechess – open dashboard");
    a.classList.remove("selected", "active");
    const imgs = [...a.querySelectorAll("img")];
    imgs.forEach((im, i) => { if (i === 0) { im.src = chrome.runtime.getURL("icons/icon48.png"); im.alt = "Rechess"; im.removeAttribute("srcset"); im.style.borderRadius = "6px"; } else im.remove(); });
    a.querySelectorAll("svg").forEach((v) => v.closest(".cc-icon-glyph") && v.closest(".cc-icon-glyph").remove());
    const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
    let done = false, n;
    while ((n = walker.nextNode())) {
      if (!n.nodeValue.trim()) continue;
      if (!done) { n.nodeValue = "Rechess"; done = true; } else n.nodeValue = "";
    }
    a.addEventListener("click", (e) => { e.preventDefault(); e.stopImmediatePropagation(); if (!alive()) { location.reload(); return; } try { chrome.runtime.sendMessage({ type: "open-dashboard" }); } catch { location.reload(); } }, true);
    host.appendChild(li);
  }

  // Chess.com can render two review buttons in the game-over window; keep one Rechess button per window
  function dedupeButtons() {
    const groups = new Map();
    document.querySelectorAll("[data-fgr]").forEach((b) => {
      if (b.classList.contains("fgr-floating")) return;
      const box = b.closest(".board-modal-container-container, .board-modal-component, [class*='game-over']") || b.parentElement;
      if (groups.has(box)) b.style.display = "none"; else groups.set(box, b);
    });
  }

  // Starting a game leaves ?action=createLiveChallenge in the address. Reloading the finished game would then search
  // for a new opponent. Removed a few seconds after the game is over, so chess.com's own buttons are not disturbed.
  let cleaning = false;
  function cleanAddress() {
    if (cleaning || !/[?&]action=createLiveChallenge/.test(location.search)) return;
    cleaning = true;
    const path = location.pathname;
    setTimeout(() => {
      cleaning = false;
      const u = new URL(location.href);
      if (u.pathname !== path || u.searchParams.get("action") !== "createLiveChallenge") return;
      u.searchParams.delete("action");
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    }, 5000);
  }

  let floating = null;
  function scan() {
    if (!alive()) { try { watcher.disconnect(); } catch {} if (floating) floating.remove(); return; }
    const seen = new Set();
    let found = false;
    for (const sel of SELECTORS) {
      document.querySelectorAll(sel).forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        if (el.dataset.fgr) {
          found = true;
          return;
        }
        if (isReviewButton(el)) {
          replace(el);
          found = true;
        }
      });
    }
    dedupeButtons();
    addNavLink();
    const onGamePage = !!parseGame(location.pathname + location.hash);
    // Nur nach Spielende anbieten: das Spiel-vorbei-Fenster, der Analyse-Link oder eine Analyse-Seite muss da sein.
    const gameOver = /\/analysis\//.test(location.pathname) || !!document.querySelector('[class*="game-over"], .game-review-buttons-component, a[href*="/analysis/game/"]');
    if (onGamePage && gameOver) cleanAddress();
    if (!found && onGamePage && gameOver && !document.querySelector("[data-fgr]")) {
      if (!floating) {
        floating = document.createElement("button");
        floating.className = "fgr-floating";
        floating.innerHTML = LOGO + "<span>" + t("Game review") + "</span>";
        floating.addEventListener("click", () => open(null));
        document.body.appendChild(floating);
      }
    } else if (floating) {
      floating.remove();
      floating = null;
    }
  }

  // Eingeloggten Account erkennen (Benutzername kommt aus dem Hauptkontext, siehe detect-main.js)
  let lastUser = null;
  function reportAccount() {
    if (!alive()) return;
    const u = document.documentElement.dataset.fgrUser;
    if (u && u !== lastUser) {
      lastUser = u;
      chrome.storage.local.set({ account: { username: u, avatar: document.documentElement.dataset.fgrAvatar || "", ts: Date.now() } });
    }
  }
  [500, 1500, 4000].forEach((ms) => setTimeout(reportAccount, ms));

  let scanTimer = null;
  const watcher = new MutationObserver(() => {
    // at most every 250 ms; not restarted by further changes, a busy page would put it off forever
    if (!scanTimer) scanTimer = setTimeout(() => { scanTimer = null; scan(); }, 250);
  });
  watcher.observe(document.documentElement, { childList: true, subtree: true });
  scan();

  // Von einer anderen Seite (z.B. Profil) hierher umgeleitet: Analyse automatisch starten
  // Aus dem Dashboard geöffnet (?fgr=auto): Analyse starten
  if (/[?&]fgr=auto/.test(location.search)) {
    const g = parseGame(location.pathname);
    if (g) sessionStorage.setItem("fgr-auto", JSON.stringify({ id: g.id, kind: g.kind, t: Date.now(), move: curMove() }));
  }
  const pending = sessionStorage.getItem("fgr-auto");
  if (pending) {
    const { id, kind, t: at, move } = JSON.parse(pending);
    if (Date.now() - at < 60000 && location.href.includes(id)) {
      let tries = 0;
      const iv = setInterval(() => {
        if (document.querySelector("#board-layout-sidebar") && document.querySelector(".node.main-line-ply")) {
          clearInterval(iv);
          sessionStorage.removeItem("fgr-auto");
          window.__FGR.start(id, kind, move, true);
        } else if (++tries > 60) { clearInterval(iv); sessionStorage.removeItem("fgr-auto"); }
      }, 250);
    } else sessionStorage.removeItem("fgr-auto");
  }
});
