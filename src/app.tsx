import { Hono } from "hono";
import type { Env } from "./env";
import { floodBrake, limitBody, sameOrigin, securityHeaders } from "./lib/security";
import { admin } from "./routes/admin";
import { api } from "./routes/api";
import { pub } from "./routes/public";
import { Message } from "./views/layout";

export const app = new Hono<{ Bindings: Env }>();

app.use("*", securityHeaders, floodBrake, sameOrigin, limitBody);
app.route("/", api);
app.route("/", admin);
app.route("/", pub);

app.notFound((c) => c.html(<Message title="Not found" text="There's nothing here." link={{ href: "/", label: "Home" }} />, 404));
app.onError((err, c) => {
  console.error(err);
  if (c.req.path.includes("/api/")) return c.json({ error: "Something went wrong." }, 500);
  return c.html(<Message title="Something went wrong" text="Please try again." />, 500);
});
