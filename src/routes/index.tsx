import { createFileRoute } from "@tanstack/react-router";
import { RfpWorkspace } from "@/components/rfp-workspace";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "RFP Intelligence Lab | Command center" },
      { name: "description", content: "Independent procurement intelligence workspace" },
      { property: "og:title", content: "RFP Intelligence Lab | Command center" },
      { property: "og:description", content: "Independent procurement intelligence workspace" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RfpWorkspace,
});
