import { createFileRoute } from "@tanstack/react-router";
import { RfpWorkspace } from "@/components/rfp-workspace";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "RFP Intelligence Lab | Command center" },
      { name: "description", content: "Independent procurement intelligence workspace" },
    ],
  }),
  component: RfpWorkspace,
});
