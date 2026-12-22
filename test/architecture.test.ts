import { describe, expect, it } from "vitest";

/** The layers of src/ (docs/architecture.md) and what each may import, besides itself. */
const MAY_IMPORT: Record<string, readonly string[]> = {
  "limits.ts": [],
  lib: [],
  domain: [],
  "contract.ts": ["domain"],
  db: ["domain", "limits.ts"],
  services: ["contract.ts", "db", "domain", "lib", "limits.ts"],
  http: ["db", "domain", "env.ts", "lib", "limits.ts", "services"],
  views: ["contract.ts", "domain", "limits.ts"],
  routes: ["contract.ts", "db", "domain", "http", "lib", "limits.ts", "services", "views"],
  client: ["contract.ts", "domain"],
};

const files = import.meta.glob<string>("../src/**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
const sources = Object.entries(files).map(([path, code]) => ({ path: path.replace("../src/", ""), code }));
const layerOf = (path: string) => path.split("/")[0]!;

/** Relative imports of a file, as paths under src/. */
const importsOf = ({ path, code }: { path: string; code: string }) =>
  [...code.matchAll(/(?:from|import) "(\.[^"]+)"/g)].map((m) => new URL(m[1]!, `file:///${path}`).pathname.slice(1));

describe("code structure", () => {
  it("each layer imports only the layers below it", () => {
    const violations = sources.flatMap((file) => {
      const layer = layerOf(file.path);
      const allowed = MAY_IMPORT[layer];
      if (!allowed) return []; // index.ts, app.tsx and env.ts tie the layers together
      return importsOf(file)
        .map((path) => layerOf(path.includes("/") ? path : `${path}.ts`))
        .filter((target) => target !== layer && !allowed.includes(target))
        .map((target) => `${file.path} imports ${target}`);
    });
    expect(sources.length).toBeGreaterThan(30);
    expect(violations).toEqual([]);
  });

  it("only services run SQL", () => {
    const outside = sources.filter(
      ({ path, code }) => layerOf(path) !== "services" && /\.(prepare|batch)\(/.test(code),
    );
    expect(outside.map((f) => f.path)).toEqual([]);
  });
});
