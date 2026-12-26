import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { calendarGroups, calendarMonthDays, OpportunityCalendar, pacificCalendarDay } from "@/components/opportunity-calendar";
import { WorkspaceNavigation } from "@/components/workspace-navigation";
import type { Opportunity, Registry } from "@/lib/registry-model";
const now=new Date("2026-12-25T12:00:00Z");
const o=(id:string,deadline:string,changes:Partial<Opportunity>={}):Opportunity=>({id,issuer:id,scope:"Test",type:"RFP",deadline,budget:null,basis:"",state:"Research",notes:"",url:"https://example.com",version:1,...changes});
const data=(opportunities:Opportunity[]):Registry=>({retrievedAt:now.toISOString(),opportunities,qualification:[],runs:[],sources:[],evidence:[],activity:[],writable:false,integrityIssues:[],writerMode:"intelligence"});
describe("Opportunity calendar",()=>{
 it("promotes Calendar to the primary menu without duplicating Deadlines",()=>{
  const select=vi.fn();
  render(<WorkspaceNavigation active="Calendar" onSelect={select}/>);
  expect(screen.getByRole("button",{name:"Calendar"})).toHaveAttribute("aria-pressed","true");
  fireEvent.click(screen.getByRole("button",{name:"Calendar"}));
  expect(select).toHaveBeenCalledWith("Calendar");
  expect(screen.queryByRole("button",{name:"More"})).toBeNull();
  expect(screen.queryByRole("button",{name:"Deadlines"})).toBeNull();
 });
 it("uses Pacific date rollover, retains uncertain dates, and excludes archive and intelligence",()=>{
  const items=[o("Timed","2027-01-01 1:00 am ET"),o("Date only","2027-01-01"),o("Rolling","Rolling"),o("Unknown","Unknown"),o("Archived","2027-01-01",{decision:"Archive"}),o("Past","2026-12-01"),o("RFI","2027-01-01",{type:"RFI"})];
  const groups=calendarGroups(items,now);
  expect(groups.get("2026-12-31")?.map(x=>x.id)).toEqual(["Timed"]);
  expect(groups.get("2027-01-01")?.map(x=>x.id)).toEqual(["Date only"]);
  expect(groups.get("Rolling")?.[0]?.id).toBe("Rolling");
  expect(groups.get("Unknown")?.[0]?.id).toBe("Unknown");
  expect([...groups.values()].flat()).toHaveLength(4);
  expect(pacificCalendarDay(new Date("2027-01-01T04:00:00Z"))).toBe("2026-12-31");
  expect(calendarMonthDays("2027-01")).toHaveLength(42);
  expect(calendarMonthDays("2027-01")[0]).toBe("2026-12-27");
 });
 it("keeps equal issuer labels attached to distinct record IDs",()=>{
  const items=[o("first","2026-12-27",{issuer:"Same issuer"}),o("second","2026-12-28",{issuer:"Same issuer"})];
  const open=vi.fn();
  render(<OpportunityCalendar opportunities={items} data={data(items)} now={now} onOpen={open}/>);
  fireEvent.click(screen.getByRole("button",{name:"2026-12-28: 1 deadlines"}));
  expect(open).toHaveBeenCalledWith(items[1]);
 });
 it("navigates months and lists, opens exact single and multi-day opportunities, and shows undated records",()=>{
  const items=[o("One","2026-12-27"),o("Two","2027-01-05",{decision:"Pursue"}),o("Three","2027-01-05"),o("Four","2027-01-05"),o("Rolling issuer","Rolling"),o("Unknown issuer","Unknown")];
  const open=vi.fn();
  render(<OpportunityCalendar opportunities={items} data={data(items)} now={now} onOpen={open}/>);
  expect(screen.getByText("December 2026")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"2026-12-27: 1 deadlines"}));
  expect(open).toHaveBeenLastCalledWith(items[0]);
  fireEvent.click(screen.getByRole("button",{name:"Next month"}));
  expect(screen.getByText("January 2027")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"2027-01-05: 3 deadlines"}));
  const day=within(screen.getByRole("region",{name:"Deadlines on 2027-01-05"}));
  fireEvent.click(day.getByRole("button",{name:"Open Two (Pursuit)"}));
  expect(open).toHaveBeenLastCalledWith(items[1]);
  fireEvent.click(screen.getByRole("button",{name:"List"}));
  expect(screen.getByLabelText("January 2027 deadline list")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Today"}));
  expect(screen.getByText("December 2026")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Open Rolling issuer (Opportunity)"}));
  expect(open).toHaveBeenLastCalledWith(items[4]);
  expect(screen.getByRole("button",{name:"Open Unknown issuer (Opportunity)"})).toBeInTheDocument();
 });
});
