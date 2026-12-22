import { describe, expect, it } from "vitest";
import { collapse, normKey } from "../src/domain/normalize";

describe("normalize", () => {
  it("trims, collapses whitespace and lowercases the key", () => {
    expect(collapse("  Move   the\tneedle ")).toBe("Move the needle");
    expect(normKey("  MOVE the  Needle")).toBe("move the needle");
  });
});
