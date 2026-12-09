export type LaborInput = { role: string; hours: number; rate: number };
export type ExpenseInput = { label: string; amount: number };
export type PricingInput = {
  labor: LaborInput[];
  expenses: ExpenseInput[];
  overheadPercent: number;
  reservePercent: number;
  marginPercent: number;
};

export type PricingResult =
  { ok: true; price: number; labor: number; expenses: number } | { ok: false; error: string };

function validAmount(value: number) {
  return Number.isFinite(value) && value >= 0;
}

export function calculateSupplierPrice(input: PricingInput): PricingResult {
  if (input.labor.length === 0)
    return {
      ok: false,
      error: "Add at least one labor role with hours and a direct-cost hourly rate.",
    };
  if (
    input.labor.some((row) => !row.role.trim() || !validAmount(row.hours) || !validAmount(row.rate))
  ) {
    return {
      ok: false,
      error: "Each labor role needs a name and nonnegative, finite hours and hourly rate.",
    };
  }
  if (input.expenses.some((row) => !row.label.trim() || !validAmount(row.amount))) {
    return { ok: false, error: "Each expense needs a label and a nonnegative, finite USD amount." };
  }
  if (!validAmount(input.overheadPercent) || input.overheadPercent > 100) {
    return { ok: false, error: "Overhead must be a finite percentage from 0 through 100." };
  }
  if (!validAmount(input.reservePercent) || input.reservePercent > 100) {
    return { ok: false, error: "Reserve must be a finite percentage from 0 through 100." };
  }
  if (!validAmount(input.marginPercent) || input.marginPercent >= 100) {
    return {
      ok: false,
      error: "Margin must be a finite percentage from 0 up to, but not including, 100.",
    };
  }

  const labor = input.labor.reduce((total, row) => total + row.hours * row.rate, 0);
  const expenses = input.expenses.reduce((total, row) => total + row.amount, 0);
  const price =
    ((labor + expenses + labor * (input.overheadPercent / 100)) *
      (1 + input.reservePercent / 100)) /
    (1 - input.marginPercent / 100);
  if (![labor, expenses, price].every(Number.isFinite))
    return { ok: false, error: "The entered values exceed the supported calculation range." };

  return { ok: true, price: Math.round((price + Number.EPSILON) * 100) / 100, labor, expenses };
}
