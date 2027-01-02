import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

describe("OPS-12 offline research controller", () => {
  it("passes the deterministic checkpoint and capacity regression suite", () => {
    expect(() => execFileSync("node", ["--test", "tools/ops12-research-controller.test.mjs"], { stdio: "pipe" })).not.toThrow();
  });
});
