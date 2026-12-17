import { app } from "./app";
import type { Env } from "./env";
import { purge } from "./game";

export default {
  fetch: app.fetch,
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(purge(env.DB, Date.now()));
  },
} satisfies ExportedHandler<Env>;
