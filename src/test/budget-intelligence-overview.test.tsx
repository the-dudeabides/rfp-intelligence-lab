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
  it("removes the aggregate budget intelligence and pipeline panels while retaining the ceiling metric", async () => {
    await load(true);
    expect(screen.queryByLabelText("Budget Intelligence overview")).toBeNull();
    expect(screen.queryByRole("heading",{name:"Pipeline composition"})).toBeNull();
    expect(screen.queryByRole("heading",{name:"Published ceilings"})).toBeNull();
    expect(screen.getByRole("button",{name:"Published ceilings $225K"})).toBeTruthy();
  });

  it("keeps every dashboard KPI tied to canonical records when no pilot IDs are present", async () => {
    const { fixture } = await load(false);
    const snapshot = JSON.stringify(fixture);
    const kpi = (label: string) => screen.getByRole("button",{name:new RegExp("^"+label+" ")}).textContent;

    expect(kpi("Total opportunities")).toBe("Total opportunities2");
    expect(kpi("In pursuit")).toBe("In pursuit0");
    expect(kpi("Archived / expired")).toBe("Archived / expired0");
    expect(kpi("Awaiting your decision")).toBe("Awaiting your decision2");
    expect(kpi("Published ceilings")).toBe("Published ceilings$225K");
    expect(kpi("Due within 7 days")).toBe("Due within 7 days0");
    expect(kpi("Published ceilings")).not.toContain("425,000");
    expect(screen.queryByLabelText("5 exact-ID opportunities")).toBeNull();
    expect(JSON.stringify(fixture)).toBe(snapshot);
  });

  it("opens the exact expanded detail with a temporary issuer search and no writes", async () => {
    const { fetchMock } = await load(true);
    fireEvent.click(screen.getByRole("button",{name:"Published ceilings $225K"}));
    expect(screen.getByRole("heading",{name:"Published ceilings",level:1})).toBeTruthy();
    expect(screen.getByText("5 matching records")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox",{name:"Search opportunities"}),{target:{value:"The Pew Charitable Trusts"}});
    expect(screen.getByText("1 matching records")).toBeTruthy();
    const details=document.querySelector<HTMLDetailsElement>('[data-opportunity-details="RFP-PEW-2026-PHDI-02"]');
    fireEvent.click(within(details!).getByText("The Pew Charitable Trusts"));
    await waitFor(()=>expect(details?.open).toBe(true));
    expect(screen.queryByLabelText("Budget intelligence for RFP-PEW-2026-PHDI-02")).toBeNull();
    expect(screen.queryByText("Illustrative labor pricing calculator")).toBeNull();
    expect(screen.queryByText("Open manual research brief")).toBeNull();
    expect(within(screen.getByRole("table")).getByText("$75K (published)")).toBeTruthy();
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

