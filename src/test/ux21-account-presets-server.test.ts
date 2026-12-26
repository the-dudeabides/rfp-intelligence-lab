import {afterEach,describe,expect,it,vi} from "vitest";
import {accountPreferenceKey,serveAccountFilterPresets} from "@/lib/account-filter-presets.server";
import {quickPresets} from "@/lib/saved-filter-presets";
const backend={supabaseUrl:"https://database.example",supabaseServiceKey:"server-only-test"};
const origin="https://lab.example",path=origin+"/api/registry/presets";
const post=(revision:number,presets:unknown[],from=origin)=>new Request(path,{method:"POST",headers:{origin:from,"Content-Type":"application/json"},body:JSON.stringify({revision,presets})});
const rows=new Map<string,{revision:number;presets:unknown[]}>();
const mock=()=>vi.stubGlobal("fetch",vi.fn(async(input:URL,init?:RequestInit)=>{
 const url=new URL(input);expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer server-only-test");
 const key=url.searchParams.get("account_key")?.slice(3)??"";
 if(init?.method==="POST"){
  const row=JSON.parse(String(init.body));if(rows.has(row.account_key))return new Response(null,{status:409});
  rows.set(row.account_key,{revision:row.revision,presets:row.presets});return Response.json([row],{status:201});
 }
 if(init?.method==="PATCH"){
  const existing=rows.get(key);if(!existing||existing.revision!==Number(url.searchParams.get("revision")?.slice(3)))return Response.json([]);
  const row=JSON.parse(String(init.body));rows.set(key,{revision:row.revision,presets:row.presets});return Response.json([row]);
 }
 const row=rows.get(key);return Response.json(row?[row]:[]);
}));
afterEach(()=>{vi.unstubAllGlobals();rows.clear();});
describe("server account preference isolation and CAS",()=>{
 it("keys only on normalized verified email, not a client-provided owner",async()=>{
  mock();const a="josh@example.org",b="darian@example.org";
  expect(await accountPreferenceKey(" JOSH@example.org ")).toBe(await accountPreferenceKey(a));
  expect(await accountPreferenceKey(a)).not.toBe(await accountPreferenceKey(b));
  const saved=await serveAccountFilterPresets(post(0,[{...quickPresets[0],id:"user-1"}]),a,backend);expect(saved.status).toBe(200);
  expect(await (await serveAccountFilterPresets(new Request(path),b,backend)).json()).toEqual({revision:0,presets:[]});
  expect((await (await serveAccountFilterPresets(new Request(path),a,backend)).json()).revision).toBe(1);
  const spoof=new Request(path,{method:"POST",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify({revision:0,presets:[],account_key:await accountPreferenceKey(a)})});
  expect((await serveAccountFilterPresets(spoof,b,backend)).status).toBe(400);
 });
 it("prevents lost updates and initial insert race",async()=>{
  mock();const a="josh@example.org",first=[{...quickPresets[0],id:"first"}];
  expect((await serveAccountFilterPresets(post(0,first),a,backend)).status).toBe(200);
  expect((await serveAccountFilterPresets(post(0,[]),a,backend)).status).toBe(409);
  expect((await serveAccountFilterPresets(post(1,[]),a,backend)).status).toBe(200);
  const conflict=await serveAccountFilterPresets(post(1,first),a,backend);expect(conflict.status).toBe(409);expect(await conflict.json()).toMatchObject({revision:2,presets:[]});
 });
 it("rejects CSRF and malformed data, fails closed with no backend",async()=>{
  mock();expect((await serveAccountFilterPresets(post(0,[],"https://hostile.example"),"josh@example.org",backend)).status).toBe(403);
  expect((await serveAccountFilterPresets(post(0,[{id:"wrong"}]),"josh@example.org",backend)).status).toBe(400);
  expect((await serveAccountFilterPresets(new Request(path),"josh@example.org",{supabaseUrl:"",supabaseServiceKey:""})).status).toBe(503);
  expect(fetch).not.toHaveBeenCalled();
 });
});
