import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("workspace foundation", () => {
  it("does not claim registry connectivity", () => {
    const source = readFileSync(new URL("./index.tsx", import.meta.url), "utf8");
    expect(source).toContain("Registry not connected");
    expect(source).toContain("Awaiting authenticated registry");
  });
});
