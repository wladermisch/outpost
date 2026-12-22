// Rechess sync server as a Cloudflare Worker with a D1 database (the same core as the Node.js server).
import { config, handle, cleanup } from "../core.js";

const adapter = (D1) => ({
  get: (q, ...p) => D1.prepare(q).bind(...p).first(),
  all: async (q, ...p) => (await D1.prepare(q).bind(...p).all()).results || [],
  run: (q, ...p) => D1.prepare(q).bind(...p).run(),
});

export default {
  async fetch(req, env) {
    return handle(req, adapter(env.DB), config(env), req.headers.get("cf-connecting-ip") || "");
  },
  async scheduled(_ev, env) {
    await cleanup(adapter(env.DB), config(env));
  },
};
