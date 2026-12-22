import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WorkspaceNavigation, primaryViews, supportingViews } from "@/components/workspace-navigation";
import { scopeSynopsis, suggestedResponsibility } from "@/lib/opportunity-review";

describe("workspace navigation",()=>{
 it("keeps supporting views under More and selects them without losing primary navigation",()=>{
  const select=vi.fn();
  const {rerender}=render(<WorkspaceNavigation active="Overview" onSelect={select}/>);
  const nav=within(screen.getByRole("navigation",{name:"Workspace"}));
  for(const view of primaryViews)expect(nav.getByRole("button",{name:view})).toBeTruthy();
  for(const view of supportingViews)expect(nav.queryByRole("button",{name:view})).toBeNull();
  fireEvent.click(nav.getByRole("button",{name:"More"}));
  for(const view of supportingViews)expect(nav.getByRole("button",{name:view})).toBeTruthy();
  fireEvent.click(nav.getByRole("button",{name:"Evidence"}));
  expect(select).toHaveBeenCalledWith("Evidence");
  rerender(<WorkspaceNavigation active="Evidence" onSelect={select}/>);
  expect(nav.getByRole("button",{name:"More"}).getAttribute("aria-pressed")).toBe("true");
  expect(nav.queryByRole("button",{name:"Evidence"})).toBeNull();
 });
 it("closes More on Escape and restores focus",()=>{
  render(<WorkspaceNavigation active="Overview" onSelect={()=>{}}/>);
  const more=screen.getByRole("button",{name:"More"});
  fireEvent.click(more);
  fireEvent.keyDown(document,{key:"Escape"});
  expect(more.getAttribute("aria-expanded")).toBe("false");
  expect(document.activeElement).toBe(more);
 });
});
describe("scope synopsis",()=>{
 it("uses recorded text and retains no invented facts",()=>{
  expect(scopeSynopsis("Plan research. Engage stakeholders. Deliver a report.")).toBe("Plan research. Engage stakeholders.");
  expect(scopeSynopsis("  ")).toBe("No scope recorded.");
  expect(scopeSynopsis("word ".repeat(100)).length).toBeLessThanOrEqual(360);
  expect(suggestedResponsibility("Unknown")).toContain("Confirm");
 });
});
