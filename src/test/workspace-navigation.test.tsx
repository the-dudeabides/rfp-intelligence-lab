import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WorkspaceNavigation, primaryViews, supportingViews } from "@/components/workspace-navigation";
import { scopeSynopsis } from "@/lib/opportunity-review";

describe("workspace navigation",()=>{
 it("shows only primary navigation by default and keeps diagnostics available in explicit operator mode",()=>{
  const select=vi.fn();
  const {rerender}=render(<WorkspaceNavigation active="Overview" onSelect={select}/>);
  const nav=within(screen.getByRole("navigation",{name:"Workspace"}));
  fireEvent.click(nav.getByRole("button",{name:"Proposals"}));
  expect(select).toHaveBeenCalledWith("Proposals");
  for(const view of primaryViews)expect(nav.getByRole("button",{name:view})).toBeTruthy();
  for(const view of supportingViews)expect(screen.queryByRole("button",{name:view})).toBeNull();
  expect(screen.queryByRole("button",{name:"More"})).toBeNull();
  rerender(<WorkspaceNavigation active="Overview" onSelect={select} operatorMode/>);
  const ops=within(screen.getByRole("navigation",{name:"Operational diagnostics"}));
  for(const view of supportingViews)expect(ops.getByRole("button",{name:view})).toBeTruthy();
  fireEvent.click(ops.getByRole("button",{name:"Evidence"}));
  expect(select).toHaveBeenCalledWith("Evidence");
  expect(ops.getByRole("link",{name:"Exit diagnostics"})).toHaveAttribute("href","/");
 });
});
describe("scope synopsis",()=>{
 it("uses recorded text and retains no invented facts",()=>{
  expect(scopeSynopsis("Plan research. Engage stakeholders. Deliver a report.")).toBe("Plan research. Engage stakeholders.");
  expect(scopeSynopsis("  ")).toBe("No scope recorded.");
  expect(scopeSynopsis("word ".repeat(100)).length).toBeLessThanOrEqual(360);

 });
});

