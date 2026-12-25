import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { RfpWorkspace } from "@/components/rfp-workspace";
import { emailLinkSearchSchema } from "@/lib/email-deep-link";

export const Route = createFileRoute("/")({
  validateSearch: emailLinkSearchSchema,
  search: { middlewares: [stripSearchParams({ opportunityId: "", emailAction: "" })] },
  head: () => ({
    meta: [
      { title: "RFP Intelligence Lab | Procurement intelligence" },
      { name: "description", content: "Authorized decision support for RFP discovery, qualification, and pursuit prioritization." },
      { property: "og:title", content: "RFP Intelligence Lab | Command center" },
      { property: "og:description", content: "Independent procurement intelligence workspace" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  return <RfpWorkspace emailLink={Route.useSearch()} />;
}

