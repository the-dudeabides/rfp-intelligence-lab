import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RfpWorkspace } from "@/components/rfp-workspace";
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
describe("RFP workspace",()=>{
 it("shows sign in and no fabricated metrics when unauthorized",async()=>{vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(null,{status:401})));render(<RfpWorkspace/>);await screen.findByText("Sign in required");expect(screen.getAllByText("Unavailable")).toHaveLength(3);expect(screen.getByRole("link",{name:"Sign in with Google"})).toBeTruthy();});
 it("renders review cards and searches the advanced registry",async()=>{vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json({retrievedAt:"2026-12-09T12:00:00Z",opportunities:[["ID","Issuer","Scope","Type","Deadline raw","Published USD","Budget basis","Review state","Next action / notes","Official URL","Version"],["x","Example issuer","AI","RFP",new Date(Date.now()+30*86400000).toISOString().slice(0,10),1000,"ceiling 1000","Research","","https://example.com",1]],qualification:[],runs:[],sources:[]})));render(<RfpWorkspace/>);await screen.findByText("Connected");expect(screen.queryByRole("button",{name:/Published ceilings/})).toBeNull();fireEvent.click(screen.getByRole("button",{name:"Opportunities"}));expect(screen.getByText("Example issuer")).toBeTruthy();expect(screen.getByText("Budget: $1K")).toBeTruthy();fireEvent.click(screen.getByRole("button",{name:"Show all opportunities and advanced fields"}));fireEvent.change(screen.getByRole("textbox",{name:"Search opportunities"}),{target:{value:"nonmatching"}});await waitFor(()=>expect(screen.queryByRole("table")?.textContent).not.toContain("Example issuer"));});
});

