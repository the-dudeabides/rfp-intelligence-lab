import {afterEach,describe,it,expect,vi} from "vitest";
import {viewerPreferenceKey} from "@/lib/viewer-preference-key.server";
afterEach(()=>vi.unstubAllGlobals());
describe("opaque filter preset identity",()=>{
 it("generates stable, secret-separated account namespaces",async()=>{
  const {webcrypto}=await vi.importActual<{webcrypto:Crypto}>("node:crypto");
  vi.stubGlobal("crypto",webcrypto);
  const a=await viewerPreferenceKey(" Josh@Example.org ","unit-test-secret");
  expect(a).toMatch(/^[a-f0-9]{64}$/);expect(a).toBe(await viewerPreferenceKey("josh@example.org","unit-test-secret"));
  expect(a).not.toBe(await viewerPreferenceKey("darian@example.org","unit-test-secret"));expect(a).not.toBe(await viewerPreferenceKey("josh@example.org","different-secret"));expect(a).not.toContain("josh");
 });
});
