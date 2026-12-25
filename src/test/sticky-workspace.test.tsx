import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StickySectionHeading, StickyTable, useStickyWorkspace } from "@/components/sticky-workspace";

const rect = (width:number,height:number):DOMRect => ({x:0,y:0,width,height,top:0,right:width,bottom:height,left:0,toJSON:()=>({width,height})});

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("adaptive sticky workspace", () => {
  it("keeps a single semantic table and aligns the aria-hidden mirror to the measured columns", () => {
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(240);
    vi.spyOn(Element.prototype, "clientLeft", "get").mockReturnValue(1);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return rect(this.tagName === "TH" ? (this.textContent === "Opportunity" ? 170 : 130) : 300, 48);
    });
    const { container, rerender } = render(
      <StickyTable headers={["Opportunity", "Deadline"]}>
        <tbody><tr><td>Example</td><td>2027-01-07</td></tr></tbody>
      </StickyTable>
    );
    const table = screen.getByRole("table");
    expect(screen.getAllByRole("table")).toHaveLength(1);
    expect(within(table).getAllByRole("columnheader").map(h => h.textContent)).toEqual(["Opportunity", "Deadline"]);
    expect(within(table).getByText("Example")).toBeTruthy();
    const frame = container.querySelector<HTMLElement>(".rfp-sticky-table")!;
    const mirror = container.querySelector<HTMLElement>(".rfp-sticky-table-mirror")!;
    const track = container.querySelector<HTMLElement>(".rfp-sticky-table-track")!;
    const scroller = container.querySelector<HTMLElement>(".rfp-sticky-table-scroll")!;
    expect(frame.dataset["headerReady"]).toBe("true");
    expect(frame.style.getPropertyValue("--rfp-table-header-height")).toBe("48px");
    expect(mirror.getAttribute("aria-hidden")).toBe("true");
    expect(mirror.style.width).toBe("240px");
    expect(mirror.style.marginLeft).toBe("1px");
    expect(track.style.gridTemplateColumns).toBe("170px 130px");
    expect(Array.from(track.children).map(el => el.getAttribute("data-label"))).toEqual(["Opportunity", "Deadline"]);
    scroller.scrollLeft = 60;
    fireEvent.scroll(scroller);
    expect(track.style.transform).toBe("translateX(-60px)");
    rerender(<StickyTable headers={["Opportunity"]}><tbody><tr><td>Filtered</td></tr></tbody></StickyTable>);
    expect(screen.getAllByRole("columnheader")).toHaveLength(1);
    expect(track.style.gridTemplateColumns).toBe("170px");
    expect(within(table).getByText("Filtered")).toBeTruthy();
  });

  it("retains the native header when layout cannot be measured", () => {
    const { container } = render(<StickyTable headers={["Opportunity"]}><tbody><tr><td>Example</td></tr></tbody></StickyTable>);
    expect(screen.getByRole("columnheader", { name: "Opportunity" })).toBeTruthy();
    expect(container.querySelector(".rfp-sticky-table")?.hasAttribute("data-header-ready")).toBe(false);
  });

  it("measures the live nav height, including a wrapped nav after resize", () => {
    let height = 49;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => rect(320, height));
    function Shell() {
      const ref = useStickyWorkspace();
      return <div ref={ref} data-testid="shell"><nav aria-label="Workspace">Navigation</nav>
        <section><StickySectionHeading>First</StickySectionHeading><p>First section</p></section>
        <section><StickySectionHeading>Second</StickySectionHeading><p>Second section</p></section>
      </div>;
    }
    render(<Shell />);
    const shell = screen.getByTestId("shell");
    expect(shell.style.getPropertyValue("--rfp-sticky-top")).toBe("49px");
    expect(screen.getByRole("heading", { name: "First" }).parentElement?.tagName).toBe("SECTION");
    expect(screen.getByRole("heading", { name: "Second" }).classList.contains("rfp-sticky-section-heading")).toBe(true);
    height = 92;
    fireEvent(window, new Event("resize"));
    expect(shell.style.getPropertyValue("--rfp-sticky-top")).toBe("92px");
  });
});
