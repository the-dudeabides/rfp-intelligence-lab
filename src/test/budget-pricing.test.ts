import { describe, expect, it } from "vitest";
import { calculateSupplierPrice } from "@/lib/budget-pricing";

const base = {
  labor: [{ role: "Advisor", hours: 100, rate: 200 }],
  expenses: [{ label: "Travel", amount: 1000 }],
  overheadPercent: 10,
  reservePercent: 5,
  marginPercent: 20,
};

describe("illustrative supplier pricing", () => {
  it("uses the required overhead, reserve and margin formula", () => {
    expect(calculateSupplierPrice(base)).toEqual({
      ok: true,
      price: 30187.5,
      labor: 20000,
      expenses: 1000,
    });
  });

  it("rounds the displayed result to decimal-safe cents", () => {
    expect(
      calculateSupplierPrice({
        labor: [{ role: "Advisor", hours: 1, rate: 10.105 }],
        expenses: [],
        overheadPercent: 0,
        reservePercent: 0,
        marginPercent: 0,
      }),
    ).toMatchObject({ ok: true, price: 10.11 });
  });

  it.each([
    ["negative hours", { labor: [{ role: "Advisor", hours: -1, rate: 100 }] }],
    ["nonfinite rate", { labor: [{ role: "Advisor", hours: 1, rate: Number.POSITIVE_INFINITY }] }],
    ["missing role", { labor: [{ role: "", hours: 1, rate: 100 }] }],
    ["negative expense", { expenses: [{ label: "Travel", amount: -1 }] }],
    ["nonfinite expense", { expenses: [{ label: "Travel", amount: Number.NaN }] }],
    ["negative overhead", { overheadPercent: -1 }],
    ["overhead above 100", { overheadPercent: 101 }],
    ["reserve above 100", { reservePercent: 101 }],
    ["margin of 100", { marginPercent: 100 }],
    ["negative margin", { marginPercent: -1 }],
  ])("rejects %s", (_name, override) => {
    expect(calculateSupplierPrice({ ...base, ...override }).ok).toBe(false);
  });

  it("requires a labor role instead of inventing a pilot staffing breakdown", () => {
    expect(calculateSupplierPrice({ ...base, labor: [] }).ok).toBe(false);
  });
});
