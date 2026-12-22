import { clientNetwork } from "../lib/ip";
import { hmacHex } from "../lib/tokens";
import type { Ctx } from "./context";

/** Rate-limit key part for the client's network: salted hash, never the raw address. */
export async function clientKey(c: Ctx): Promise<string> {
  const network = clientNetwork(c.req.header("cf-connecting-ip") ?? "unknown");
  return (await hmacHex(c.env.SESSION_SECRET, `ip:${network}`)).slice(0, 20);
}
