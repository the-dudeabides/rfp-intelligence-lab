import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RfpWorkspace } from "@/components/rfp-workspace";

afterEach(cleanup);

describe("RFP workspace", () => {
  it("renders a disconnected dashboard without fabricated metrics", () => {
    render(<RfpWorkspace />);
    expect(screen.getByRole("heading", { name: "Overview" })).toBeTruthy();
    expect(screen.getByText("Registry not connected")).toBeTruthy();
    expect(screen.getAllByText("Unavailable")).toHaveLength(4);
  });

  it("navigates all workspace sections and retains the disconnected state", () => {
    render(<RfpWorkspace />);
    for (const name of ["Opportunities", "Deadlines", "Qualification", "Sources", "Overview"]) {
      const button = screen.getByRole("button", { name });
      fireEvent.click(button);
      expect(screen.getByRole("heading", { name })).toBeTruthy();
      expect(button.getAttribute("aria-pressed")).toBe("true");
      expect(screen.getByText("Registry not connected")).toBeTruthy();
    }
  });
});
