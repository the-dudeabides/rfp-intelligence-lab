import { StickySectionHeading } from "@/components/sticky-workspace";
import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Plus, Trash2 } from "lucide-react";
import {
  budgetPilotCases,
  manualResearchChecklist,
  pilotForOpportunity,
  type PilotEvidence,
} from "@/lib/budget-intelligence";
import { calculateSupplierPrice } from "@/lib/budget-pricing";
import { safeUrl, type Opportunity } from "@/lib/registry-model";

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const inputClass =
  "mt-1 w-full min-w-0 rounded-md border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-teal-300";
const smallButton =
  "inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1.5 text-xs text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-teal-300";

type LaborRow = { role: string; hours: string; rate: string };
type ExpenseRow = { label: string; amount: string };
const emptyLabor = (): LaborRow => ({ role: "", hours: "", rate: "" });
const emptyExpense = (): ExpenseRow => ({ label: "", amount: "" });

function EvidenceItem({ evidence }: { evidence: PilotEvidence }) {
  const url = safeUrl(evidence.url);
  const amount =
    evidence.amount !== undefined
      ? money.format(evidence.amount)
      : evidence.low !== undefined && evidence.high !== undefined
        ? `${money.format(evidence.low)}–${money.format(evidence.high)}`
        : "Amount not supplied";
  const authority =
    evidence.authoritative === true
      ? "Authoritative source supplied"
      : evidence.authoritative === false
        ? "Secondary · unverified estimate"
        : "Authority status not supplied";
  return (
    <li className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-slate-200">{evidence.kind.replaceAll("_", " ")}</span>
        <span
          className={
            evidence.authoritative === false ? "text-xs text-amber-200" : "text-xs text-slate-400"
          }
        >
          {authority}
        </span>
      </div>
      <p className="mt-2 text-sm text-slate-200">
        {amount}
        {evidence.currency ? ` ${evidence.currency}` : ""}
      </p>
      <p className="mt-1 text-xs text-slate-400">
        Retrieved {evidence.retrieved} · {evidence.locator}
      </p>
      <p className="mt-2 text-sm text-slate-300">{evidence.basis}</p>
      {evidence.kind === "annual_vendor_payments" && (
        <p className="mt-2 text-xs text-amber-200">
          Aggregate annual compensation, not a contract award or project comparable.
        </p>
      )}
      {evidence.id === "p-nnphi" && (
        <p className="mt-2 text-xs text-amber-200">
          Narrower scope: the $60K NNPHI ceiling is not directly comparable, and its published dates
          are internally inconsistent.
        </p>
      )}
      {evidence.kind === "secondary_estimate" && (
        <p className="mt-2 text-xs text-amber-200">
          Secondary unverified estimate; not an issuer-confirmed budget or award.
        </p>
      )}
      {url ? (
        <a
          className="mt-2 inline-block break-all text-xs text-teal-300 underline"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open supplied source
        </a>
      ) : (
        <p className="mt-2 text-xs text-slate-400">No safe source URL supplied.</p>
      )}
    </li>
  );
}

const overviewMoney = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const overviewStatus: Record<string, string> = {
  "RFP-PEW-2026-PHDI-02": "Scenario range",
  "RFP-ALPHARETTA-27-104": "No full-scope model",
  "RFP-CHARLOTTEWORKS-202611-AINAV": "Phase 1 + assumed 12-month support scenarios",
  "RFP-LIFEPATH-ADMIN-2027-002": "Per assigned project only",
  "RFP-NEWPORTNEWS-27-2371-3608": "No model",
};

export function BudgetIntelligenceOverview({
  opportunities,
  publishedCeiling,
  onOpenOpportunity,
}: {
  opportunities: Opportunity[];
  publishedCeiling: number;
  onOpenOpportunity: (id: string, issuer: string) => void;
}) {
  const pricedCount = budgetPilotCases.filter((pilot) => pilot.scenarios.length > 0).length;
  const undisclosedCount = budgetPilotCases.filter(
    (pilot) => pilot.published_budget === null,
  ).length;

  return (
    <section
      aria-label="Budget Intelligence overview"
      className="rfp-sticky-on-surface mt-6 rounded-xl border border-slate-700 bg-slate-900 p-5"
    >
      <StickySectionHeading className="font-semibold text-teal-200">Budget Intelligence</StickySectionHeading>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="mt-1 text-xs text-slate-400">
          Analyst-supplied Workstream B pilot context · read-only · client-side only
        </p>
        <span className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-300">
          Exact canonical ID matching
        </span>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div
          aria-label={`${budgetPilotCases.length} exact-ID opportunities`}
          className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"
        >
          <p className="text-2xl font-semibold">{budgetPilotCases.length}</p>
          <p className="mt-1 text-xs text-slate-400">exact-ID opportunities</p>
        </div>
        <div
          aria-label={`${pricedCount} with illustrative pricing`}
          className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"
        >
          <p className="text-2xl font-semibold">{pricedCount}</p>
          <p className="mt-1 text-xs text-slate-400">with illustrative pricing</p>
        </div>
        <div
          aria-label={`${undisclosedCount} issuer budgets not disclosed / not verified`}
          className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"
        >
          <p className="text-2xl font-semibold">{undisclosedCount}</p>
          <p className="mt-1 text-xs text-slate-400">issuer budgets not disclosed / not verified</p>
        </div>
      </div>

      <p className="mt-4 rounded-lg border border-amber-800 bg-slate-950/60 p-3 text-sm text-amber-200">
        Modeled values are low-confidence supplier estimates and are excluded from the{" "}
        {overviewMoney.format(publishedCeiling)} published-ceilings metric and confirmed totals.
      </p>

      <div className="mt-4 grid gap-2">
        {budgetPilotCases.map((pilot) => {
          const opportunity = opportunities.find((item) => item.id === pilot.id);
          const range = pilot.supplier_price_range;
          return (
            <article
              aria-label={`Pilot summary ${pilot.id}`}
              className="grid gap-3 rounded-lg border border-slate-800 bg-slate-950/40 p-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"
              key={pilot.id}
            >
              <div className="min-w-0">
                <p className="font-medium text-slate-100">{opportunity?.issuer ?? pilot.id}</p>
                <p className="mt-1 text-xs text-slate-400">
                  {opportunity?.scope ?? "Not present in the current canonical registry"} ·{" "}
                  {pilot.id}
                </p>
                <p className="mt-2 text-sm text-slate-300">{overviewStatus[pilot.id]}</p>
                {range && (
                  <p className="mt-1 text-sm text-teal-200">
                    Illustrative scenario range: {overviewMoney.format(range.low)}–
                    {overviewMoney.format(range.high)} {range.currency}
                  </p>
                )}
              </div>
              <button
                type="button"
                className={
                  smallButton + " justify-center disabled:cursor-not-allowed disabled:opacity-40"
                }
                disabled={!opportunity}
                onClick={() => {
                  if (opportunity) onOpenOpportunity(opportunity.id, opportunity.issuer);
                }}
              >
                Open opportunity details
              </button>
            </article>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Opens a temporary issuer search in the existing combined Opportunities view. No saved view,
        profile, record update, research request or automated work is created.
      </p>
    </section>
  );
}

function ScenarioBuilder() {
  const [laborRows, setLaborRows] = useState<LaborRow[]>([emptyLabor()]);
  const [expenseRows, setExpenseRows] = useState<ExpenseRow[]>([emptyExpense()]);
  const [overhead, setOverhead] = useState("0");
  const [reserve, setReserve] = useState("0");
  const [margin, setMargin] = useState("0");

  const calculation = useMemo(() => {
    const hasInput = [
      ...laborRows.flatMap((row) => Object.values(row)),
      ...expenseRows.flatMap((row) => Object.values(row)),
    ].some((value) => value.trim() !== "");
    if (!hasInput) return null;
    const number = (value: string) => (value.trim() === "" ? Number.NaN : Number(value));
    const labor = laborRows
      .filter((row) => Object.values(row).some((value) => value.trim() !== ""))
      .map((row) => ({ role: row.role, hours: number(row.hours), rate: number(row.rate) }));
    const expenses = expenseRows
      .filter((row) => Object.values(row).some((value) => value.trim() !== ""))
      .map((row) => ({ label: row.label, amount: number(row.amount) }));
    return calculateSupplierPrice({
      labor,
      expenses,
      overheadPercent: number(overhead),
      reservePercent: number(reserve),
      marginPercent: number(margin),
    });
  }, [laborRows, expenseRows, overhead, reserve, margin]);

  const updateLabor = (index: number, key: keyof LaborRow, value: string) =>
    setLaborRows((rows) => rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  const updateExpense = (index: number, key: keyof ExpenseRow, value: string) =>
    setExpenseRows((rows) => rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)));

  return (
    <section
      aria-label="Illustrative labor pricing calculator"
      className="mt-5 rounded-lg border border-slate-700 bg-slate-950/50 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-medium text-slate-100">Illustrative labor pricing calculator</h4>
        <span className="rounded-full border border-teal-800 px-2 py-1 text-xs text-teal-200">
          Illustrative only
        </span>
      </div>
      <p className="mt-2 text-xs text-slate-400">
        USD only. Enter direct-cost labor rates; overhead and margin are not already included, so
        neither is counted twice. Pilot labor and expense totals have no role, hours or rate
        breakdown and are not loaded into this calculator.
      </p>
      <p className="mt-1 text-xs text-slate-400">
        This result stays local to this open panel and never changes pilot figures, published
        ceilings, pipeline totals, opportunity budgets, qualification or pursuit state.
      </p>

      <div className="mt-4 space-y-2">
        <p className="text-sm font-medium text-slate-300">Labor roles</p>
        {laborRows.map((row, index) => (
          <div
            className="grid gap-2 rounded-md border border-slate-800 p-2 sm:grid-cols-[minmax(120px,1fr)_100px_120px_auto]"
            key={index}
          >
            <label className="text-xs text-slate-400">
              Role
              <input
                aria-label={`Labor role ${index + 1}`}
                className={inputClass}
                value={row.role}
                onChange={(event) => updateLabor(index, "role", event.target.value)}
                placeholder="e.g. Project lead"
              />
            </label>
            <label className="text-xs text-slate-400">
              Hours
              <input
                aria-label={`Labor hours ${index + 1}`}
                className={inputClass}
                type="number"
                min="0"
                step="any"
                value={row.hours}
                onChange={(event) => updateLabor(index, "hours", event.target.value)}
                placeholder="0"
              />
            </label>
            <label className="text-xs text-slate-400">
              USD / hour
              <input
                aria-label={`Labor rate ${index + 1}`}
                className={inputClass}
                type="number"
                min="0"
                step="any"
                value={row.rate}
                onChange={(event) => updateLabor(index, "rate", event.target.value)}
                placeholder="0.00"
              />
            </label>
            <button
              type="button"
              aria-label={`Remove labor role ${index + 1}`}
              className={smallButton + " self-end"}
              onClick={() => setLaborRows((rows) => rows.filter((_, i) => i !== index))}
            >
              <Trash2 className="size-3" aria-hidden="true" />
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          className={smallButton}
          onClick={() => setLaborRows((rows) => [...rows, emptyLabor()])}
        >
          <Plus className="size-3" aria-hidden="true" />
          Add labor role
        </button>
      </div>

      <div className="mt-4 space-y-2">
        <p className="text-sm font-medium text-slate-300">Expenses</p>
        {expenseRows.map((row, index) => (
          <div
            className="grid gap-2 rounded-md border border-slate-800 p-2 sm:grid-cols-[minmax(120px,1fr)_140px_auto]"
            key={index}
          >
            <label className="text-xs text-slate-400">
              Label
              <input
                aria-label={`Expense label ${index + 1}`}
                className={inputClass}
                value={row.label}
                onChange={(event) => updateExpense(index, "label", event.target.value)}
                placeholder="e.g. Travel"
              />
            </label>
            <label className="text-xs text-slate-400">
              USD amount
              <input
                aria-label={`Expense amount ${index + 1}`}
                className={inputClass}
                type="number"
                min="0"
                step="any"
                value={row.amount}
                onChange={(event) => updateExpense(index, "amount", event.target.value)}
                placeholder="0.00"
              />
            </label>
            <button
              type="button"
              aria-label={`Remove expense ${index + 1}`}
              className={smallButton + " self-end"}
              onClick={() => setExpenseRows((rows) => rows.filter((_, i) => i !== index))}
            >
              <Trash2 className="size-3" aria-hidden="true" />
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          className={smallButton}
          onClick={() => setExpenseRows((rows) => [...rows, emptyExpense()])}
        >
          <Plus className="size-3" aria-hidden="true" />
          Add expense
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-slate-400">
          Overhead %
          <input
            aria-label="Overhead percentage"
            className={inputClass}
            type="number"
            min="0"
            max="100"
            step="any"
            value={overhead}
            onChange={(event) => setOverhead(event.target.value)}
          />
        </label>
        <label className="text-xs text-slate-400">
          Reserve %
          <input
            aria-label="Reserve percentage"
            className={inputClass}
            type="number"
            min="0"
            max="100"
            step="any"
            value={reserve}
            onChange={(event) => setReserve(event.target.value)}
          />
        </label>
        <label className="text-xs text-slate-400">
          Margin %
          <input
            aria-label="Margin percentage"
            className={inputClass}
            type="number"
            min="0"
            max="100"
            step="any"
            value={margin}
            onChange={(event) => setMargin(event.target.value)}
          />
        </label>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Formula: ((labor + expenses + labor × overhead%) × (1 + reserve%)) ÷ (1 − margin%)
      </p>
      <div className="mt-3 rounded-md border border-slate-800 bg-slate-900 p-3" aria-live="polite">
        <p className="text-xs text-slate-400">Estimated supplier price</p>
        <p className="mt-1 text-xl font-semibold text-slate-100">
          {calculation?.ok ? money.format(calculation.price) : "Not calculated"}
        </p>
        {calculation && !calculation.ok && (
          <p role="alert" className="mt-1 text-xs text-amber-200">
            {calculation.error}
          </p>
        )}
        {!calculation && (
          <p className="mt-1 text-xs text-slate-400">
            Enter at least one complete labor role to calculate.
          </p>
        )}
      </div>
    </section>
  );
}

export function BudgetIntelligencePanel({ opportunityId }: { opportunityId: string }) {
  const [briefOpen, setBriefOpen] = useState(false);
  const pilot = pilotForOpportunity(opportunityId);
  return (
    <section
      aria-label={`Budget intelligence for ${opportunityId}`}
      className="mt-5 rounded-xl border border-slate-700 bg-slate-900/70 p-4"
      data-testid="budget-intelligence"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-teal-200">Budget intelligence</h3>
        <span className="text-xs text-slate-400">Read-only · client-side only</span>
      </div>
      <p className="mt-2 text-xs text-slate-400">
        Analyst-supplied Workstream B pilot content retrieved 2026-12-09; not independently
        authenticated by this module. No estimates enter canonical records or confirmed totals.
      </p>

      {pilot ? (
        <>
          <div className="mt-4 rounded-lg border border-slate-700 bg-slate-950/60 p-3">
            <h4 className="text-sm font-medium text-slate-300">Published issuer budget</h4>
            <p className="mt-1 text-lg font-semibold text-slate-100">
              {pilot.published_budget === null
                ? "Not disclosed / not verified"
                : money.format(pilot.published_budget)}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Status: {pilot.published_status.replaceAll("_", " ")} · Issuer budget confidence:{" "}
              {pilot.issuer_budget_confidence}
            </p>
            <p className="mt-2 text-xs text-slate-400">
              Never inferred from supplier scenarios or contextual evidence.
            </p>
          </div>

          <section aria-label="Illustrative supplier pricing" className="mt-4">
            <h4 className="font-medium text-slate-200">Illustrative supplier pricing</h4>
            <p className="mt-1 text-xs text-amber-200">
              Modeled values · low confidence · not an issuer allocation · not included in confirmed
              pipeline.
            </p>
            {pilot.supplier_price_range ? (
              <p className="mt-2 text-sm text-slate-200">
                Modeled range: {money.format(pilot.supplier_price_range.low)}–
                {money.format(pilot.supplier_price_range.high)}{" "}
                {pilot.supplier_price_range.currency} · Confidence:{" "}
                {pilot.supplier_price_range.confidence}
                <br />
                <span className="text-xs text-slate-400">{pilot.supplier_price_range.basis}</span>
              </p>
            ) : (
              <p className="mt-2 text-sm text-slate-400">
                No illustrative supplier price range supplied.
              </p>
            )}
            {pilot.scenarios.length > 0 ? (
              <div className="mt-3 grid gap-3">
                {pilot.scenarios.map((scenario) => (
                  <article
                    key={scenario.name}
                    className="rounded-lg border border-slate-800 bg-slate-950/50 p-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h5 className="font-medium text-slate-200">{scenario.name}</h5>
                      <p className="font-semibold text-teal-200">
                        {money.format(scenario.price)} {scenario.currency}
                      </p>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {scenario.status.replaceAll("_", " ")} · Supplied labor aggregate{" "}
                      {money.format(scenario.labor)} · Supplied expenses aggregate{" "}
                      {money.format(scenario.expenses)}
                    </p>
                    <p className="mt-2 text-sm text-slate-300">{scenario.assumptions}</p>
                    <p className="mt-2 text-xs text-slate-500">
                      Aggregates are reference only; the source scenario contains no labor-role,
                      hours or rate detail.
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-400">
                No illustrative supplier scenarios supplied.
              </p>
            )}
          </section>

          <section
            aria-label="Commercial feasibility"
            className="mt-5 rounded-lg border border-slate-700 bg-slate-950/60 p-3"
          >
            <h4 className="font-medium text-slate-200">Commercial feasibility</h4>
            <p className="mt-1 text-xs text-slate-400">
              Analyst-supplied context only; not a formal go/no-go decision, financial advice or a
              qualification/pursuit decision.
            </p>
            <p className="mt-3 text-xs font-medium uppercase tracking-wide text-slate-400">
              Decision status
            </p>
            <p className="mt-1 text-sm text-slate-200">
              {pilot.commercial_feasibility.decision_status}
            </p>
            <p className="mt-2 text-sm text-slate-300">{pilot.commercial_feasibility.context}</p>
            <p className="mt-2 text-xs text-slate-500">
              This context does not alter canonical fields, published budgets, confirmed totals or
              qualification/pursuit state.
            </p>
          </section>

          <section aria-label="Pilot evidence" className="mt-5">
            <h4 className="font-medium text-slate-200">Evidence and provenance</h4>
            <ul className="mt-3 grid gap-3">
              {pilot.evidence.map((evidence) => (
                <EvidenceItem evidence={evidence} key={evidence.id} />
              ))}
            </ul>
          </section>

          <section aria-label="Research still needed" className="mt-5">
            <h4 className="font-medium text-slate-200">Research still needed</h4>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">
              {pilot.open_questions.map((question) => (
                <li key={question}>{question}</li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        <p className="mt-4 rounded-lg border border-slate-800 bg-slate-950/50 p-3 text-sm text-slate-300">
          No Workstream B pilot analysis is supplied for this canonical record. No issuer budget or
          supplier estimate has been inferred.
        </p>
      )}

      <div className="mt-5 border-t border-slate-800 pt-4">
        <button
          type="button"
          className={smallButton}
          aria-expanded={briefOpen}
          onClick={() => setBriefOpen((open) => !open)}
        >
          {briefOpen ? (
            <ChevronUp className="size-3" aria-hidden="true" />
          ) : (
            <ChevronDown className="size-3" aria-hidden="true" />
          )}
          {briefOpen ? "Close manual research brief" : "Open manual research brief"}
        </button>
        <p className="mt-2 text-xs text-slate-400">
          Prepares a manual research brief only. It does not fetch sources automatically, save data
          or trigger a scheduled job.
        </p>
        {briefOpen && (
          <div
            className="mt-3 rounded-lg border border-teal-900 bg-slate-950/70 p-3"
            aria-label="Ephemeral manual research brief"
          >
            <p className="text-sm font-medium text-slate-200">
              Ephemeral checklist for {opportunityId}
            </p>
            {pilot && pilot.open_questions.length > 0 && (
              <>
                <p className="mt-3 text-xs font-medium text-slate-400">Pilot open questions</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-300">
                  {pilot.open_questions.map((question) => (
                    <li key={question}>{question}</li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-3 text-xs font-medium text-slate-400">Manual verification checklist</p>
            <ul className="mt-1 space-y-2">
              {manualResearchChecklist.map((item) => (
                <li key={item} className="flex gap-2 text-sm text-slate-300">
                  <span
                    aria-hidden="true"
                    className="mt-1 size-3 shrink-0 rounded-sm border border-slate-600"
                  />
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-500">
              Closing or refreshing discards this view; no research result is stored.
            </p>
          </div>
        )}
      </div>
      <ScenarioBuilder />
    </section>
  );
}
