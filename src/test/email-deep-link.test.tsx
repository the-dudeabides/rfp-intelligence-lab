import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RfpWorkspace } from "@/components/rfp-workspace";
import { emailLinkError, emailLinkSearchSchema } from "@/lib/email-deep-link";

const id = "RFP-DIGEST-01";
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
const fixture = {
  retrievedAt: "2026-12-10T18:00:00Z",
  writable: true,
  writerMode: "manual",
  integrityIssues: [] as string[],
  opportunities: [
    header,
    [
      id,
      "Digest issuer",
      "AI services",
      "RFP",
      "2099-01-01",
      1000,
      "ceiling 1000",
      "Research",
      "",
      "https://example.com",
      7,
    ],
    [
      id + "-OTHER",
      "Digest issuer",
      "Different scope",
      "RFP",
      "2099-01-01",
      "",
      "",
      "Research",
      "",
      "",
      2,
    ],
  ],
  qualification: [],
  evidence: [],
  activity: [["ID", "Version", "Event", "Run"]],
  runs: [],
  sources: [],
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const setup = async (emailAction: string, opportunityId = id, data = fixture) => {
  const snapshot=structuredClone(data);
  const fetchMock = vi.fn().mockImplementation((_url: string, options?: RequestInit)=>{
    if(options?.method==="POST"){
      const body=JSON.parse(String(options.body));
      snapshot.activity.push([body.id,String(body.expectedVersion),"APP:"+body.action,"APP-fixture"]);
      return Promise.resolve(Response.json({ok:true,run:"APP-fixture"}));
    }
    return Promise.resolve(Response.json(snapshot));
  });
  vi.stubGlobal("fetch", fetchMock);
  const view = render(<RfpWorkspace emailLink={{ opportunityId, emailAction }} />);
  await screen.findByText("Connected");
  await waitFor(() =>
    expect(
      screen.getByRole("region", { name: "Email opportunity action" }).textContent,
    ).not.toContain("Sign in and load"),
  );
  return { fetchMock, ...view };
};
const writes = (mock: ReturnType<typeof vi.fn>) =>
  mock.mock.calls.filter((call) => (call[1] as RequestInit | undefined)?.method === "POST");

describe("Reversible opportunity decisions",()=>{
  it.each([["Restore","Awaiting your decision","returned to Open Opportunities"],["Decline","Archive","moved to Archive"],["Archive","Archive","moved to Archive"]])("moves a pursued record using %s without another confirmation",async(action,destination,message)=>{
    const data=structuredClone(fixture);
    data.activity.push([id,"7","APP:Pursue","APP-existing"]);
    const {fetchMock}=await setup("recorded-pursue",id,data);
    await screen.findByText("Pursue is recorded in the registry. Opened Pursuit.");
    const menu=screen.getByRole("combobox",{name:"Move to Digest issuer"}) as HTMLSelectElement;
    await waitFor(()=>expect(menu.disabled).toBe(false));
    expect(Array.from(menu.options).map(o=>o.text)).toEqual(["Move to","Return to Open Opportunities","Decline","Archive"]);
    expect(screen.queryByRole("columnheader",{name:"Actions"})).toBeNull();
    fireEvent.change(menu,{target:{value:action}});
    await screen.findByText("Digest issuer "+message+". Prior decisions retained in history.");
    expect(screen.getByRole("heading",{level:1}).textContent).toBe(destination);
    await waitFor(()=>expect(document.querySelector(`details[data-opportunity-details="${id}"]`)).toHaveProperty("open",true));
    expect(screen.getByText(action==="Restore"?"2 matching records":"1 matching records")).toBeTruthy();
    expect(screen.queryByRole("button",{name:/Confirm/})).toBeNull();
    expect(writes(fetchMock)).toHaveLength(1);
    expect(JSON.parse(String((writes(fetchMock)[0]?.[1] as RequestInit).body))).toMatchObject({id,action,expectedVersion:7,expectedDecisionRun:"APP-existing"});
    fireEvent.click(screen.getByRole("button",{name:"Pursuit"}));
    expect(screen.getByText("0 matching records")).toBeTruthy();
  });
  it("keeps the record in Pursuit when the guarded write fails",async()=>{
    const data=structuredClone(fixture);
    data.activity.push([id,"7","APP:Pursue","APP-existing"]);
    const {fetchMock}=await setup("recorded-pursue",id,data);
    await screen.findByText("Pursue is recorded in the registry. Opened Pursuit.");
    const menu=screen.getByRole("combobox",{name:"Move to Digest issuer"}) as HTMLSelectElement;
    await waitFor(()=>expect(menu.disabled).toBe(false));
    fetchMock.mockResolvedValueOnce(Response.json({error:"Decision changed"},{status:409}));
    fireEvent.change(menu,{target:{value:"Restore"}});
    await screen.findByText("Decision changed. Refresh before retrying.");
    expect(screen.getByRole("heading",{level:1}).textContent).toBe("Pursuit");
    expect(screen.getByTestId("decision-cell").textContent).toBe("Pursue");
    expect(writes(fetchMock)).toHaveLength(1);
  });
  it("restores an eligible manually archived opportunity to the full awaiting-decision list",async()=>{
    const data=structuredClone(fixture);
    data.activity.push([id,"7","APP:Archive","APP-existing"]);
    const {fetchMock}=await setup("explore",id,data);
    const restore=screen.getByRole("button",{name:"Restore"}) as HTMLButtonElement;
    await waitFor(()=>expect(restore.disabled).toBe(false));
    fireEvent.click(restore);
    await screen.findByText("Digest issuer returned to Open Opportunities. Prior decisions retained in history.");
    expect(screen.getByRole("heading",{level:1}).textContent).toBe("Awaiting your decision");
    expect(screen.getByText("2 matching records")).toBeTruthy();
    expect(writes(fetchMock)).toHaveLength(1);
  });
  it("does not offer Restore for an expired manually archived record",async()=>{
    const data=structuredClone(fixture);
    data.opportunities[1]![4]="2000-01-01";
    data.activity.push([id,"7","APP:Archive","APP-existing"]);
    const {fetchMock}=await setup("explore",id,data);
    expect(screen.getByRole("heading",{level:1}).textContent).toBe("Archive");
    expect(screen.queryByRole("button",{name:"Restore"})).toBeNull();
    expect(writes(fetchMock)).toHaveLength(0);
  });
});

describe("Email opportunity deep links", () => {
  it("invalidates the action if the current record becomes archived after refresh", async () => {
    const { fetchMock } = await setup("shortlist");
    const refreshed = structuredClone(fixture);
    refreshed.activity.push([id, "7", "APP:Archive", "APP-other-session"]);
    fetchMock.mockResolvedValueOnce(Response.json(refreshed));
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByText("This opportunity is now archived. No email decision submitted.");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Archive");
    expect(screen.queryByRole("button", { name: "Shortlist opportunity" })).toBeNull();
    expect(writes(fetchMock)).toHaveLength(0);
  });
  it.each(["shortlist", "pursue", "decline", "archive", "explore"])(
    "opens exactly the canonical record for %s without writing",
    async (intent) => {
      const { fetchMock } = await setup(intent);
      await waitFor(() =>
        expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Opportunities"),
      );
      expect(screen.getByText("1 matching records")).toBeTruthy();
      await waitFor(() =>
        expect(document.querySelector(`details[data-opportunity-details="${id}"]`)).toHaveProperty(
          "open",
          true,
        ),
      );
      expect(document.querySelector(`details[data-opportunity-details="${id}-OTHER"]`)).toBeNull();
      expect(writes(fetchMock)).toHaveLength(0);
      if (intent === "explore")
        expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull();
      else
        expect(
          screen.getByRole("button", {
            name: `${intent.charAt(0).toUpperCase()+intent.slice(1)} opportunity`,
          }),
        ).toBeTruthy();
    },
  );
  it.each([
    ["shortlist", "Shortlist"],
    ["decline", "Decline"],
    ["pursue", "Pursue"],
    ["archive", "Archive"],
  ])(
    "records the explicit in-Lab action for %s and uses the current version",
    async (intent, action) => {
      if (!intent || !action) throw Error("Missing test case");
      const { fetchMock } = await setup(intent);
      expect(writes(fetchMock)).toHaveLength(0);
      fireEvent.click(screen.getByRole("button", { name: `${action} opportunity` }));
      const destination=["Archive","Decline"].includes(action)?"Archive":"Pursuit";
      await screen.findByText(`${action} confirmed by the registry. Opened ${destination}.`);
      await waitFor(()=>expect(screen.getByRole("heading",{level:1}).textContent).toBe(destination));
      await waitFor(()=>expect(screen.getByTestId("decision-cell").textContent).toBe(action));
      await waitFor(()=>expect(document.querySelector(`details[data-opportunity-details="${id}"]`)).toHaveProperty("open",true));
      if(destination==="Pursuit")expect(screen.queryByRole("columnheader",{name:"Actions"})).toBeNull();
      expect(writes(fetchMock)).toHaveLength(1);
      const request = writes(fetchMock)[0];
      expect(request?.[0]).toBe("/api/registry/decision");
      const options = request?.[1] as RequestInit;
      expect(options.credentials).toBe("same-origin");
      expect(JSON.parse(String(options.body))).toMatchObject({ id, action, expectedVersion: 7 });
      expect(JSON.parse(String(options.body)).requestId).toMatch(/^[a-f0-9-]{36}$/i);
      expect(screen.queryByRole("button", { name: `${action} opportunity` })).toBeNull();
    },
  );
  it("opens the whole Pursuit section and expands the exact record after a confirmed email decision",async()=>{
    const data=structuredClone(fixture);
    data.activity.push([id+"-OTHER","2","APP:Pursue","APP-other"]);
    const {fetchMock}=await setup("pursue",id,data);
    expect(screen.queryByRole("button",{name:"Confirm Pursue"})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Pursue opportunity"}));
    await screen.findByText("Pursue confirmed by the registry. Opened Pursuit.");
    await screen.findByText("2 matching records");
    expect(screen.getByRole("heading",{level:1}).textContent).toBe("Pursuit");
    expect(document.querySelector(`details[data-opportunity-details="${id}"]`)).toHaveProperty("open",true);
    expect(document.querySelector(`details[data-opportunity-details="${id}-OTHER"]`)).not.toBeNull();
    expect(writes(fetchMock)).toHaveLength(1);
  });
  it("opens Pursuit without another mutation when the email action is already recorded",async()=>{
    const data=structuredClone(fixture);
    data.activity.push([id,"7","APP:Pursue","APP-existing"]);
    const {fetchMock}=await setup("pursue",id,data);
    await screen.findByText("Pursue was already recorded. Opened Pursuit. No new decision submitted.");
    expect(screen.getByRole("heading",{level:1}).textContent).toBe("Pursuit");
    expect(screen.queryByRole("button",{name:"Pursue opportunity"})).toBeNull();
    expect(writes(fetchMock)).toHaveLength(0);
  });
  it("cancels without a mutation", async () => {
    const { fetchMock } = await setup("decline");
    fireEvent.click(screen.getByRole("button", { name: "Show all records" }));
    expect(screen.getByText("Email action cancelled. No decision submitted.")).toBeTruthy();
    expect(writes(fetchMock)).toHaveLength(0);
  });
  it.each([401, 403, 503])(
    "does not offer an action when registry access fails with %s",
    async (status) => {
      const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status }));
      vi.stubGlobal("fetch", fetchMock);
      render(<RfpWorkspace emailLink={{ opportunityId: id, emailAction: "shortlist" }} />);
      await screen.findByText("Refresh failed; registry data cleared.");
      expect(screen.queryByRole("button", { name: "Shortlist opportunity" })).toBeNull();
      expect(writes(fetchMock)).toHaveLength(0);
    },
  );
  it("rejects unknown IDs", async () => {
    const { fetchMock } = await setup("shortlist", "RFP-UNKNOWN");
    await screen.findByText(
      "Opportunity not found in the canonical registry. No decision submitted.",
    );
    expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull();
    expect(writes(fetchMock)).toHaveLength(0);
  });
  it("rejects unsupported intent rather than defaulting to a decision", async () => {
    const { fetchMock } = await setup("auto-pursue");
    expect(screen.getByText("Unsupported email action. No decision submitted.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull();
    expect(writes(fetchMock)).toHaveLength(0);
  });
  it.each(["shortlist", "pursue", "decline", "archive", "explore"])(
    "reload and preview of %s are inert",
    async (intent) => {
      const { fetchMock, unmount } = await setup(intent);
      unmount();
      render(<RfpWorkspace emailLink={{ opportunityId: id, emailAction: intent }} />);
      await screen.findByText("Connected");
      expect(writes(fetchMock)).toHaveLength(0);
      expect(fetchMock.mock.calls.every((call) => call[0] === "/api/registry")).toBe(true);
    },
  );
  it.each([
    { writable: false, writerMode: "paused", integrityIssues: [] },
    { writable: true, writerMode: "manual", integrityIssues: ["Conflict"] },
  ])("keeps write/integrity safeguards", async (config) => {
    const { fetchMock } = await setup("shortlist", id, { ...fixture, ...config });
    expect(screen.getByRole("button", { name: "Shortlist opportunity" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(writes(fetchMock)).toHaveLength(0);
  });
  it("handles version conflicts without success, retry or replay", async () => {
    const { fetchMock } = await setup("shortlist");
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 409 }));
    fireEvent.click(screen.getByRole("button", { name: "Shortlist opportunity" }));
    await screen.findByText(
      "Decision not confirmed. Refresh and reopen the email link before retrying.",
    );
    expect(screen.getByRole("heading",{level:1}).textContent).toBe("Opportunities");
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByText("Connected");
    expect(writes(fetchMock)).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Shortlist opportunity" })).toBeNull();
  });
  it("retains archived records exclusively in Archive without a decision prompt", async () => {
    const data = structuredClone(fixture);
    const record = data.opportunities[1];
    if (!record) throw Error("Missing fixture record");
    record[7] = "Archived";
    const { fetchMock } = await setup("decline", id, data);
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Archive"),
    );
    expect(document.querySelector(`details[data-opportunity-details="${id}"]`)).toHaveProperty(
      "open",
      true,
    );
    expect(screen.queryByRole("button", { name: /Confirm/ })).toBeNull();
    expect(writes(fetchMock)).toHaveLength(0);
    expect(fixture.opportunities[1]?.[7]).toBe("Research");
  });
  it("fails closed on malformed or repeated query values", () => {
    for (const value of [123, ["shortlist", "decline"], null]) {
      const search = emailLinkSearchSchema.parse({ opportunityId: id, emailAction: value });
      expect(emailLinkError(search)).toBe("Unsupported email action. No decision submitted.");
    }
    expect(emailLinkError(emailLinkSearchSchema.parse({ emailAction: "shortlist" }))).toBe(
      "Invalid opportunity ID. No decision submitted.",
    );
  });
});

describe("read-only one-click email results",()=>{
 it.each([["pursue","Pursue","Pursuit"],["decline","Decline","Archive"],["archive","Archive","Archive"]])("opens the full %s destination without another confirmation or POST",async(intent,action,destination)=>{
  const data=structuredClone(fixture);
  data.activity.push([id,"7","APP:"+action,"APP-existing"],[id+"-OTHER","2","APP:"+action,"APP-other"]);
  const {fetchMock}=await setup("recorded-"+intent,id,data);
  await screen.findByText(action+" is recorded in the registry. Opened "+destination+".");
  expect(screen.getByRole("heading",{level:1}).textContent).toBe(destination);
  expect(screen.getByText("2 matching records")).toBeTruthy();
  expect(screen.queryByRole("button",{name:/Confirm/})).toBeNull();
  expect(writes(fetchMock)).toHaveLength(0);
 });
 it("does not claim a decision or offer another confirmation when a newer decision differs",async()=>{
  const data=structuredClone(fixture);
  data.activity.push([id,"7","APP:Decline","APP-newer"]);
  const {fetchMock}=await setup("recorded-pursue",id,data);
  await screen.findByText("The current registry decision differs from the email result. No new decision submitted.");
  expect(screen.queryByRole("button",{name:/Confirm/})).toBeNull();
  expect(writes(fetchMock)).toHaveLength(0);
 });
});
