import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RfpWorkspace } from "@/components/rfp-workspace";
import { commercialMetrics, lifecycle, metrics, parseRegistry } from "@/lib/registry-model";
import { deadlineDiagnostics, profileLabel, v03WebsiteLedExclusions } from "@/lib/profile-view";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const h = ["ID", "Issuer", "Scope", "Type", "Deadline raw", "Published USD", "Budget basis", "Review state", "Next action / notes", "Official URL", "Version"];
const row = (id: string, state: string, deadline = "2099-01-08 18:00 ET", budget: number | string = "", basis = "unknown", type = "RFP") => [id, "Issuer " + id, "Scope", type, deadline, budget, basis, state, "", "", 1];
const excludedRows = v03WebsiteLedExclusions.map((id) => row(id, "Research", "2099-01-02", 10000, "ceiling 10000"));
const kept = Array.from({ length: 10 }, (_, i) => row("RFP-KEEP-R" + i, "Research"));
const rolling = row("RFP-KEEP-ROLLING", "Verifying", "Rolling until selected");
const verification = Array.from({ length: 4 }, (_, i) => row("RFP-VERIFY-" + i, "Verifying", "Unknown"));
const market = [row("RFP-MARKET-0", "Research", "2099-01-09", "", "unknown", "RFI"), row("RFP-MARKET-1", "Research", "2099-01-10", "", "unknown", "RFI")];
const archived = [row("RFP-OLD", "Past deadline", "2020-01-01"), row("RFP-ARCHIVED", "Archived"), row("RFP-CLOSED", "Closed"), row("RFP-NOBID", "No-bid")];
const fixture = {
  retrievedAt: "2026-12-09T12:00:00Z",
  writerMode: "paused",
  writable: false,
  integrityIssues: [],
  opportunities: [h, ...excludedRows, ...kept, rolling, ...verification, ...market, ...archived],
  qualification: [["ID", "Profile", "Gate status", "Lower", "Upper", "Coverage %", "Tier", "Notes"], [v03WebsiteLedExclusions[0], "LAB-US-01 v0.2", "UNKNOWN", 10, 100, 10, "RESEARCH", "Partial"]],
  evidence: [["ID", "URL", "Evidence origin", "Verification status"], ["RFP-KEEP-R0", "https://example.com/a", "RUN-1", "Verified"], ["RFP-KEEP-R1", "https://example.com/b", "RUN-1", "Original only"]],
  activity: [["ID", "Version", "Event", "Run"], [v03WebsiteLedExclusions[0], 1, "APP:Shortlist", "APP-1"]],
  runs: [["Run ID", "Date", "Profile", "Count", "Notes"]],
  sources: [],
};
const now = new Date(fixture.retrievedAt);
const nav = (name: string) => {
  if (["Deadlines","Qualification","Verification","Market intelligence","Evidence","Activity","Sources"].includes(name)) fireEvent.click(within(screen.getByRole("navigation", { name: "Workspace" })).getByRole("button", { name: "More" }));
  fireEvent.click(within(screen.getByRole("navigation", { name: "Workspace" })).getByRole("button", { name }));
  const advanced=screen.queryByRole("button",{name:"Show all opportunities and advanced fields"});
  if(name==="Opportunities"&&advanced) fireEvent.click(advanced);
};
const load = async (data: unknown = fixture) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(data)));
  render(<RfpWorkspace />);
  await screen.findByText("Connected");
};

describe("Combined canonical registry read model", () => {
  it("uses all 30 canonical records for totals and diagnostics without changing source records", () => {
    const d = parseRegistry(fixture);
    const before = JSON.stringify(d);
    expect(d.opportunities).toHaveLength(30);
    expect(metrics(d, now)).toEqual({ total: 30, research: 19, ceiling: 90000, due: 0 });
    expect(commercialMetrics(d, now)).toEqual({ rangeMin: 0, rangeMax: 0, rangeCount: 0, qualifiedCeilings: 0, rolling: 1, unknown: 4 });
    const review = d.opportunities.filter((o) => ["Active", "Verification"].includes(lifecycle(o, now)));
    expect(deadlineDiagnostics(d, review)).toEqual({ rolling: 1, unknown: 4, withoutEvidence: 22, unverifiedEvidenceRows: 1 });
    expect(JSON.stringify(d)).toBe(before);
  });

  it("labels only the static website-led exclusions as excluded", () => {
    for (const id of v03WebsiteLedExclusions) expect(profileLabel(id)).toBe("Excluded · website-led project");
    expect(profileLabel("RFP-KEEP-R0")).toBe("Needs relevance review");
  });

  it("keeps all three INT-INGEST-02 records in relevance review", () => {
    for (const id of ["INT-INGEST-02-A", "INT-INGEST-02-B", "INT-INGEST-02-C"]) expect(profileLabel(id)).toBe("Needs relevance review");
  });
});

describe("Combined opportunity workflow UI", () => {
  it("removes profile modes and keeps overview counts on the full registry", async () => {
    await load();
    expect(screen.queryByRole("combobox", { name: "Profile view" })).toBeNull();
    expect(screen.queryByText("All canonical records")).toBeNull();
    expect(screen.queryByText("LAB-US-01 v0.3 candidate view")).toBeNull();
    expect(screen.queryByText("v0.3 website-led exclusions")).toBeNull();
    expect(screen.getByTestId("view-state-counts").textContent).toBe("All-registry states: Research 21 · Verifying 5 · Canonical records 30");
    expect(screen.getByTestId("registry-counts").textContent).toContain("Records (all registry): 30 canonical · Qualification rows (all registry): 1 · Evidence rows (all registry): 2 · Activity rows (all registry): 1 · Search runs (all registry): 0");
    expect(screen.getByText(/Published ranges across active and verification records \(0\): \$0–\$0 · Qualified ceilings excluded: 0 · Rolling submissions: 1 · Unknown deadlines: 4/)).toBeTruthy();
  });

  it("shows all 26 non-archived lifecycle records with row-level relevance and disabled actions", async () => {
    await load();
    nav("Opportunities");
    expect(screen.getByText("26 matching records")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Profile relevance" })).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Profile view" })).toBeNull();
    expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(27);

    const excludedRow = screen.getByText("Issuer " + v03WebsiteLedExclusions[0]).closest("tr")!;
    expect(within(excludedRow).getByTestId("profile-cell").textContent).toBe("Excluded · website-led project");
    expect(within(excludedRow).getByTestId("lifecycle-cell").textContent).toContain("Active");
    expect(within(excludedRow).getByTestId("decision-cell").textContent).toBe("Shortlist");
    expect(within(excludedRow).getByText(/10–100 · 10% evidence/)).toBeTruthy();

    const reviewRow = screen.getByText("Issuer RFP-KEEP-R0").closest("tr")!;
    expect(within(reviewRow).getByTestId("profile-cell").textContent).toBe("Needs relevance review");
    expect(within(screen.getByText("Issuer RFP-VERIFY-0").closest("tr")!).getByTestId("lifecycle-cell").textContent).toContain("Verification");
    expect(within(screen.getByText("Issuer RFP-MARKET-0").closest("tr")!).getByTestId("lifecycle-cell").textContent).toContain("Market intelligence");
    for (const id of ["RFP-OLD", "RFP-ARCHIVED", "RFP-CLOSED", "RFP-NOBID"]) expect(screen.queryByText("Issuer " + id)).toBeNull();
    const decisionButtons = within(screen.getByRole("table")).getAllByRole("button").filter((button) => ["Archive", "Restore", "Shortlist", "Pursue", "Decline"].includes(button.textContent ?? ""));
    expect(decisionButtons.length).toBeGreaterThan(0);
    for (const button of decisionButtons) expect(button).toHaveProperty("disabled", true);
  });

  it("excludes archived records from Opportunities search, filter and counts", async () => {
    await load();
    nav("Opportunities");
    const statuses = Array.from((screen.getByRole("combobox", { name: "Filter status" }) as HTMLSelectElement).options).map((o) => o.value);
    expect(statuses).not.toContain("Past deadline");
    fireEvent.change(screen.getByRole("textbox", { name: "Search opportunities" }), { target: { value: "RFP-OLD" } });
    expect(screen.getByText("0 matching records")).toBeTruthy();
    expect(screen.queryByText("Issuer RFP-OLD")).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Search opportunities" }), { target: { value: "RFP-MARKET-1" } });
    expect(screen.getByText("1 matching records")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Search opportunities" }), { target: { value: "" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Filter status" }), { target: { value: "Verifying" } });
    expect(screen.getByText("5 matching records")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Filter status" }), { target: { value: "All" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Sort opportunities" }), { target: { value: "Issuer" } });
    const firstRow = within(screen.getByRole("table")).getAllByRole("row")[1]!;
    expect(within(firstRow).getByTestId("lifecycle-cell").textContent).not.toContain("Archive");
    nav("Archive");
    expect(screen.getByText("4 matching records")).toBeTruthy();
    for (const id of ["RFP-OLD", "RFP-ARCHIVED", "RFP-CLOSED", "RFP-NOBID"]) expect(screen.getByText("Issuer " + id)).toBeTruthy();
    expect(parseRegistry(fixture).opportunities).toHaveLength(30);
  });

  it("retains specialist pages and all record-level rows without a profile selector", async () => {
    const data = structuredClone(fixture);
    const ex = v03WebsiteLedExclusions[0]!;
    data.evidence.push([ex, "https://example.com/ex", "RUN-1", "Original only"]);
    const snapshot = JSON.stringify(data);
    await load(data);
    nav("Qualification");
    expect(screen.getByText(ex)).toBeTruthy();
    nav("Evidence");
    expect(screen.getByText("Issuer " + ex + " · 1 evidence records")).toBeTruthy();
    nav("Activity");
    expect(screen.getByText("APP:Shortlist")).toBeTruthy();
    nav("Archive");
    expect(screen.getByText("Issuer RFP-OLD")).toBeTruthy();
    nav("Opportunities");
    const tr = screen.getByText("Issuer " + ex).closest("tr")!;
    expect(within(tr).getByTestId("decision-cell").textContent).toBe("Shortlist");
    expect(JSON.stringify(data)).toBe(snapshot);
  });

  it("shows deadline diagnostics limits and run-type caveat", async () => {
    await load();
    nav("Deadlines");
    expect(screen.getByText(/does not provide a complete set of mandatory intermediate deadlines/)).toBeTruthy();
    nav("Sources");
    expect(screen.getByText("Search run history")).toBeTruthy();
    expect(screen.getByText(/do not include an explicit run type/)).toBeTruthy();
  });
});

describe("Canonical commercial metrics", () => {
  const ex = v03WebsiteLedExclusions;
  const data = { ...fixture, opportunities: [h, row(ex[0]!, "Research", "2099-01-02", 50000, "range 20000-50000"), row(ex[1]!, "Verifying", "Rolling until filled"), row(ex[2]!, "Verifying", "Not stated"), row("RFP-KEEP-A", "Research", "2099-01-03", 9000, "range 1000-9000"), row("RFP-KEEP-B", "Verifying", "Rolling until selected")] };

  it("uses the full registry for published ranges, rolling and unknown counts", () => {
    expect(commercialMetrics(parseRegistry(data), now)).toEqual({ rangeMin: 21000, rangeMax: 59000, rangeCount: 2, qualifiedCeilings: 0, rolling: 2, unknown: 1 });
  });

  it("keeps the commercial line and counts all-registry", async () => {
    await load({ ...data, runs: [["Run ID", "Date", "Profile", "Count", "Notes"], ["RUN-1", "2026-12-09", "LAB-US-01 v0.2", 1, "x"]] });
    expect(screen.getByText(/Published ranges/).textContent).toContain("Published ranges across active and verification records (2): $21,000–$59,000 · Qualified ceilings excluded: 0 · Rolling submissions: 2 · Unknown deadlines: 1");
    expect(screen.getByTestId("registry-counts").textContent).toContain("Records (all registry): 5 canonical");
    expect(screen.getByTestId("registry-counts").textContent).toContain("Search runs (all registry): 1");
  });
});

describe("Registry failure handling", () => {
  const check = async (second: () => Promise<Response>, status: string) => {
    const f = vi.fn().mockResolvedValueOnce(Response.json(fixture)).mockImplementationOnce(second);
    vi.stubGlobal("fetch", f);
    render(<RfpWorkspace />);
    await screen.findByText("Connected");
    expect(screen.queryByRole("combobox", { name: "Profile view" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByText(status);
    expect(screen.getByRole("alert").textContent).toBe("Refresh failed; registry data cleared.");
    expect(screen.getByText("Registry not connected")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Profile view" })).toBeNull();
    expect(screen.queryByTestId("registry-counts")).toBeNull();
    nav("Opportunities");
    expect(screen.queryByText(/Issuer RFP-/)).toBeNull();
    for (const name of ["Shortlist", "Pursue", "Decline", "Restore"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  };

  it("clears data after a failed /api/registry response", () => check(async () => new Response(null, { status: 503 }), "Registry configuration incomplete"));
  it("clears data after a network rejection", () => check(() => Promise.reject(new TypeError("network")), "Registry unavailable"));
});
