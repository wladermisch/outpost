// Pool of Stockfish workers, shared by the extension (offscreen.js) and the web app (web-engine.js).
// The positions of a game are independent, so every worker takes a different one: nearly linear speedup without SharedArrayBuffer.
window.KBPool = (() => {
  const START_MS = 60000; // a worker that does not answer by then is broken (the Full model needs a few seconds to compile)
  // Most positions need ~100k nodes at depth 14, about one in fifty explodes to 3-9 million and held the whole game up
  // ("53 / 54" for a minute). The cap (3 million nodes at depth 14, above what Lichess gives a whole position) only touches about one
  // position in a hundred and ends such a search near the depth asked for, with the same best move; it grows
  // with the depth (about 1.7x per ply), so deeper settings still search deeper.
  const nodeCap = (depth) => Math.round(Math.max(800000, 3000000 * Math.pow(1.7, depth - 14)));

  class Engine {
    constructor(opts) {
      this.o = opts;
      this.busy = false;
      this.dead = null;
      this.listeners = new Set();
      this.failed = new Promise((_, rej) => (this.fail = (msg) => { if (!this.dead) { this.dead = new Error(msg); rej(this.dead); } }));
      this.failed.catch(() => {});
      this.w = new Worker(opts.js);
      this.w.onmessage = (e) => this.listeners.forEach((l) => l(String(e.data)));
      this.w.onerror = (e) => { if (e.preventDefault) e.preventDefault(); this.fail("engine: " + (e.message || "worker error")); };
      const timer = setTimeout(() => this.fail("engine: no answer"), START_MS);
      this.ready = this.init().then(() => clearTimeout(timer));
    }
    send(c) { this.w.postMessage(c); }
    waitFor(prefix) {
      return new Promise((res) => {
        const l = (line) => { if (line.startsWith(prefix)) { this.listeners.delete(l); res(line); } };
        this.listeners.add(l);
      });
    }
    async init() {
      this.send("uci"); await this.waitFor("uciok");
      this.send("setoption name MultiPV value 2");
      this.send("setoption name Hash value 16");
      this.send("isready"); await this.waitFor("readyok");
    }
    search(fen, depth) {
      return new Promise((res) => {
        const lines = [];
        const l = (line) => {
          if (line.startsWith("info") && line.includes(" pv ") && line.includes(" score ")) {
            const mpv = +(/multipv (\d+)/.exec(line) || [0, 1])[1];
            const d = +(/depth (\d+)/.exec(line) || [0, 0])[1];
            const sc = /score (cp|mate) (-?\d+)/.exec(line);
            if (!sc) return;
            const pv = line.split(" pv ")[1].trim().split(" ").slice(0, 4);
            const o = { depth: d, pv, uci: pv[0] };
            if (sc[1] === "cp") o.cp = +sc[2]; else o.mate = +sc[2];
            if (!lines[mpv - 1] || d >= lines[mpv - 1].depth) lines[mpv - 1] = o;
          } else if (line.startsWith("bestmove")) {
            this.listeners.delete(l);
            res(lines.filter(Boolean));
          }
        };
        this.listeners.add(l);
        this.send("position fen " + fen);
        this.send("go depth " + depth + " nodes " + nodeCap(depth));
      });
    }
    // Rejects when the worker dies, so nobody waits forever
    analyse(fen, depth) { return Promise.race([this.run(fen, depth), this.failed]); }
    async run(fen, depth) {
      await this.ready;
      const { quick, quickDepth, decisive } = this.o;
      if (quick && depth > quickDepth + 2) {
        const q = await this.search(fen, quickDepth), top = q[0];
        // no moves, mate found or clearly decided: the quick result is enough
        if (!top || top.mate !== undefined || Math.abs(top.cp) >= decisive) return q;
      }
      return this.search(fen, depth);
    }
    stop() { this.fail("closed"); this.w.terminate(); }
  }

  const clamp = (v, lo, hi, def) => (Number.isFinite(+v) && +v > 0 ? Math.max(lo, Math.min(hi, Math.round(+v))) : def);

  // cfg: { model, workers, quick, quickDepth, decisive } -> { analyse(fen, depth), close() }
  async function open(cfg = {}) {
    const r = await KBEngines.resolve(cfg.model || "lite"); // Lite unless a downloaded model was chosen
    const opts = { js: r.js, quick: cfg.quick !== false, quickDepth: clamp(cfg.quickDepth, 4, 20, 8), decisive: clamp(cfg.decisive, 100, 10000, 1500) };
    const n = Math.min(clamp(cfg.workers, 1, 32, 1), r.maxWorkers);
    let pool = Array.from({ length: n }, () => new Engine(opts)), closed = false;
    const queue = [];
    const pump = () => pool.forEach((eng) => {
      if (eng.busy || eng.dead || !queue.length) return;
      const job = queue.shift(); eng.busy = true;
      eng.analyse(job.fen, job.depth).then((lines) => { eng.busy = false; job.res(lines); pump(); }, (e) => {
        if (closed) return job.rej(e);
        // one broken worker must not stop the game: the others take over its position, the last one reports the error
        eng.stop(); pool = pool.filter((x) => x !== eng);
        if (pool.length) { queue.unshift(job); pump(); } else { job.rej(e); queue.splice(0).forEach((j) => j.rej(e)); }
      });
    });
    return {
      analyse: (fen, depth) => new Promise((res, rej) => {
        if (closed || !pool.length) return rej(new Error("engine: closed"));
        queue.push({ fen, depth: clamp(depth, 1, 30, 12), res, rej }); pump();
      }),
      close: () => { closed = true; pool.forEach((e) => e.stop()); pool = []; queue.splice(0).forEach((j) => j.rej(new Error("engine: closed"))); },
    };
  }
  return { open };
})();
