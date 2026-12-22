import type { Context } from "hono";
import type { Env } from "../env";

export type AppEnv = { Bindings: Env };
export type Ctx = Context<AppEnv>;
