// A short guided tour for new users: a spotlight moves from one part of the page to the next, with a card that explains it.
// Shared by the dashboard (extension and web) and the phone app. Self-contained: brings its own styles.
// KBTour.start([{ sel, title, text, action: { label, run } }], { onDone }) – a step without sel (or whose element is not
// visible) is a centred card; a step with an action gets one more button, which ends the tour and runs it.
(() => {
  const CSS = `
.kbt-layer { position: fixed; inset: 0; z-index: 9000; }
.kbt-hole { position: fixed; border-radius: 14px; box-shadow: 0 0 0 9999px rgba(6, 8, 20, .72); pointer-events: none;
  transition: top .38s cubic-bezier(.2,.8,.2,1), left .38s cubic-bezier(.2,.8,.2,1), width .38s cubic-bezier(.2,.8,.2,1), height .38s cubic-bezier(.2,.8,.2,1), opacity .25s; }
.kbt-hole::after { content: ""; position: absolute; inset: -3px; border-radius: inherit; border: 2px solid var(--accent, var(--indigo, #7a88ff)); animation: kbtPulse 1.8s ease-in-out infinite; }
.kbt-hole.center::after { display: none; }
.kbt-card { position: fixed; width: min(400px, calc(100vw - 24px)); box-sizing: border-box; background: var(--panel, var(--surface, #151a38)); color: var(--text, var(--ivory, #efeadf));
  border: 1px solid var(--line2, var(--line, #343c6b)); border-radius: 16px; padding: 18px 18px 14px; box-shadow: 0 24px 60px rgba(0,0,0,.45);
  font: 14.5px/1.5 var(--body, system-ui, sans-serif); transition: top .38s cubic-bezier(.2,.8,.2,1), left .38s cubic-bezier(.2,.8,.2,1); }
.kbt-card.in { animation: kbtIn .32s cubic-bezier(.2,.8,.2,1); }
.kbt-card h3 { margin: 0 0 6px; font: 650 18px/1.25 var(--display, system-ui, sans-serif); letter-spacing: -.01em; }
.kbt-card p { margin: 0; color: var(--muted, var(--mute, #9ba1bd)); max-width: none; }
.kbt-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 12px 8px; margin-top: 14px; }
.kbt-dots { display: flex; gap: 5px; width: 100%; }
.kbt-dots i { width: 6px; height: 6px; border-radius: 99px; background: var(--line2, var(--line, #343c6b)); transition: width .25s, background .25s; }
.kbt-dots i.on { width: 18px; background: var(--accent, var(--indigo, #7a88ff)); }
.kbt-card button { font: inherit; font-size: 14px; border-radius: 10px; padding: 8px 14px; cursor: pointer; border: 1px solid var(--line2, var(--line, #343c6b)); background: transparent; color: inherit; min-height: 38px; }
.kbt-card button.go { background: var(--accent, var(--indigo, #7a88ff)); border-color: transparent; color: #0d1020; font-weight: 650; }
.kbt-card button.skip { border: 0; color: var(--muted, var(--mute, #9ba1bd)); padding: 8px 6px; }
.kbt-card button:focus-visible { outline: 2px solid var(--accent2, #b3bcff); outline-offset: 2px; }
@keyframes kbtIn { from { opacity: 0; transform: translateY(8px) scale(.98); } }
@keyframes kbtPulse { 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .kbt-hole, .kbt-card { transition: none; } .kbt-card.in, .kbt-hole::after { animation: none; } }`;
  const t = (s, v) => (typeof window.t === "function" ? window.t(s, v) : s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let open = null;

  function visible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  }
  function start(steps, opts = {}) {
    if (open) open.close(false);
    if (!document.getElementById("kbt-css")) { const st = document.createElement("style"); st.id = "kbt-css"; st.textContent = CSS; document.head.appendChild(st); }
    const layer = document.createElement("div"), hole = document.createElement("div"), card = document.createElement("div");
    layer.className = "kbt-layer"; hole.className = "kbt-hole center"; card.className = "kbt-card";
    card.setAttribute("role", "dialog"); card.setAttribute("aria-modal", "true"); card.setAttribute("aria-live", "polite");
    layer.append(hole, card); document.body.appendChild(layer);
    const prevFocus = document.activeElement;
    let i = 0;
    const place = () => {
      const s = steps[i], el = s.sel ? document.querySelector(s.sel) : null, on = visible(el);
      const vw = document.documentElement.clientWidth || innerWidth, vh = innerHeight, cw = card.offsetWidth, ch = card.offsetHeight, pad = 8;
      if (!on) {
        hole.classList.add("center");
        Object.assign(hole.style, { top: vh / 2 + "px", left: vw / 2 + "px", width: "0px", height: "0px" });
        Object.assign(card.style, { top: Math.max(12, (vh - ch) / 2) + "px", left: Math.max(12, (vw - cw) / 2) + "px" });
        return;
      }
      const r = el.getBoundingClientRect();
      hole.classList.remove("center");
      Object.assign(hole.style, { top: r.top - pad + "px", left: r.left - pad + "px", width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
      // below the element if it fits, otherwise above, otherwise beside it in the middle of the screen
      const below = r.bottom + pad + 14, above = r.top - pad - 14 - ch;
      const top = below + ch <= vh - 12 ? below : above >= 12 ? above : (r.top + r.bottom) / 2 < vh / 2 ? Math.max(12, vh - ch - 12) : 12; // a tall element: the card goes to the far edge
      const left = Math.min(vw - cw - 12, Math.max(12, r.left + r.width / 2 - cw / 2));
      Object.assign(card.style, { top: top + "px", left: left + "px" });
    };
    const show = (n) => {
      i = Math.max(0, Math.min(steps.length - 1, n));
      const s = steps[i], last = i === steps.length - 1;
      card.classList.remove("in"); void card.offsetWidth; card.classList.add("in");
      card.innerHTML = `<h3 id="kbt-h">${esc(s.title)}</h3><p>${esc(s.text)}</p>
        <div class="kbt-foot"><span class="kbt-dots" aria-hidden="true">${steps.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("")}</span>
        ${last ? "" : `<button type="button" class="skip" data-k="skip">${esc(t("Skip"))}</button>`}${i ? `<button type="button" data-k="back">${esc(t("Back"))}</button>` : ""}
        ${s.action ? `<button type="button" class="go" data-k="act">${esc(s.action.label)}</button>` : ""}<button type="button" class="${s.action ? "" : "go"}" data-k="next">${esc(last ? (s.action ? t("Later") : t("Let's go")) : t("Next"))}</button></div>`;
      card.setAttribute("aria-labelledby", "kbt-h");
      const el = s.sel && document.querySelector(s.sel);
      if (visible(el)) {
        const r = el.getBoundingClientRect();
        if (r.top < 70 || r.bottom > innerHeight - 40) el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
      place(); setTimeout(place, 380); // again after the scroll
      (card.querySelector(".go") || card.querySelector("button")).focus({ preventScroll: true });
    };
    const close = (done = true) => {
      layer.remove(); removeEventListener("resize", place); removeEventListener("scroll", place, true); document.removeEventListener("keydown", key, true);
      open = null;
      if (prevFocus && prevFocus.focus) try { prevFocus.focus({ preventScroll: true }); } catch {}
      if (done && opts.onDone) opts.onDone();
    };
    const key = (e) => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); if (i < steps.length - 1) show(i + 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); show(i - 1); }
      else if (e.key === "Tab") { // focus stays in the card
        const b = [...card.querySelectorAll("button")]; if (!b.length) return;
        const k = b.indexOf(document.activeElement), n = (k + (e.shiftKey ? -1 : 1) + b.length) % b.length;
        e.preventDefault(); b[n].focus();
      }
    };
    card.addEventListener("click", (e) => {
      const k = e.target.closest("button") && e.target.closest("button").dataset.k;
      if (k === "act") { const a = steps[i].action; close(); if (a && a.run) a.run(); }
      else if (k === "next") { if (i === steps.length - 1) close(); else show(i + 1); }
      else if (k === "back") show(i - 1);
      else if (k === "skip") close();
    });
    addEventListener("resize", place); addEventListener("scroll", place, true); document.addEventListener("keydown", key, true);
    open = { close };
    show(0);
  }
  window.KBTour = { start, isOpen: () => !!open, close: () => open && open.close(false) };
})();
