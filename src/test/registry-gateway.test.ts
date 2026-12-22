import { describe, expect, it, vi, afterEach } from "vitest";
import { registryGateway } from "@/lib/registry-gateway.server";
import { hostingTestEnv, TEST_APPLICATION_ORIGIN } from "./fixtures/hosting-env";
const origin=TEST_APPLICATION_ORIGIN;
const env=hostingTestEnv();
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
const opRow=["RFP-X","Example","AI","RFP","2027-01-01","","unknown","Research","","",1];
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
 it("denies read-only session",async()=>{expect((await decision(false))?.status).toBe(403);});
 it("denies disabled feature even with writable session",async()=>{expect((await decision(true,{...env,RFP_ENABLE_WRITEBACK:"false"}))?.status).toBe(403);});
 it("rejects expired session and unapproved account",async()=>{expect((await decision(true,writeEnv,undefined,"test@example.com",Date.now()-1000))?.status).toBe(401);expect((await decision(true,writeEnv,undefined,"other@example.com"))?.status).toBe(401);});
 it("rejects unknown action and missing request ID",async()=>{expect((await decision(true,writeEnv,{id:"RFP-X",action:"Delete",requestId}))?.status).toBe(400);expect((await decision(true,writeEnv,{id:"RFP-X",action:"Archive"}))?.status).toBe(400);});
 it("appends only to the designated Activity range and verifies readback",async()=>{const f=registryFetch(()=>batch(),()=>Response.json({updates:{updatedRows:1}}),()=>{const call=f.mock.calls.find(c=>String(c[0]).includes("Activity!A%3AD:append"));if(!call)throw new Error("Expected append call");const row=JSON.parse(call[1].body).values[0];return Response.json({values:[activityHeader,baselineActivity,row]});});vi.stubGlobal("fetch",f);expect((await decision(true))?.status).toBe(200);expect(f).toHaveBeenCalledTimes(4);const call=f.mock.calls.find(c=>String(c[0]).includes("Activity!A%3AD:append"));if(!call)throw new Error("Expected append call");const [url,options]=call;expect(String(url)).toContain("/fixture/values/Activity!A%3AD:append");expect(options.method).toBe("POST");expect(JSON.parse(options.body).values[0].slice(0,3)).toEqual(["RFP-X",1,"APP:Archive"]);});
 it("replays a sequential duplicate without appending",async()=>{const f=registryFetch(()=>batch([baselineActivity,["RFP-X",1,"APP:Archive","APP-2026-12-09T00:00:00Z-"+requestId]]));vi.stubGlobal("fetch",f);const r=await decision(true);expect(r?.status).toBe(200);if(!r)throw new Error("Expected replay response");expect((await r.json()).replayed).toBe(true);expect(f).toHaveBeenCalledTimes(2);});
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
