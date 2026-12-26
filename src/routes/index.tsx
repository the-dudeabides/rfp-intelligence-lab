import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import { RfpWorkspace } from "@/components/rfp-workspace";
import { emailLinkSearchSchema } from "@/lib/email-deep-link";
import { z } from "zod";
const workspaceSearchSchema=emailLinkSearchSchema.extend({operations:z.coerce.string().optional().catch(undefined)});

export const Route = createFileRoute("/")({
  validateSearch: workspaceSearchSchema,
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
  const {opportunityId,emailAction,operations}=Route.useSearch();
  return <RfpWorkspace emailLink={{opportunityId,emailAction}} operatorMode={operations==="1"&&!opportunityId&&!emailAction}/>;
}

