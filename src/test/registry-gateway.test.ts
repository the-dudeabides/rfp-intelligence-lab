import { describe, expect, it, vi, afterEach } from "vitest";
import { registryGateway } from "@/lib/registry-gateway.server";
import { hostingTestEnv, TEST_APPLICATION_ORIGIN } from "./fixtures/hosting-env";
const origin=TEST_APPLICATION_ORIGIN;
// Writer authority is pinned to the isolated in-memory store for every request in this file,
// so no test falls back to process-level authority configuration or makes an authority fetch.
const env=hostingTestEnv({RFP_WRITER_AUTHORITY_MODE:"memory",RFP_WRITER_AUTHORITY_ALLOW_MEMORY:"true"});
describe("registry gateway",()=>{
 it("fails closed without allowlist",async()=>{const r=await registryGateway(new Request(origin+"/api/registry"),{...env,GOOGLE_ALLOWED_EMAILS:""});expect(r?.status).toBe(503);});
 it("denies unauthenticated reads",async()=>{const r=await registryGateway(new Request(origin+"/api/registry"),env);expect(r?.status).toBe(401);expect(r?.headers.get("cache-control")).toBe("no-store");});
 it("denies wrong origin",async()=>{expect((await registryGateway(new Request("https://example.com/api/registry"),env))?.status).toBe(403);});
 it("rejects invalid callback",async()=>{expect((await registryGateway(new Request(origin+"/api/auth/google/callback?code=x&state=y"),env))?.status).toBe(400);});
 it("rejects cross-origin logout",async()=>{expect((await registryGateway(new Request(origin+"/api/auth/logout",{method:"POST",headers:{origin:"https://example.com"}}),env))?.status).toBe(403);});
});

describe("decision endpoint guards",()=>{it("rejects unauthenticated writes",async()=>{const r=await registryGateway(new Request(origin+"/api/registry/decision",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({id:"RFP-X",action:"Archive"})}),{...env,RFP_ENABLE_WRITEBACK:"true"});expect(r?.status).toBe(401);});it("rejects cross-origin decisions",async()=>{const r=await registryGateway(new Request(origin+"/api/registry/decision",{method:"POST",headers:{origin:"https://example.com","content-type":"application/json"},body:"{}"}),env);expect(r?.status).toBe(403);});it("rejects GET decisions",async()=>{expect((await registryGateway(new Request(origin+"/api/registry/decision"),env))?.status).toBe(405);});});

// Test-only session fixture; no production credentials or network requests.
async function sessionCookie(writable:boolean, email="test@example.com", exp=Date.now()+60000){
 const enc=new TextEncoder(),iv=crypto.getRandomValues(new Uint8Array(12));
 const k=await crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",enc.encode("rfp-session-v1:"+env["GOOGLE_CLIENT_SECRET"])),{name:"AES-GCM"},false,["encrypt"]);
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},k,enc.encode(JSON.stringify({token:"test-token",email,exp,writable})));
 const b=(v:Uint8Array)=>btoa(String.fromCharCode(...v)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
 return "__Host-rfp-session="+b(iv)+"."+b(new Uint8Array(cipher));
}
const writeEnv={...env,RFP_ENABLE_WRITEBACK:"true",RFP_WRITER_MODE:"manual",RFP_WRITER_AUTHORITY_MODE:"memory",RFP_WRITER_AUTHORITY_ALLOW_MEMORY:"true"};
const requestId="12345678-1234-1234-1234-123456789abc";
const opHeader=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
const opRow=["RFP-X","Example","AI","RFP",new Date(Date.now()+30*86400000).toISOString().slice(0,10),"","unknown","Research","","",1];
const activityHeader=["ID","Version","Event","Run"];
async function decision(writable:boolean, config:Record<string,string>=writeEnv, body:unknown={id:"RFP-X",action:"Archive",requestId,expectedVersion:1},email="test@example.com",exp=Date.now()+60000){
 return registryGateway(new Request(origin+"/api/registry/decision",{method:"POST",headers:{origin,"content-type":"application/json",cookie:await sessionCookie(writable,email,exp)},body:JSON.stringify(body&&typeof body==="object"?{expectedDecisionRun:null,...body}:body)}),config);
}
const baselineActivity=["RFP-X",1,"Imported","RUN-1"];
function batch(activity:unknown[][]=[baselineActivity],opportunities:unknown[][]=[opRow]){return Response.json({valueRanges:[{values:[opHeader,...opportunities]},{values:[["ID","Profile","Gate status","Lower","Upper","Coverage %","Tier","Notes"]]},{values:[["Run ID","Date","Profile","Count","Notes"],["RUN-1","2026-12-09","LAB-US-01 v0.2",1,""]]},{values:[["Source ID","Category","Coverage"]]},{values:[activityHeader,...activity]},{values:[["ID","URL","Evidence origin","Verification status"]]}]});}
function coordinationPaused(){return Response.json({values:[["Mode","Owner","Window ID","Fence","Expires at ms","Updated at","Notes"],["paused","", "",0,0,"2026-12-12T00:00:00Z",""]]});}
function registryFetch(...steps:Array<()=>Response>){return vi.fn().mockImplementation(async(url:string)=>{if(String(url).includes("Writer%20coordination"))return coordinationPaused();const step=steps.shift();if(!step)throw new Error("Unexpected fetch: "+url);return step();});}
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe("authenticated decision tests",()=>{
 it("records a reported budget as an audited activity without changing published budget",async()=>{
  const report={amount:80000,note:"Issuer conversation"};
  const f=registryFetch(()=>batch(),()=>Response.json({}),()=>{const call=f.mock.calls.find(c=>String(c[0]).includes("Activity!A%3AD:append"));if(!call)throw Error("Expected append");return Response.json({values:[activityHeader,baselineActivity,JSON.parse(call[1].body).values[0]]});});
  vi.stubGlobal("fetch",f);
  expect((await decision(true,writeEnv,{id:"RFP-X",action:"Budget",requestId,expectedVersion:1,expectedBudgetRun:null,budgetReport:report}))?.status).toBe(200);
  const call=f.mock.calls.find(c=>String(c[0]).includes("Activity!A%3AD:append"));
  expect(JSON.parse(call![1].body).values[0].slice(0,3)).toEqual(["RFP-X",1,'Budget report:{"amount":80000,"note":"Issuer conversation"}']);
 });
 it("persists a timeframe as exact-record activity and rejects invalid, stale and archived writes",async()=>{
  const report={status:"confirmed",period:"March–September 2027",evidence:"Issuer amendment",sourceUrl:"https://example.org/amendment"};
  const body={id:"RFP-X",action:"Timeframe",requestId,expectedVersion:1,expectedTimeframeRun:null,timeframeReport:report};
  const f=registryFetch(()=>batch(),()=>Response.json({}),()=>{const call=f.mock.calls.find(c=>String(c[0]).includes("Activity!A%3AD:append"));if(!call)throw Error("Expected append");return Response.json({values:[activityHeader,baselineActivity,JSON.parse(call[1].body).values[0]]});});
  vi.stubGlobal("fetch",f);
  expect((await decision(true,writeEnv,body))?.status).toBe(200);
  const row=JSON.parse(f.mock.calls.find(c=>String(c[0]).includes("Activity!A%3AD:append"))![1].body).values[0];
  expect(row.slice(0,3)).toEqual(["RFP-X",1,"TIMEFRAME:"+JSON.stringify(report)]);
  expect(row[3]).toMatch(/^TIMEFRAME-/);
  const stale=registryFetch(()=>batch([baselineActivity,["RFP-X",1,"TIMEFRAME:"+JSON.stringify(report),"TIMEFRAME-prior"]]));
  vi.stubGlobal("fetch",stale);
  expect((await decision(true,writeEnv,{...body,timeframeReport:{...report,sourceUrl:"javascript:alert(1)"}}))?.status).toBe(400);
  expect((await decision(true,writeEnv,body))?.status).toBe(409);
  expect(stale.mock.calls.some(c=>String(c[0]).includes(":append"))).toBe(false);
  const archived=registryFetch(()=>batch([baselineActivity,["RFP-X",1,"APP:Archive","APP-prior"]]));
  vi.stubGlobal("fetch",archived);
  expect((await decision(true,writeEnv,{...body,expectedDecisionRun:"APP-prior"}))?.status).toBe(409);
  expect(archived.mock.calls.some(c=>String(c[0]).includes(":append"))).toBe(false);
 });
 it("rejects invalid and stale budget reports without writing",async()=>{
  const f=registryFetch(()=>batch([baselineActivity,["RFP-X",1,'Budget report:{"amount":12,"note":"Prior"}',"BUDGET-previous"]]));
  vi.stubGlobal("fetch",f);
  const body={id:"RFP-X",action:"Budget",requestId,expectedVersion:1,expectedBudgetRun:null,budgetReport:{amount:15,note:"New"}};
  expect((await decision(true,writeEnv,{...body,budgetReport:{amount:-1,note:"Bad"}}))?.status).toBe(400);
  expect((await decision(true,writeEnv,body))?.status).toBe(409);
  expect(f.mock.calls.some(c=>String(c[0]).includes(":append"))).toBe(false);
 });
 it("denies read-only session",async()=>{expect((await decision(false))?.status).toBe(403);});
 it("denies disabled feature even with writable session",async()=>{expect((await decision(true,{...env,RFP_ENABLE_WRITEBACK:"false"}))?.status).toBe(403);});
 it("rejects expired session and unapproved account",async()=>{expect((await decision(true,writeEnv,undefined,"test@example.com",Date.now()-1000))?.status).toBe(401);expect((await decision(true,writeEnv,undefined,"other@example.com"))?.status).toBe(401);});
 it("rejects unknown action and missing request ID",async()=>{expect((await decision(true,writeEnv,{id:"RFP-X",action:"Delete",requestId}))?.status).toBe(400);expect((await decision(true,writeEnv,{id:"RFP-X",action:"Archive"}))?.status).toBe(400);});
 it("appends only to the designated Activity range and verifies readback",async()=>{const f=registryFetch(()=>batch(),()=>Response.json({updates:{updatedRows:1}}),()=>{const call=f.mock.calls.find(c=>String(c[0]).includes("Activity!A%3AD:append"));if(!call)throw new Error("Expected append call");const row=JSON.parse(call[1].body).values[0];return Response.json({values:[activityHeader,baselineActivity,row]});});vi.stubGlobal("fetch",f);expect((await decision(true))?.status).toBe(200);expect(f).toHaveBeenCalledTimes(4);const call=f.mock.calls.find(c=>String(c[0]).includes("Activity!A%3AD:append"));if(!call)throw new Error("Expected append call");const [url,options]=call;expect(String(url)).toContain("/fixture/values/Activity!A%3AD:append");expect(options.method).toBe("POST");expect(JSON.parse(options.body).values[0].slice(0,3)).toEqual(["RFP-X",1,"APP:Archive"]);});
 it("replays a sequential duplicate without appending",async()=>{const f=registryFetch(()=>batch([baselineActivity,["RFP-X",1,"APP:Archive","APP-2026-12-09T00:00:00Z-"+requestId]]));vi.stubGlobal("fetch",f);const r=await decision(true);expect(r?.status).toBe(200);if(!r)throw new Error("Expected replay response");expect((await r.json()).replayed).toBe(true);expect(f).toHaveBeenCalledTimes(2);});
 it("does not append an already selected Pursue with a different request ID",async()=>{const run="APP-previous-pursue";const openRow=opRow.map((v,i)=>i===4?"2099-01-01":v);const f=registryFetch(()=>batch([baselineActivity,["RFP-X",1,"APP:Pursue",run]],[openRow]));vi.stubGlobal("fetch",f);const r=await decision(true,writeEnv,{id:"RFP-X",action:"Pursue",requestId,expectedVersion:1,expectedDecisionRun:run});expect(r?.status).toBe(200);expect(await r?.json()).toEqual({ok:true,run,replayed:true});expect(f.mock.calls.some(c=>String(c[0]).includes(":append"))).toBe(false);});
 it("rejects ambiguous canonical IDs without writing",async()=>{const f=registryFetch(()=>batch([baselineActivity],[opRow,opRow]));vi.stubGlobal("fetch",f);expect((await decision(true))?.status).toBe(409);expect(f).toHaveBeenCalledTimes(2);});
 it("rejects stale version without writing",async()=>{const f=registryFetch(()=>batch());vi.stubGlobal("fetch",f);expect((await decision(true,writeEnv,{id:"RFP-X",action:"Archive",requestId,expectedVersion:2}))?.status).toBe(409);expect(f).toHaveBeenCalledTimes(2);});
 it("does not confirm an append without matching readback",async()=>{const f=registryFetch(()=>batch(),()=>Response.json({}),()=>Response.json({values:[activityHeader,baselineActivity]}));vi.stubGlobal("fetch",f);expect((await decision(true))?.status).toBe(502);});

});

it("pauses writes when writer mode is paused",async()=>{expect((await decision(true,{...writeEnv,RFP_WRITER_MODE:"paused"}))?.status).toBe(423);});

it.each([["Shortlist","intelligence"],["Decline","intelligence"],["Archive","manual"]])(
  "records a confirmed %s decision in %s mode",async(action,mode)=>{
    const f=registryFetch(()=>batch(),()=>Response.json({}),()=>{
      const call=f.mock.calls.find(c=>String(c[0]).includes("Activity!A%3AD:append"));
      if(!call)throw new Error("Expected append");
      return Response.json({values:[activityHeader,baselineActivity,JSON.parse(call[1].body).values[0]]});
    });
    vi.stubGlobal("fetch",f);
    const r=await decision(true,{...writeEnv,RFP_WRITER_MODE:mode},{id:"RFP-X",action,requestId,expectedVersion:1});
    expect(r?.status).toBe(200);
    expect(JSON.parse(f.mock.calls.find(c=>String(c[0]).includes("Activity!A%3AD:append"))![1].body).values[0][2]).toBe("APP:"+action);
  }
);
it("blocks manual decisions while the advisory coordination lease is active",async()=>{
  const f=vi.fn().mockResolvedValue(Response.json({values:[["Mode","Owner","Window ID","Fence","Expires at ms","Updated at","Notes"],["intelligence","coordinator","run",1,Date.now()+60000,"",""]]}));
  vi.stubGlobal("fetch",f);
  expect((await decision(true,{...writeEnv,RFP_WRITER_MODE:"intelligence"}))?.status).toBe(423);
  expect(f).toHaveBeenCalledTimes(1);
});
it("fails closed when coordination cannot be read",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(null,{status:503})));
  expect((await decision(true,{...writeEnv,RFP_WRITER_MODE:"intelligence"}))?.status).toBe(423);
});
it("reports decision availability in intelligence mode for authorized clean reads",async()=>{
  const f=registryFetch(()=>batch());
  vi.stubGlobal("fetch",f);
  const r=await registryGateway(new Request(origin+"/api/registry",{headers:{cookie:await sessionCookie(true)}}),{...writeEnv,RFP_WRITER_MODE:"intelligence"});
  expect(await r?.json()).toMatchObject({writerMode:"intelligence",writable:true,integrityIssues:[]});
});

describe("merged Google allowlists", () => {
  const mergedEnv = {
    ...env,
    GOOGLE_ALLOWED_EMAILS: " Test@Example.com , existing@example.com, ,",
    GOOGLE_ADDITIONAL_ALLOWED_EMAILS: " , Additional@Example.com , second@example.com, ",
  };

  async function callback(email: string, config = mergedEnv) {
    const start = await registryGateway(new Request(origin + "/api/auth/google"), config);
    const location = start?.headers.get("location");
    const flowCookie = start?.headers.get("set-cookie")?.match(/(?:^|,\s*)(__Host-rfp-flow=[^;,]+)/)?.[1];
    if (!location || !flowCookie) throw new Error("Expected OAuth flow");
    const state = new URL(location).searchParams.get("state");
    if (!state) throw new Error("Expected OAuth state");
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ access_token: "fixture-token", expires_in: 3600 }))
      .mockResolvedValueOnce(Response.json({ email, email_verified: true })));
    return registryGateway(new Request(origin + "/api/auth/google/callback?code=fixture&state=" + state, {
      headers: { cookie: flowCookie },
    }), config);
  }

  it.each(["test@example.com", "existing@example.com"])("preserves primary entry %s", async email => {
    expect((await callback(email))?.status).toBe(303);
  });
  it.each(["additional@example.com", "second@example.com"])("accepts additional entry %s", async email => {
    expect((await callback(email))?.status).toBe(303);
  });
  it("trims identity whitespace and compares without regard to case", async () => {
    expect((await callback(" ADDITIONAL@EXAMPLE.COM "))?.status).toBe(303);
  });
  it("ignores blank entries instead of authorizing an empty identity", async () => {
    expect((await callback("  "))?.status).toBe(403);
  });
  it("fails closed when both lists contain only blanks", async () => {
    const result = await registryGateway(new Request(origin + "/api/auth/google"), {
      ...env, GOOGLE_ALLOWED_EMAILS: " , ", GOOGLE_ADDITIONAL_ALLOWED_EMAILS: " ,, ",
    });
    expect(result?.status).toBe(503);
  });
  it("keeps the additional variable optional", async () => {
    vi.stubEnv("GOOGLE_ADDITIONAL_ALLOWED_EMAILS", "");
    const primaryOnly: Record<string, string> = { ...env };
    delete primaryOnly["GOOGLE_ADDITIONAL_ALLOWED_EMAILS"];
    const result = await registryGateway(new Request(origin + "/api/auth/google"), primaryOnly);
    expect(result?.status).toBe(303);
  });
  it("allows an additional-only list", async () => {
    expect((await callback("additional@example.com", { ...mergedEnv, GOOGLE_ALLOWED_EMAILS: "" }))?.status).toBe(303);
  });
  it("rejects accounts absent from both lists", async () => {
    expect((await callback("unlisted@example.com"))?.status).toBe(403);
  });
  it("uses the merged list for registry reads without enabling writes", async () => {
    const fetchMock = registryFetch(() => batch());
    vi.stubGlobal("fetch", fetchMock);
    const result = await registryGateway(new Request(origin + "/api/registry", {
      headers: { cookie: await sessionCookie(false, "additional@example.com") },
    }), { ...mergedEnv, RFP_ENABLE_WRITEBACK: "", RFP_WRITER_MODE: "" });
    expect(result?.status).toBe(200);
    expect(await result?.json()).toMatchObject({ writerMode: "paused", writable: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((await decision(true, { ...mergedEnv, RFP_ENABLE_WRITEBACK: "true", RFP_WRITER_MODE: "paused", RFP_WRITER_AUTHORITY_MODE: "memory", RFP_WRITER_AUTHORITY_ALLOW_MEMORY: "true" }, undefined, "additional@example.com"))?.status).toBe(423);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

it("rejects a stale manual decision even when the opportunity version is unchanged",async()=>{
  const f=registryFetch(()=>batch([baselineActivity,["RFP-X",1,"APP:Shortlist","APP-newer"]]));
  vi.stubGlobal("fetch",f);
  expect((await decision(true,{...writeEnv,RFP_WRITER_MODE:"intelligence"},{id:"RFP-X",action:"Decline",requestId,expectedVersion:1,expectedDecisionRun:null}))?.status).toBe(409);
  expect(f.mock.calls.some(c=>String(c[0]).includes(":append"))).toBe(false);
});

describe("server-side lifecycle and action compatibility", () => {
  const archiveRun = "APP-2026-12-10T00:00:00.000Z-archive";
  const declineRun = "APP-2026-12-10T00:00:00.000Z-decline";
  const shortlistRun = "APP-2026-12-10T00:00:00.000Z-shortlist";
  const appended = (f: ReturnType<typeof registryFetch>) => f.mock.calls.some(c => String(c[0]).includes(":append"));
  async function rejected(activity: unknown[][], action: string, expectedDecisionRun: string | null, opportunity: unknown[] = opRow) {
    const f = registryFetch(() => batch(activity, [opportunity]));
    vi.stubGlobal("fetch", f);
    const r = await decision(true, writeEnv, { id: "RFP-X", action, requestId, expectedVersion: 1, expectedDecisionRun });
    expect(r?.status).toBe(409);
    expect(((await r?.json()) as { error?: string } | undefined)?.error).toContain("current lifecycle");
    expect(f).toHaveBeenCalledTimes(2);
    expect(appended(f)).toBe(false);
  }

  it("rejects Restore for an active record with no manual decision", async () => {
    await rejected([baselineActivity], "Restore", null);
  });
  it.each(["Archive","Decline","Pursue","Shortlist"])("rejects Restore for an expired record with a manual %s decision", async action => {
    await rejected([baselineActivity, ["RFP-X", 1, "APP:"+action, shortlistRun]], "Restore", shortlistRun, opRow.map((v, i) => (i === 4 ? "2020-01-01" : v)));
  });
  it("rejects Restore for an issuer-closed record with a manual Archive decision", async () => {
    await rejected([baselineActivity, ["RFP-X", 1, "APP:Archive", archiveRun]], "Restore", archiveRun, opRow.map((v, i) => (i === 7 ? "Closed" : v)));
  });
  it.each(["Archive", "Shortlist", "Pursue", "Decline"])("rejects %s on a manually archived record", async action => {
    await rejected([baselineActivity, ["RFP-X", 1, "APP:Archive", archiveRun]], action, archiveRun);
  });
  it.each(["Archive", "Shortlist", "Pursue", "Decline"])("rejects %s on a manually declined record", async action => {
    await rejected([baselineActivity, ["RFP-X", 1, "APP:Decline", declineRun]], action, declineRun);
  });
  it.each(["Restore", "Archive", "Shortlist", "Pursue", "Decline"])("rejects %s on a record archived by its review state", async action => {
    await rejected([baselineActivity], action, null, opRow.map((v, i) => (i === 7 ? "Past deadline" : v)));
  });
  it.each(["Restore", "Shortlist"])("rejects %s on a record archived by a passed deadline", async action => {
    await rejected([baselineActivity, ["RFP-X", 1, "APP:Shortlist", shortlistRun]], action, shortlistRun, opRow.map((v, i) => (i === 4 ? "2020-01-01" : v)));
  });
  it("still checks the expected version before the lifecycle", async () => {
    const f = registryFetch(() => batch([baselineActivity, ["RFP-X", 1, "APP:Archive", archiveRun]]));
    vi.stubGlobal("fetch", f);
    const r = await decision(true, writeEnv, { id: "RFP-X", action: "Restore", requestId, expectedVersion: 2, expectedDecisionRun: archiveRun });
    expect(r?.status).toBe(409);
    expect(((await r?.json()) as { error?: string } | undefined)?.error).toBe("Opportunity changed; refresh before retrying");
    expect(appended(f)).toBe(false);
  });
  it("still checks the expected decision run before the lifecycle", async () => {
    const f = registryFetch(() => batch([baselineActivity, ["RFP-X", 1, "APP:Archive", archiveRun]]));
    vi.stubGlobal("fetch", f);
    const r = await decision(true, writeEnv, { id: "RFP-X", action: "Restore", requestId, expectedVersion: 1, expectedDecisionRun: null });
    expect(r?.status).toBe(409);
    expect(((await r?.json()) as { error?: string } | undefined)?.error).toBe("Decision changed; refresh before retrying");
    expect(appended(f)).toBe(false);
  });

  // In-memory registry double: every append is recorded and every read returns the full history.
  function ledger() {
    const activity: unknown[][] = [baselineActivity];
    const appends: unknown[][] = [];
    const f = vi.fn().mockImplementation(async (url: string | URL, options?: { method?: string; body?: string }) => {
      const target = String(url);
      if (target.includes("Writer%20coordination")) return coordinationPaused();
      if (target.includes("values:batchGet")) return batch(activity.map(row => [...row]));
      if (target.includes("Activity!A%3AD:append")) {
        if (options?.method !== "POST" || !options.body) throw new Error("Expected append POST");
        const row = (JSON.parse(options.body) as { values: unknown[][] }).values[0];
        if (!row) throw new Error("Expected one appended row");
        activity.push(row);
        appends.push(row);
        return Response.json({ updates: { updatedRows: 1 } });
      }
      if (target.includes("Activity!A%3AD?")) return Response.json({ values: [activityHeader, ...activity] });
      throw new Error("Unexpected fetch: " + target);
    });
    return { activity, appends, f };
  }
  const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  async function step(action: string, n: number, expectedDecisionRun: string | null) {
    const r = await decision(true, writeEnv, { id: "RFP-X", action, requestId: id(n), expectedVersion: 1, expectedDecisionRun });
    return { status: r?.status, body: (await r?.json()) as { ok?: boolean; run?: string; error?: string } };
  }

  it("restores a manually archived record and keeps the full append-only history", async () => {
    const { activity, appends, f } = ledger();
    vi.stubGlobal("fetch", f);

    const archived = await step("Archive", 101, null);
    expect(archived.status).toBe(200);
    const blocked = await step("Shortlist", 102, archived.body.run ?? null);
    expect(blocked.status).toBe(409);
    expect(appends).toHaveLength(1);

    const restored = await step("Restore", 103, archived.body.run ?? null);
    expect(restored.status).toBe(200);
    expect(restored.body.run).toMatch(/^APP-.*-00000000-0000-4000-8000-000000000103$/);
    const again = await step("Restore", 104, restored.body.run ?? null);
    expect(again.status).toBe(409);

    const shortlisted = await step("Shortlist", 105, restored.body.run ?? null);
    expect(shortlisted.status).toBe(200);

    expect(appends.map(row => row.slice(0, 3))).toEqual([
      ["RFP-X", 1, "APP:Archive"],
      ["RFP-X", 1, "APP:Restore"],
      ["RFP-X", 1, "APP:Shortlist"],
    ]);
    expect(activity[0]).toEqual(baselineActivity);
    expect(activity).toHaveLength(4);
    expect(activity.map(row => row[3])).toEqual(["RUN-1", archived.body.run, restored.body.run, shortlisted.body.run]);
    const writes = f.mock.calls.filter(c => (c[1] as { method?: string } | undefined)?.method === "POST");
    expect(writes).toHaveLength(3);
    expect(writes.every(c => String(c[0]).includes("/fixture/values/Activity!A%3AD:append"))).toBe(true);
  });

  it.each(["Pursue","Shortlist"])("returns a %s decision to pending review, re-pursues, archives and restores with the full history", async action => {
    const {activity,appends,f}=ledger();
    vi.stubGlobal("fetch",f);
    const first=await step(action,401,null);
    expect(first.status).toBe(200);
    const restore=await step("Restore",402,first.body.run??null);
    expect(restore.status).toBe(200);
    const pursue=await step("Pursue",403,restore.body.run??null);
    expect(pursue.status).toBe(200);
    const archive=await step("Archive",404,pursue.body.run??null);
    expect(archive.status).toBe(200);
    const again=await step("Restore",405,archive.body.run??null);
    expect(again.status).toBe(200);
    expect(appends.map(row=>row[2])).toEqual(["APP:"+action,"APP:Restore","APP:Pursue","APP:Archive","APP:Restore"]);
    expect(activity[0]).toEqual(baselineActivity);
    expect(activity).toHaveLength(6);
    expect(f.mock.calls.filter(c=>(c[1] as {method?:string}|undefined)?.method==="POST").every(c=>String(c[0]).includes("/fixture/values/Activity!A%3AD:append"))).toBe(true);
  });

  it("restores a manually declined record with exact readback", async () => {
    const { activity, appends, f } = ledger();
    vi.stubGlobal("fetch", f);
    const declined = await step("Decline", 201, null);
    expect(declined.status).toBe(200);
    const restored = await step("Restore", 202, declined.body.run ?? null);
    expect(restored.status).toBe(200);
    expect(appends.map(row => row[2])).toEqual(["APP:Decline", "APP:Restore"]);
    expect(activity.at(-1)).toEqual(["RFP-X", 1, "APP:Restore", restored.body.run]);
  });

  it("does not confirm a Restore whose readback is missing", async () => {
    const f = registryFetch(
      () => batch([baselineActivity, ["RFP-X", 1, "APP:Archive", archiveRun]]),
      () => Response.json({}),
      () => Response.json({ values: [activityHeader, baselineActivity, ["RFP-X", 1, "APP:Archive", archiveRun]] }),
    );
    vi.stubGlobal("fetch", f);
    const r = await decision(true, writeEnv, { id: "RFP-X", action: "Restore", requestId: id(301), expectedVersion: 1, expectedDecisionRun: archiveRun });
    expect(r?.status).toBe(502);
  });
});


it("persists a manual note to activity and rejects stale edits",async()=>{
 const f=registryFetch(()=>batch(),()=>Response.json({updates:{updatedRows:1}}),()=>{
  const call=f.mock.calls.find(c=>String(c[0]).includes("Activity!A%3AD:append"));
  if(!call)throw Error("Expected note append");
  return Response.json({values:[activityHeader,baselineActivity,JSON.parse(call[1].body).values[0]]});
 });
 vi.stubGlobal("fetch",f);
 const body={id:"RFP-X",action:"Note",requestId,expectedVersion:1,expectedNoteRun:null,manualNote:{text:"Review staffing"}};
 expect((await decision(true,writeEnv,body))?.status).toBe(200);
 const call=f.mock.calls.find(c=>String(c[0]).includes("Activity!A%3AD:append"));
 expect(JSON.parse(call![1].body).values[0][2]).toBe('NOTE:{"text":"Review staffing"}');
 const stale=registryFetch(()=>batch([baselineActivity,["RFP-X",1,'NOTE:{"text":"Existing"}',"NOTE-prior"]]));
 vi.stubGlobal("fetch",stale);
 expect((await decision(true,writeEnv,body))?.status).toBe(409);
 expect(stale.mock.calls.some(c=>String(c[0]).includes(":append"))).toBe(false);
});

describe("SHARE-07 authenticated one-click decisions",()=>{
 const path="/api/registry/email-decision";
 const nav={"sec-fetch-user":"?1","sec-fetch-mode":"navigate","sec-fetch-dest":"document","sec-fetch-site":"cross-site"};
 async function sealed(value:unknown){
  const enc=new TextEncoder(),iv=crypto.getRandomValues(new Uint8Array(12));
  const k=await crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",enc.encode("rfp-session-v1:"+env["GOOGLE_CLIENT_SECRET"])),{name:"AES-GCM"},false,["encrypt"]);
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},k,enc.encode(JSON.stringify(value)));
  const b=(v:Uint8Array)=>btoa(String.fromCharCode(...v)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  return b(iv)+"."+b(new Uint8Array(cipher));
 }
 async function token(action="Pursue",extra:Record<string,unknown>={}){
  return sealed({purpose:"rfp-email-decision-v1",id:"RFP-X",recipient:"test@example.com",action,expectedVersion:1,expectedDecisionRun:null,requestId:crypto.randomUUID(),exp:Date.now()+60000,...extra});
 }
 async function get(token:string,cookie:string,headers:Record<string,string>=nav,method="GET"){
  return registryGateway(new Request(origin+path+"?"+new URLSearchParams({token}),{method,headers:{cookie,...headers}}),writeEnv);
 }
 async function bridge(token:string,cookie:string){
  const resp=await get(token,cookie);expect(resp?.status).toBe(200);
  expect(resp?.headers.get("cache-control")).toContain("no-store");
  expect(resp?.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  const page=await resp!.text();
  expect(page).toContain("document.visibilityState");
  expect(page).toContain("location.replace");
  expect(page).not.toContain("Confirm Pursue");
  const grant=page.match(/grant:"([A-Za-z0-9_.-]+)"/)?.[1];expect(grant).toBeTruthy();
  return grant!;
 }
 async function post(grant:string,cookie:string,headers:Record<string,string>={}){
  return registryGateway(new Request(origin+path,{method:"POST",headers:{origin,"sec-fetch-site":"same-origin","content-type":"application/json",cookie,...headers},body:JSON.stringify({grant})}),writeEnv);
 }
 it.each(["Pursue","Decline","Archive"])("records %s only after the activated, session-bound POST and returns a read-only destination",async(action)=>{
  const cookie=await sessionCookie(true);
  const f=registryFetch(()=>batch(),()=>Response.json({}),()=>{const call=f.mock.calls.find(c=>String(c[0]).includes("Activity!A%3AD:append"));if(!call)throw Error("Expected append");return Response.json({values:[activityHeader,baselineActivity,JSON.parse(call[1].body).values[0]]});});
  vi.stubGlobal("fetch",f);
  const grant=await bridge(await token(action),cookie);
  expect(f).not.toHaveBeenCalled();
  const result=await post(grant,cookie);
  expect(result?.status).toBe(200);
  expect(await result?.json()).toEqual({ok:true,destination:"/?opportunityId=RFP-X&emailAction=recorded-"+action.toLowerCase()});
  const writes=f.mock.calls.filter(c=>String(c[0]).includes("Activity!A%3AD:append"));
  expect(writes).toHaveLength(1);expect(JSON.parse(writes[0]![1].body).values[0].slice(0,3)).toEqual(["RFP-X",1,"APP:"+action]);
 });
 it("denies scanners, prefetch, wrong recipient, expired or read-only session and unactivated GET without any registry calls",async()=>{
  const fetch=vi.fn();vi.stubGlobal("fetch",fetch);
  const cookie=await sessionCookie(true),t=await token();
  const requests=[
   await get(t,""),await get(t,cookie,{}),await get(t,cookie,{...nav,"sec-purpose":"prefetch"}),
   await get(t,cookie,{...nav,"sec-fetch-dest":"iframe"}),await get(t,cookie,{...nav,"sec-fetch-user":"?0"}),
   await get(t,await sessionCookie(false)),await get(t,await sessionCookie(true,"other@example.com")),
   await get(await token("Pursue",{recipient:"other@example.com"}),cookie),
   await get(await token("Pursue",{exp:Date.now()-1}),cookie),
   await get(await token("Auto-Pursue"),cookie),await get(t+"x",cookie),
   await get(t,cookie,nav,"HEAD"),
  ];
  for(const r of requests){expect(r?.ok).toBe(false);expect(await r?.text()).not.toContain("fetch(\"/api/registry/email-decision");}
  expect(fetch).not.toHaveBeenCalled();
 });
 it("denies tampered grant, cross-origin POST, another session and direct token POST without reading registry",async()=>{
  const f=vi.fn();vi.stubGlobal("fetch",f);
  const cookie=await sessionCookie(true),t=await token(),grant=await bridge(t,cookie);
  for(const r of [await post(grant+"x",cookie),await post(grant,cookie,{origin:"https://evil.example"}),await post(grant,await sessionCookie(true)),await post(t,cookie),await post(grant,cookie,{"sec-fetch-site":"cross-site"})])expect(r?.ok).toBe(false);
  expect(f).not.toHaveBeenCalled();
 });
 it("rejects stale decision and record versions before appending",async()=>{
  const cookie=await sessionCookie(true);
  const first=await bridge(await token("Pursue",{expectedVersion:2}),cookie);
  const second=await bridge(await token("Pursue"),cookie);
  const f=registryFetch(()=>batch(),()=>batch([baselineActivity,["RFP-X",1,"APP:Shortlist","APP-newer"]]));
  vi.stubGlobal("fetch",f);
  expect((await post(first,cookie))?.status).toBe(409);
  expect((await post(second,cookie))?.status).toBe(409);
  expect(f.mock.calls.some(c=>String(c[0]).includes(":append"))).toBe(false);
 });
 it("an existing decision opens its destination without another write",async()=>{
  const cookie=await sessionCookie(true),run="APP-already-pursued",grant=await bridge(await token("Pursue",{expectedDecisionRun:run}),cookie);
  const f=registryFetch(()=>batch([baselineActivity,["RFP-X",1,"APP:Pursue",run]]));vi.stubGlobal("fetch",f);
  const r=await post(grant,cookie);expect(r?.status).toBe(200);
  expect(await r?.json()).toEqual({ok:true,destination:"/?opportunityId=RFP-X&emailAction=recorded-pursue"});
  expect(f.mock.calls.some(c=>String(c[0]).includes(":append"))).toBe(false);
 });
 it("replays the same email link without appending a duplicate",async()=>{
  const req=crypto.randomUUID(),cookie=await sessionCookie(true),t=await token("Pursue",{requestId:req}),grant=await bridge(t,cookie);
  const f=registryFetch(()=>batch([baselineActivity,["RFP-X",1,"APP:Pursue","APP-prior-"+req]]));vi.stubGlobal("fetch",f);
  expect((await post(grant,cookie))?.status).toBe(200);
  expect(f.mock.calls.some(c=>String(c[0]).includes(":append"))).toBe(false);
 });
});


describe("account preference gateway authorization",()=>{
 it("rejects unauthenticated, expired, and unapproved requests before backend access",async()=>{
  const f=vi.fn();vi.stubGlobal("fetch",f);
  const url=origin+"/api/registry/presets";
  expect((await registryGateway(new Request(url),env))?.status).toBe(401);
  expect((await registryGateway(new Request(url,{headers:{cookie:await sessionCookie(false,"other@example.com")}}),env))?.status).toBe(401);
  expect((await registryGateway(new Request(url,{headers:{cookie:await sessionCookie(false,"test@example.com",Date.now()-1000)}}),env))?.status).toBe(401);
  expect(f).not.toHaveBeenCalled();
 });
 it("rejects a stale or forged account namespace without backend access",async()=>{
  const f=vi.fn();vi.stubGlobal("fetch",f);
  const url=origin+"/api/registry/presets";
  expect((await registryGateway(new Request(url,{headers:{cookie:await sessionCookie(false),"X-RFP-Preference-Account":"a".repeat(64)}}),env))?.status).toBe(403);
  expect(f).not.toHaveBeenCalled();
 });
});

