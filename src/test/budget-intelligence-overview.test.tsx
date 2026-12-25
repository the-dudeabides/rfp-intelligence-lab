import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RfpWorkspace } from "@/components/rfp-workspace";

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

const pilotRows = [
  ["RFP-PEW-2026-PHDI-02", "The Pew Charitable Trusts", "Public health data advisory", 75000],
  ["RFP-ALPHARETTA-27-104", "City of Alpharetta", "Citywide AI assessment and roadmap", 50000],
  ["RFP-CHARLOTTEWORKS-202611-AINAV", "Charlotte Works", "AI-enabled workforce navigator", 50000],
  ["RFP-LIFEPATH-ADMIN-2027-002", "LifePath Systems", "Assigned grant project support", 25000],
  ["RFP-NEWPORTNEWS-27-2371-3608", "Newport News", "IT professional services", 25000],
] as const;

function registryFixture(includePilots: boolean) {
  const rows = includePilots
    ? pilotRows
    : ([
        ["RFP-OTHER-A", "Other issuer A", "Other scope A", 200000],
        ["RFP-OTHER-B", "Other issuer B", "Other scope B", 25000],
      ] as const);
  return {
    retrievedAt: "2026-12-09T12:00:00Z",
    writerMode: "paused",
    writable: false,
    integrityIssues: [],
    opportunities: [
      header,
      ...rows.map(([id, issuer, scope, budget]) => [
        id,
        issuer,
        scope,
        "RFP",
        "2099-01-08",
        budget,
        `ceiling ${budget}`,
        "Research",
        "",
        "",
        1,
      ]),
    ],
    qualification: [
      ["ID", "Profile", "Gate status", "Lower", "Upper", "Coverage %", "Tier", "Notes"],
    ],
    runs: [["Run ID", "Date", "Profile", "Count", "Notes"]],
    sources: [],
    evidence: [["ID", "URL", "Evidence origin", "Verification status"]],
    activity: [["ID", "Version", "Event", "Run"]],
  };
}

async function load(includePilots: boolean) {
  const fixture = registryFixture(includePilots);
  const fetchMock = vi.fn().mockResolvedValue(Response.json(fixture));
  vi.stubGlobal("fetch", fetchMock);
  render(<RfpWorkspace />);
  await screen.findByText("Connected");
  return { fixture, fetchMock };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Budget Intelligence Overview", () => {
  it("summarizes all five exact-ID pilots without presenting estimates as issuer budgets", async () => {
    await load(true);
    const overview = within(screen.getByLabelText("Budget Intelligence overview"));

    expect(overview.getByLabelText("5 exact-ID opportunities")).toBeTruthy();
    expect(overview.getByLabelText("3 with illustrative pricing")).toBeTruthy();
    expect(overview.getByLabelText("5 issuer budgets not disclosed / not verified")).toBeTruthy();
    expect(
      overview.getByText(
        "Modeled values are low-confidence supplier estimates and are excluded from the $225,000 published-ceilings metric and confirmed totals.",
      ),
    ).toBeTruthy();
    expect(overview.getByText("Scenario range")).toBeTruthy();
    expect(overview.getByText("No full-scope model")).toBeTruthy();
    expect(overview.getByText("Phase 1 + assumed 12-month support scenarios")).toBeTruthy();
    expect(overview.getByText("Per assigned project only")).toBeTruthy();
    expect(overview.getByText("No model", { exact: true })).toBeTruthy();
    expect(overview.getByText(/Illustrative scenario range: \$175,000–\$425,000 USD/)).toBeTruthy();
    expect(overview.getAllByRole("button", { name: "Open opportunity details" })).toHaveLength(5);

    const pipeline = screen.getByRole("heading", { name: "Pipeline composition" });
    expect(
      screen.getByLabelText("Budget Intelligence overview").compareDocumentPosition(pipeline) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("keeps every dashboard KPI tied to canonical records when no pilot IDs are present", async () => {
    const { fixture } = await load(false);
    const snapshot = JSON.stringify(fixture);
    const kpi = (label: string) => screen.getByRole("button",{name:new RegExp("^"+label)}).textContent;

    expect(kpi("Total opportunities")).toBe("Total opportunities2");
    expect(kpi("In pursuit")).toBe("In pursuit0");
    expect(kpi("Archived / expired")).toBe("Archived / expired0");
    expect(kpi("Awaiting your decision")).toBe("Awaiting your decision2");
    expect(kpi("Published ceilings")).toBe("Published ceilings$225K");
    expect(kpi("Due within 7 days")).toBe("Due within 7 days0");
    expect(kpi("Published ceilings")).not.toContain("425,000");
    expect(screen.getByLabelText("5 exact-ID opportunities")).toBeTruthy();
    expect(JSON.stringify(fixture)).toBe(snapshot);
  });

  it("opens the exact expanded detail with a temporary issuer search and no writes", async () => {
    const { fetchMock } = await load(true);
    const pewRow = within(screen.getByLabelText("Pilot summary RFP-PEW-2026-PHDI-02"));
    fireEvent.click(pewRow.getByRole("button", { name: "Open opportunity details" }));

    expect(screen.getByRole("heading", { name: "Opportunities", level: 1 })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Search opportunities" })).toHaveProperty(
      "value",
      "The Pew Charitable Trusts",
    );
    expect(screen.getByText("1 matching records")).toBeTruthy();
    const details = document.querySelector<HTMLDetailsElement>(
      '[data-opportunity-details="RFP-PEW-2026-PHDI-02"]',
    );
    await waitFor(() => expect(details?.open).toBe(true));
    expect(screen.getByLabelText("Budget intelligence for RFP-PEW-2026-PHDI-02")).toBeTruthy();
    expect(
      screen.getByText("Preliminary scoped price scenarios exist; feasibility undetermined."),
    ).toBeTruthy();
    const decisionButtons = within(screen.getByRole("table"))
      .getAllByRole("button")
      .filter((button) =>
        ["Pursue", "Auto-Pursue", "Decline", "Archive"].includes(button.textContent ?? ""),
      );
    expect(decisionButtons.map(b=>b.textContent)).toEqual(["Pursue","Auto-Pursue","Decline","Archive"]);
    for (const button of decisionButtons) expect(button).toHaveProperty("disabled", true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

