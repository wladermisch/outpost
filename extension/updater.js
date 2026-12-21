// Updater for the unpacked extension (as long as Rechess is not in the Chrome Web Store):
// downloads the latest release, checks it against GitHub's SHA-256, writes its files into the folder the extension
// was loaded from and reloads the extension. Chrome asks once for write access to that folder; the folder is checked
// to really be this extension (its manifest.json must match the running one byte for byte) before anything is written.
(() => {
  const REPO = "https://api.github.com/repos/wladermisch/rechess";
  const ASSETS = ["rechess-extension.zip", "outpost-extension.zip"]; // the download was called outpost-extension.zip before the rename
  const NAMES = ["Rechess", "Outpost"]; // this extension under its current and its former name

  // ---------- the folder handle, kept in IndexedDB (a handle can't go to chrome.storage) ----------
  const db = () => new Promise((res, rej) => { const r = indexedDB.open("outpost-updater", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const kv = async (mode, f) => { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction("kv", mode), q = f(tx.objectStore("kv")); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); }); };
  const getDir = () => kv("readonly", (s) => s.get("dir")).catch(() => null);
  const setDir = (h) => kv("readwrite", (s) => s.put(h, "dir"));

  const text = async (dir, name) => { try { return await (await (await dir.getFileHandle(name)).getFile()).text(); } catch { return null; } };
  async function isThisExtension(dir) {
    const mine = await (await fetch(chrome.runtime.getURL("manifest.json"))).text();
    return (await text(dir, "manifest.json")) === mine;
  }
  // the folder: the remembered one if it is still right and writable, else picked by the user
  async function folder(say) {
    let dir = await getDir();
    if (dir) {
      const ok = (await dir.queryPermission({ mode: "readwrite" })) === "granted" || (await dir.requestPermission({ mode: "readwrite" })) === "granted";
      if (!ok || !(await isThisExtension(dir))) dir = null;
    }
    if (!dir) {
      say(t("Choose the folder Rechess was unpacked into (the one with manifest.json) and allow editing."));
      dir = await window.showDirectoryPicker({ id: "outpost-folder", mode: "readwrite" });
      if (!(await isThisExtension(dir))) throw new Error(t("That folder is not this Rechess extension. Choose the folder you loaded under Extensions."));
      await setDir(dir);
    }
    return dir;
  }

  // ---------- a small zip reader (stored and deflated entries, which is all the release uses) ----------
  async function inflate(bytes) {
    const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function unzip(buf) {
    const v = new DataView(buf), u8 = new Uint8Array(buf);
    let e = buf.byteLength - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error("zip: no directory");
    const n = v.getUint16(e + 10, true);
    let p = v.getUint32(e + 16, true);
    const out = [], dec = new TextDecoder();
    for (let i = 0; i < n; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error("zip: broken directory");
      const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), real = v.getUint32(p + 24, true);
      const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + xl + cl;
      if (name.endsWith("/")) continue;
      if (!/^[\w.\-]+(\/[\w.\-]+)*$/.test(name) || name.split("/").some((s) => s === "." || s === "..")) throw new Error("zip: unsafe name " + name);
      const start = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), raw = u8.subarray(start, start + size);
      const data = method === 0 ? raw.slice() : method === 8 ? await inflate(raw) : null;
      if (!data || data.length !== real) throw new Error("zip: cannot read " + name);
      out.push({ name, data });
    }
    return out;
  }

  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  async function exists(dir, name) {
    try {
      const parts = name.split("/"), file = parts.pop(); let d = dir;
      for (const s of parts) d = await d.getDirectoryHandle(s);
      return (await (await d.getFileHandle(file)).getFile()).size > 0;
    } catch { return false; }
  }
  async function write(dir, name, data) {
    const parts = name.split("/"), file = parts.pop();
    let d = dir;
    for (const s of parts) d = await d.getDirectoryHandle(s, { create: true });
    const w = await (await d.getFileHandle(file, { create: true })).createWritable();
    await w.write(data); await w.close();
  }

  // only for an unpacked copy: from the Web Store Chrome updates by itself
  async function available() {
    if (!window.showDirectoryPicker || !window.DecompressionStream) return false;
    try { return (await chrome.management.getSelf()).installType === "development"; } catch { return false; }
  }

  // Must start from a click: Chrome asks for the folder there. prog(fraction 0..1, label) drives the progress bar.
  async function run(say, prog = () => {}) {
    const dir = await folder(say);
    say(t("Loading the latest version …")); prog(0.02);
    const rel = await (await fetch(REPO + "/releases/latest", { headers: { Accept: "application/vnd.github+json" } })).json();
    const a = ASSETS.map((n) => (rel.assets || []).find((x) => x.name === n)).find(Boolean);
    if (!a) throw new Error(t("The release has no {f}.", { f: ASSETS[0] }));
    // the API link redirects to GitHub's file server; the extension needs permission for both (manifest), else Chrome blocks it.
    // The plain download link is the fallback.
    let buf = null, why = "";
    for (const url of [`${REPO}/releases/assets/${a.id}`, a.browser_download_url].filter(Boolean)) {
      try {
        const r = await fetch(url, url.includes("api.github.com") ? { headers: { Accept: "application/octet-stream" } } : {});
        if (!r.ok) { why = t("Download failed (error {n}).", { n: r.status }); continue; }
        // read in pieces, so the bar can show how much has arrived
        const total = a.size || +r.headers.get("content-length") || 0, reader = r.body.getReader(), parts = [];
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value); got += value.length;
          if (total) prog(0.02 + 0.68 * Math.min(1, got / total), t("Downloading … {a} of {b} MB", { a: (got / 1048576).toFixed(1), b: (total / 1048576).toFixed(1) }));
        }
        buf = await new Blob(parts).arrayBuffer(); break;
      } catch (e) { why = t("The download was blocked or the connection failed ({msg}).", { msg: (e && e.message) || e }); }
    }
    if (!buf) throw new Error(why || t("Download failed."));
    prog(0.72, t("Checking the download …"));
    const want = String(a.digest || "").replace(/^sha256:/, "");
    if (!want || hex(await crypto.subtle.digest("SHA-256", buf)) !== want) throw new Error(t("The download does not match the release's checksum. Nothing was changed."));
    const files = await unzip(buf), man = files.find((f) => f.name === "manifest.json");
    let next = null;
    try { next = JSON.parse(new TextDecoder().decode(man.data)); } catch {}
    if (!next || !NAMES.includes(next.name) || !NAMES.includes(chrome.runtime.getManifest().name)) throw new Error(t("The download is not Rechess. Nothing was changed."));
    say(t("Installing {v} …", { v: next.version }));
    // manifest.json last: if anything fails before, the old version still loads
    const rest = files.filter((f) => f.name !== "manifest.json");
    for (let i = 0; i < rest.length; i++) { await write(dir, rest[i].name, rest[i].data); prog(0.75 + 0.22 * ((i + 1) / rest.length), t("Installing {v} … {i} of {n} files", { v: next.version, i: i + 1, n: rest.length })); }
    // a virus scanner can delete a file right after it was written: then stop before the new manifest makes it count
    await new Promise((r) => setTimeout(r, 1500));
    const missing = [];
    for (const f of rest) { if (!(await exists(dir, f.name))) missing.push(f.name); }
    if (missing.length) throw new Error(t("{f} was removed right after writing, probably by a virus scanner (Windows Defender). The update was stopped. Allow the file in the scanner and try again.", { f: missing.slice(0, 3).join(", ") }));
    await write(dir, "manifest.json", man.data);
    prog(1, t("Updated to {v}. Rechess restarts …", { v: next.version }));
    await chrome.storage.local.set({ updDone: next.version });
    say(t("Updated to {v}. Rechess restarts …", { v: next.version }));
    setTimeout(() => chrome.runtime.reload(), 600);
  }

  const folderName = async () => { const d = await getDir(); return d ? d.name : null; };
  const forget = () => kv("readwrite", (s) => s.delete("dir")).catch(() => {});
  const installType = async () => { try { return (await chrome.management.getSelf()).installType; } catch { return null; } }; // "development" = loaded unpacked
  window.KBUpdater = { available, run, folderName, forget, installType };
})();
