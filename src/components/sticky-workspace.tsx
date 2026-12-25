import { useEffect, useRef, type ReactNode } from "react";

/** Measure the wrapping navigation instead of hard-coding a desktop/mobile offset. */
export function useStickyWorkspace() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const workspace = ref.current;
    const nav = workspace?.querySelector<HTMLElement>('nav[aria-label="Workspace"]');
    if (!workspace || !nav) return;
    const measure = () => {
      const height = Math.ceil(nav.getBoundingClientRect().height);
      if (height > 0) workspace.style.setProperty("--rfp-sticky-top", height + "px");
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(nav);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      workspace.style.removeProperty("--rfp-sticky-top");
    };
  }, []);
  return ref;
}

/** The heading sticks only within its containing section; the next section replaces it. */
export function StickySectionHeading({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <h2 className={"rfp-sticky-section-heading " + className}>{children}</h2>;
}

type StickyTableProps = {
  headers: readonly string[];
  children: ReactNode;
  tableClassName?: string;
  scrollClassName?: string;
};

/**
 * One semantic table with a non-interactive, aria-hidden visual mirror.
 * overflow-x:auto prevents native thead sticky positioning against the document.
 * The mirror is outside that overflow container, scoped to this table's height.
 * Widths come from the native THs; horizontal translation follows the scroller.
 * Without measurement support the native header remains in normal document flow.
 */
export function StickyTable({ headers, children, tableClassName = "", scrollClassName = "" }: StickyTableProps) {
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const headerKey = JSON.stringify(headers);

  useEffect(() => {
    const frame = root.current, scroll = scroller.current, head = table.current?.tHead;
    const visual = mirror.current, grid = track.current;
    if (!frame || !scroll || !head || !visual || !grid) return;
    const cells = Array.from(head.rows[0]?.cells ?? []);
    const syncScroll = () => {
      grid.style.transform = "translateX(" + (-scroll.scrollLeft) + "px)";
    };
    const measure = () => {
      const height = head.getBoundingClientRect().height;
      const widths = cells.map(cell => cell.getBoundingClientRect().width);
      const visibleWidth = scroll.clientWidth;
      if (!cells.length || height <= 0 || visibleWidth <= 0 || widths.some(width => width <= 0)) {
        delete frame.dataset["headerReady"];
        frame.style.removeProperty("--rfp-table-header-height");
        return;
      }
      frame.style.setProperty("--rfp-table-header-height", height + "px");
      visual.style.width = visibleWidth + "px";
      visual.style.marginLeft = scroll.clientLeft + "px";
      grid.style.gridTemplateColumns = widths.map(width => width + "px").join(" ");
      frame.dataset["headerReady"] = "true";
      syncScroll();
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    for (const target of [scroll, table.current, head, ...cells]) {
      if (target) observer?.observe(target);
    }
    scroll.addEventListener("scroll", syncScroll, { passive: true });
    window.addEventListener("resize", measure);
    measure();
    return () => {
      observer?.disconnect();
      scroll.removeEventListener("scroll", syncScroll);
      window.removeEventListener("resize", measure);
      delete frame.dataset["headerReady"];
      frame.style.removeProperty("--rfp-table-header-height");
    };
  }, [headerKey]);

  return (
    <div ref={root} className="rfp-sticky-table">
      <div ref={mirror} className="rfp-sticky-table-mirror text-sm" aria-hidden="true">
        <div ref={track} className="rfp-sticky-table-track">
          {headers.map((label, i) => <span key={i} data-label={label} />)}
        </div>
      </div>
      <div ref={scroller} className={"rfp-sticky-table-scroll overflow-x-auto " + scrollClassName}>
        <table ref={table} className={"w-full text-left text-sm " + tableClassName}>
          <thead className="bg-slate-900 text-slate-400">
            <tr>{headers.map((label, i) => <th key={i} scope="col" className="p-3">{label}</th>)}</tr>
          </thead>
          {children}
        </table>
      </div>
    </div>
  );
}
