import { describe, expect, it, vi, afterEach } from "vitest";
import { registryGateway } from "@/lib/registry-gateway.server";
const origin="https://rfp-intelligence-lab.lovable.app";
const env={GOOGLE_CLIENT_ID:"test",GOOGLE_CLIENT_SECRET:"fixture",GOOGLE_SPREADSHEET_ID:"fixture",GOOGLE_REDIRECT_URI:origin+"/api/auth/google/callback",GOOGLE_ALLOWED_EMAILS:"test@example.com"};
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
 const k=await crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",enc.encode("rfp-session-v1:"+env.GOOGLE_CLIENT_SECRET)),{name:"AES-GCM"},false,["encrypt"]);
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},k,enc.encode(JSON.stringify({token:"test-token",email,exp,writable})));
 const b=(v:Uint8Array)=>btoa(String.fromCharCode(...v)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
 return "__Host-rfp-session="+b(iv)+"."+b(new Uint8Array(cipher));
}
const writeEnv={...env,RFP_ENABLE_WRITEBACK:"true",RFP_WRITER_MODE:"manual"};
const requestId="12345678-1234-1234-1234-123456789abc";
const opHeader=["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"];
const opRow=["RFP-X","Example","AI","RFP","2027-01-01","","unknown","Research","","",1];
const activityHeader=["ID","Version","Event","Run"];
async function decision(writable:boolean, config:Record<string,string>=writeEnv, body:unknown={id:"RFP-X",action:"Archive",requestId,expectedVersion:1},email="test@example.com",exp=Date.now()+60000){
 return registryGateway(new Request(origin+"/api/registry/decision",{method:"POST",headers:{origin,"content-type":"application/json",cookie:await sessionCookie(writable,email,exp)},body:JSON.stringify(body)}),config);
}
const baselineActivity=["RFP-X",1,"Imported","RUN-1"];
function batch(activity:unknown[][]=[baselineActivity],opportunities:unknown[][]=[opRow]){return Response.json({valueRanges:[{values:[opHeader,...opportunities]},{values:[["ID","Profile","Gate status","Lower","Upper","Coverage %","Tier","Notes"]]},{values:[["Run ID","Date","Profile","Count","Notes"],["RUN-1","2026-12-09","LAB-US-01 v0.2",1,""]]},{values:[["Source ID","Category","Coverage"]]},{values:[activityHeader,...activity]},{values:[["ID","URL","Evidence origin","Verification status"]]}]});}
afterEach(()=>vi.unstubAllGlobals());
describe("authenticated decision tests",()=>{
 it("denies read-only session",async()=>{expect((await decision(false))?.status).toBe(403);});
 it("denies disabled feature even with writable session",async()=>{expect((await decision(true,{...env,RFP_ENABLE_WRITEBACK:"false"}))?.status).toBe(403);});
 it("rejects expired session and unapproved account",async()=>{expect((await decision(true,writeEnv,undefined,"test@example.com",Date.now()-1000))?.status).toBe(401);expect((await decision(true,writeEnv,undefined,"other@example.com"))?.status).toBe(401);});
 it("rejects unknown action and missing request ID",async()=>{expect((await decision(true,writeEnv,{id:"RFP-X",action:"Delete",requestId}))?.status).toBe(400);expect((await decision(true,writeEnv,{id:"RFP-X",action:"Archive"}))?.status).toBe(400);});
 it("appends only to the designated Activity range and verifies readback",async()=>{const f=vi.fn().mockResolvedValueOnce(batch()).mockResolvedValueOnce(Response.json({updates:{updatedRows:1}})).mockImplementationOnce(async()=>{const row=JSON.parse(f.mock.calls[1]![1].body).values[0];return Response.json({values:[activityHeader,baselineActivity,row]});});vi.stubGlobal("fetch",f);expect((await decision(true))?.status).toBe(200);expect(f).toHaveBeenCalledTimes(3);const [url,options]=f.mock.calls[1]!;expect(String(url)).toContain("/fixture/values/Activity!A%3AD:append");expect(options.method).toBe("POST");expect(JSON.parse(options.body).values[0].slice(0,3)).toEqual(["RFP-X",1,"APP:Archive"]);});
 it("replays a sequential duplicate without appending",async()=>{const f=vi.fn().mockResolvedValueOnce(batch([baselineActivity,["RFP-X",1,"APP:Archive","APP-2026-12-09T00:00:00Z-"+requestId]]));vi.stubGlobal("fetch",f);const r=await decision(true);expect(r?.status).toBe(200);expect((await r?.json()).replayed).toBe(true);expect(f).toHaveBeenCalledTimes(1);});
 it("rejects ambiguous canonical IDs without writing",async()=>{const f=vi.fn().mockResolvedValueOnce(batch([baselineActivity],[opRow,opRow]));vi.stubGlobal("fetch",f);expect((await decision(true))?.status).toBe(409);expect(f).toHaveBeenCalledTimes(1);});
 it("rejects stale version without writing",async()=>{const f=vi.fn().mockResolvedValueOnce(batch());vi.stubGlobal("fetch",f);expect((await decision(true,writeEnv,{id:"RFP-X",action:"Archive",requestId,expectedVersion:2}))?.status).toBe(409);expect(f).toHaveBeenCalledTimes(1);});
 it("does not confirm an append without matching readback",async()=>{const f=vi.fn().mockResolvedValueOnce(batch()).mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({values:[activityHeader,baselineActivity]}));vi.stubGlobal("fetch",f);expect((await decision(true))?.status).toBe(502);});

});

it("pauses writes unless manual writer mode is explicitly configured",async()=>{expect((await decision(true,{...writeEnv,RFP_WRITER_MODE:"intelligence"}))?.status).toBe(423);expect((await decision(true,{...writeEnv,RFP_WRITER_MODE:"paused"}))?.status).toBe(423);});
