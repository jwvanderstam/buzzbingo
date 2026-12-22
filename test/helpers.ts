import { env } from "cloudflare:workers";
import { app } from "../src/app";

export const ORIGIN = "https://bingo.test";
let ipCounter = 0;
export const freshIp = () => `10.0.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;

type Init = {
  method?: string;
  form?: Record<string, string | string[]>;
  json?: unknown;
  headers?: Record<string, string>;
  noOrigin?: boolean;
};

/** Minimal browser: cookie jar honouring Path, an IP, and same-origin Origin headers. */
export class Browser {
  cookies = new Map<string, { name: string; value: string; path: string }>();
  constructor(public ip = freshIp()) {}

  async req(path: string, init: Init = {}) {
    const method = init.method ?? (init.form || init.json !== undefined ? "POST" : "GET");
    const headers = new Headers(init.headers);
    headers.set("cf-connecting-ip", this.ip);
    if (method !== "GET" && !init.noOrigin && !headers.has("origin")) headers.set("origin", ORIGIN);
    const urlPath = path.split("?")[0]!;
    const cookie = [...this.cookies.values()]
      .filter((c) => urlPath === c.path || urlPath.startsWith(c.path.endsWith("/") ? c.path : `${c.path}/`))
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");
    if (cookie && !headers.has("cookie")) headers.set("cookie", cookie);
    let body: BodyInit | undefined;
    if (init.form) {
      const p = new URLSearchParams();
      for (const [k, v] of Object.entries(init.form)) for (const x of [v].flat()) p.append(k, x);
      body = p;
    } else if (init.json !== undefined) {
      body = JSON.stringify(init.json);
      headers.set("content-type", "application/json");
    }
    const res = await app.request(ORIGIN + path, { method, headers, body, redirect: "manual" }, env);
    for (const sc of res.headers.getSetCookie()) {
      const [pair, ...attrs] = sc.split(";").map((s) => s.trim());
      const eq = pair!.indexOf("=");
      const name = pair!.slice(0, eq);
      const value = pair!.slice(eq + 1);
      const p = attrs.find((a) => a.toLowerCase().startsWith("path="))?.slice(5) ?? "/";
      const expired = attrs.some((a) => /^max-age=0$/i.test(a)) || value === "";
      if (expired) this.cookies.delete(`${name}@${p}`);
      else this.cookies.set(`${name}@${p}`, { name, value, path: p });
    }
    return res;
  }

  cookie(name: string) {
    return [...this.cookies.values()].find((c) => c.name === name)?.value;
  }
}

export async function seedWords(n = 30) {
  const stmts = Array.from({ length: n }, (_, i) =>
    env.DB.prepare(
      "INSERT OR IGNORE INTO words (text, text_norm, status, created_at) VALUES (?1, ?2, 'approved', 0)",
    ).bind(`Word ${i}`, `word ${i}`),
  );
  await env.DB.batch(stmts);
}

export async function newGameday(host = new Browser()) {
  const res = await host.req("/gamedays", { form: {} });
  if (res.status !== 303) throw new Error(`create failed: ${res.status} ${await res.text()}`);
  const gid = res.headers.get("location")!.split("/")[2]!;
  const row = await env.DB.prepare("SELECT join_code FROM gamedays WHERE id = ?1")
    .bind(gid)
    .first<{ join_code: string }>();
  return { gid, code: row!.join_code, host };
}

export async function join(gid: string, code: string, nickname: string, b = new Browser()) {
  const r1 = await b.req(`/g/${gid}/code`, { form: { code } });
  if (r1.status !== 303) throw new Error(`code failed: ${r1.status}`);
  const r2 = await b.req(`/g/${gid}/join`, { form: { nickname } });
  if (r2.status !== 303) throw new Error(`join failed: ${r2.status} ${await r2.text()}`);
  return b;
}

export const mark = (b: Browser, gid: string, cell: number, marked = true) =>
  b.req(`/g/${gid}/api/mark`, { json: { cell, marked } });

export async function state(b: Browser, gid: string, v = -1) {
  const res = await b.req(`/g/${gid}/api/state?v=${v}&after=0`);
  return { res, body: res.status === 200 ? ((await res.json()) as any) : null };
}

export async function cardOf(b: Browser, gid: string): Promise<string[]> {
  const html = await (await b.req(`/g/${gid}`)).text();
  return [...html.matchAll(/class="cell[^"]*"[^>]*><span>([^<]*)<\/span>/g)].map((m) => m[1]!);
}

export const expire = (gid: string) =>
  env.DB.prepare("UPDATE gamedays SET ends_at = ?2 WHERE id = ?1")
    .bind(gid, Date.now() - 1)
    .run();
