import { describe, expect, it } from "vitest";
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
