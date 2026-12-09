import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BudgetIntelligencePanel } from "@/components/budget-intelligence";
import { pilotForOpportunity } from "@/lib/budget-intelligence";
import { commercialMetrics, metrics, parseRegistry } from "@/lib/registry-model";

afterEach(cleanup);

describe("Workstream B pilot read model", () => {
  it("matches only exact canonical IDs and supplies no analysis for other records", () => {
    for (const id of [
      "RFP-PEW-2026-PHDI-02",
      "RFP-ALPHARETTA-27-104",
      "RFP-CHARLOTTEWORKS-202611-AINAV",
      "RFP-LIFEPATH-ADMIN-2027-002",
      "RFP-NEWPORTNEWS-27-2371-3608",
    ]) {
      expect(pilotForOpportunity(id)?.id).toBe(id);
      expect(pilotForOpportunity(id)?.include_estimate_in_confirmed_pipeline).toBe(false);
    }
    expect(pilotForOpportunity("RFP-PEW-2026-PHDI-02 ")).toBeNull();
    expect(pilotForOpportunity("RFP-UNKNOWN")).toBeNull();
  });

  it("keeps published ceilings and commercial metrics tied only to canonical fields", () => {
    const header = [
      "ID",
      "Issuer",
      "Scope",
      "Type",
      "Deadline raw",
      "Published USD",
      "Budget basis",
      "Review state",
      "Next action / notes",
      "Official URL",
      "Version",
    ];
    const registry = parseRegistry({
      retrievedAt: "2026-12-09T12:00:00Z",
      opportunities: [
        header,
        [
          "RFP-PEW-2026-PHDI-02",
          "Pew",
          "Scope",
          "RFP",
          "2099-01-01",
          75000,
          "ceiling 75000",
          "Research",
          "",
          "",
          1,
        ],
        [
          "RFP-ALPHARETTA-27-104",
          "Alpharetta",
          "Scope",
          "RFP",
          "2099-01-01",
          "",
          "unknown",
          "Research",
          "",
          "",
          1,
        ],
      ],
      qualification: [],
      runs: [],
      sources: [],
      evidence: [],
      activity: [["ID", "Version", "Event", "Run"]],
      writable: false,
      integrityIssues: [],
      writerMode: "paused",
    });
    const before = JSON.stringify(registry);
    expect(metrics(registry, new Date(registry.retrievedAt)).ceiling).toBe(75000);
    expect(commercialMetrics(registry, new Date(registry.retrievedAt))).toMatchObject({
      rangeMin: 0,
      rangeMax: 0,
    });
    expect(JSON.stringify(registry)).toBe(before);
    expect(pilotForOpportunity("RFP-PEW-2026-PHDI-02")?.supplier_price_range?.high).toBe(425000);
    expect(metrics(registry, new Date(registry.retrievedAt)).ceiling).toBe(75000);
  });
});

describe("Budget intelligence panel", () => {
  it("shows the exact analyst-supplied commercial feasibility status for each pilot ID", () => {
    const cases = [
      [
        "RFP-PEW-2026-PHDI-02",
        "Preliminary scoped price scenarios exist; feasibility undetermined.",
        "Pending clarification and validation of staffing, meeting, insurance and travel assumptions.",
      ],
      [
        "RFP-ALPHARETTA-27-104",
        "Not assessed.",
        "Controlling package and budget clause unavailable; no full-scope price.",
      ],
      [
        "RFP-CHARLOTTEWORKS-202611-AINAV",
        "Preliminary Phase 1 + assumed 12-month support scenarios only; feasibility undetermined.",
        "Pending architecture, support/SLA, hosting/API and security costs.",
      ],
      [
        "RFP-LIFEPATH-ADMIN-2027-002",
        "Per-assigned-project scenarios only; feasibility at assignment level undetermined.",
        "Pending assignment volume, data/PHI/security and vendor cost.",
      ],
      [
        "RFP-NEWPORTNEWS-27-2371-3608",
        "Not assessed.",
        "Official rate card, task-order terms and minimum guarantee unverified; no model supplied.",
      ],
    ] as const;

    for (const [id, status, context] of cases) {
      expect(pilotForOpportunity(id)?.commercial_feasibility).toEqual({
        decision_status: status,
        context,
      });
      const { unmount } = render(<BudgetIntelligencePanel opportunityId={id} />);
      const feasibility = within(screen.getByLabelText("Commercial feasibility"));
      expect(feasibility.getByText("Decision status")).toBeTruthy();
      expect(feasibility.getByText(status)).toBeTruthy();
      expect(feasibility.getByText(context)).toBeTruthy();
      expect(
        feasibility.getByText(
          /not a formal go\/no-go decision, financial advice or a qualification\/pursuit decision/,
        ),
      ).toBeTruthy();
      unmount();
    }

    render(<BudgetIntelligencePanel opportunityId="RFP-UNKNOWN" />);
    expect(screen.queryByLabelText("Commercial feasibility")).toBeNull();
  });

  it("separates the undisclosed issuer budget from modeled Pew scenarios and evidence", () => {
    render(<BudgetIntelligencePanel opportunityId="RFP-PEW-2026-PHDI-02" />);
    expect(screen.getByText("Published issuer budget")).toBeTruthy();
    expect(screen.getByText("Not disclosed / not verified")).toBeTruthy();
    expect(
      screen.getByText(
        /Modeled values · low confidence · not an issuer allocation · not included in confirmed pipeline/,
      ),
    ).toBeTruthy();
    expect(screen.getByText("Standard")).toBeTruthy();
    expect(screen.getByText("$285,000.00 USD")).toBeTruthy();
    expect(
      screen.getAllByText(
        /Aggregate annual compensation, not a contract award or project comparable/,
      ),
    ).toHaveLength(5);
    expect(
      screen.getByText(/Narrower scope: the \$60K NNPHI ceiling is not directly comparable/),
    ).toBeTruthy();
    expect(screen.getByText("Research still needed")).toBeTruthy();
  });

  it("marks secondary estimates and preserves non-pilot uncertainty", () => {
    const { unmount } = render(
      <BudgetIntelligencePanel opportunityId="RFP-NEWPORTNEWS-27-2371-3608" />,
    );
    expect(screen.getByText("$500,000.00–$5,000,000.00 USD")).toBeTruthy();
    expect(screen.getAllByText("Secondary · unverified estimate")).toHaveLength(1);
    expect(screen.getByText("No illustrative supplier price range supplied.")).toBeTruthy();
    unmount();
    render(<BudgetIntelligencePanel opportunityId="RFP-UNKNOWN" />);
    expect(screen.getByText(/No Workstream B pilot analysis is supplied/)).toBeTruthy();
  });

  it("opens an ephemeral manual research brief without fetching or saving", () => {
    render(<BudgetIntelligencePanel opportunityId="RFP-UNKNOWN" />);
    const button = screen.getByRole("button", { name: "Open manual research brief" });
    fireEvent.click(button);
    expect(screen.getByLabelText("Ephemeral manual research brief")).toBeTruthy();
    expect(screen.getByText(/Verify the controlling issuer documents/)).toBeTruthy();
    expect(
      screen.getByText(
        /does not fetch sources automatically, save data or trigger a scheduled job/,
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close manual research brief" }));
    expect(screen.queryByLabelText("Ephemeral manual research brief")).toBeNull();
  });

  it("starts blank, rejects invalid entries and calculates a local illustrative price", () => {
    render(<BudgetIntelligencePanel opportunityId="RFP-ALPHARETTA-27-104" />);
    expect(screen.getByText("Not calculated")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Labor role 1"), { target: { value: "Advisor" } });
    fireEvent.change(screen.getByLabelText("Labor hours 1"), { target: { value: "-1" } });
    fireEvent.change(screen.getByLabelText("Labor rate 1"), { target: { value: "200" } });
    expect(screen.getByRole("alert").textContent).toMatch(/nonnegative, finite hours/);
    fireEvent.change(screen.getByLabelText("Labor hours 1"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("Expense label 1"), { target: { value: "Travel" } });
    fireEvent.change(screen.getByLabelText("Expense amount 1"), { target: { value: "1000" } });
    fireEvent.change(screen.getByLabelText("Overhead percentage"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Reserve percentage"), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Margin percentage"), { target: { value: "20" } });
    expect(screen.getByText("$30,187.50")).toBeTruthy();
    expect(
      within(screen.getByLabelText("Illustrative labor pricing calculator")).getByText(
        "Illustrative only",
      ),
    ).toBeTruthy();
  });
});
