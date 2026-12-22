import { Hono } from "hono";
import type { ErrorResponse } from "./contract";
import type { AppEnv } from "./http/context";
import { floodBrake, limitBody, sameOrigin, securityHeaders } from "./http/security";
import { admin } from "./routes/admin";
import { api } from "./routes/api";
import { host } from "./routes/host";
import { join } from "./routes/join";
import { landing } from "./routes/landing";
import { play } from "./routes/play";
import { Message } from "./views/layout";

export const app = new Hono<AppEnv>();

// The order matters: headers go on every response, and cheap refusals come before any real work.
app.use("*", securityHeaders, floodBrake, sameOrigin, limitBody);
for (const routes of [landing, join, play, host, api, admin]) app.route("/", routes);

app.notFound((c) =>
  c.html(<Message title="Not found" text="There's nothing here." link={{ href: "/", label: "Home" }} />, 404),
);
app.onError((err, c) => {
  console.error(err);
  if (c.req.path.includes("/api/")) return c.json({ error: "Something went wrong." } satisfies ErrorResponse, 500);
  return c.html(<Message title="Something went wrong" text="Please try again." />, 500);
});
