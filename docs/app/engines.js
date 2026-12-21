// Engine models. "Lite" is bundled; bigger ones are downloaded on request, checked against a SHA-256
// and kept in the browser's Cache Storage (not in the extension package).
//  full  – Stockfish 19 Full: only the .wasm is downloaded, the small worker script is bundled
//  maia  – Maia 3 (human-like move predictions) + the ONNX Runtime wasm it runs on
(() => {
  const CACHE = "kibitz-engines";
  const MODELS = {
    lite: { name: "Stockfish 19 Lite", size: 1845971, bundled: true, js: "lib/stockfish-19-lite-single.js" },
    full: {
      name: "Stockfish 19 Full", size: 99169054, js: "lib/stockfish-19-single.js", maxWorkers: 3,
      files: [{ k: "wasm", url: "https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-single.wasm", size: 99169054, sha256: "mRvt4vJT67CP8B/MSCcPS5yOZrEtW9X41vUus+Ozp0A=" }],
    },
    maia: {
      name: "Maia 3 (23M)", size: 45790054 + 14848852,
      files: [
        { k: "model", url: "https://huggingface.co/bqrio/maia3-onnx/resolve/923df9a2e9396b54a09b168bb858ebbd5e5b76bc/maia3-23m.fp16.onnx", size: 45790054, sha256: "wJPkxU6tHKUaSlITXA8h9kuGOaBGnRKP6g0M3rb6wcc=" },
        { k: "ort", url: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.wasm", size: 14848852, sha256: "S4hMIDsPpI0Fe+MzLGVRP/hao8W93WlGrMD6t+zaAB0=" },
      ],
    },
  };
  // The cache is only written after the checksum was right, see install()
  const key = (id, k) => "https://kibitz.invalid/engine/" + id + "/" + k;
  const urls = {};

  const open = () => caches.open(CACHE);
  async function installed(id) {
    const m = MODELS[id]; if (!m) return false;
    if (m.bundled) return true;
    try { const c = await open(); for (const f of m.files) if (!(await c.match(key(id, f.k)))) return false; return true; } catch { return false; }
  }
  async function install(id, onProgress, signal) {
    const m = MODELS[id];
    if (!m || m.bundled) return;
    const total = m.files.reduce((a, f) => a + f.size, 0); let done = 0;
    const c = await open();
    for (const f of m.files) {
      const res = await fetch(f.url, { signal });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const parts = []; let got = 0;
      const rd = res.body.getReader();
      for (;;) {
        const { done: end, value } = await rd.read();
        if (end) break;
        parts.push(value); got += value.byteLength;
        onProgress && onProgress(done + got, total);
      }
      const blob = new Blob(parts, { type: "application/octet-stream" });
      const sum = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))));
      if (sum !== f.sha256) throw new Error("checksum");
      await c.put(key(id, f.k), new Response(blob));
      done += f.size;
    }
    try { navigator.storage.persist && navigator.storage.persist(); } catch {}
  }
  async function remove(id) {
    const m = MODELS[id]; if (!m || m.bundled) return;
    const c = await open();
    for (const f of m.files) { if (urls[id + f.k]) URL.revokeObjectURL(urls[id + f.k]); delete urls[id + f.k]; try { await c.delete(key(id, f.k)); } catch {} }
  }
  // blob: URL of a downloaded file (one per page)
  async function fileUrl(id, k) {
    if (!urls[id + k]) {
      const r = await (await open()).match(key(id, k));
      if (!r) return null;
      // wasm must be served as application/wasm, otherwise streaming compilation fails (and logs errors)
      const type = k === "wasm" || k === "ort" ? "application/wasm" : "application/octet-stream";
      urls[id + k] = URL.createObjectURL(new Blob([await r.blob()], { type }));
    }
    return urls[id + k];
  }
  // Stockfish: { id, js, maxWorkers } – the worker script to start (the downloaded wasm goes into the URL hash)
  async function resolve(id) {
    const m = MODELS[id];
    if (!m || m.bundled || !m.js || !(await installed(id))) return { id: "lite", js: MODELS.lite.js, maxWorkers: 16 };
    return { id, js: m.js + "#" + encodeURIComponent(await fileUrl(id, "wasm")) + ",worker", maxWorkers: m.maxWorkers || 16 };
  }
  const fmt = (n) => (n >= 1e6 ? Math.round(n / 1048576) + " MB" : (n / 1048576).toFixed(1) + " MB");
  // Download / remove controls for a model, drawn into `el`. o = { t, toast, onChange(installed) }
  async function box(id, el, o) {
    const m = MODELS[id], t = o.t || ((x) => x);
    if (m.bundled) { el.innerHTML = `<span class="muted">${t("Included in Lookout")}</span>`; return; }
    if (await installed(id)) {
      el.innerHTML = `<span style="color:var(--green, var(--good))">✓ ${t("Downloaded")}</span> <button class="btn sm" type="button" data-a="del">${t("Remove")}</button>`;
      el.querySelector("[data-a=del]").onclick = async () => { await remove(id); o.onChange && o.onChange(false); o.toast && o.toast(t("Model removed")); box(id, el, o); };
      return;
    }
    el.innerHTML = `<button class="btn primary" type="button" data-a="get">${t("Download")} (${fmt(m.size)})</button><div class="engprog" hidden><progress max="1" value="0"></progress> <span></span></div>`;
    el.querySelector("[data-a=get]").onclick = async () => {
      const btn = el.querySelector("[data-a=get]"), pr = el.querySelector(".engprog");
      btn.disabled = true; pr.hidden = false;
      try {
        await install(id, (got, total) => { pr.firstElementChild.value = got / total; pr.lastElementChild.textContent = `${fmt(got)} / ${fmt(total)}`; });
        o.onChange && o.onChange(true); o.toast && o.toast(t("Model downloaded"));
      } catch (e) { o.toast && o.toast(e.message === "checksum" ? t("Download was damaged – please try again") : t("Download failed – check your connection")); }
      box(id, el, o);
    };
  }
  window.KBEngines = { box, MODELS, installed, install, remove, resolve, fileUrl, fmt };
})();
