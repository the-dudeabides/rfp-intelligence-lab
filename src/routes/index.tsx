import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "RFP Intelligence Lab" },
      { name: "description", content: "RFP Intelligence Lab" },
      { property: "og:title", content: "RFP Intelligence Lab" },
      { property: "og:description", content: "RFP Intelligence Lab" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <section className="flex flex-1 items-center justify-center px-4 py-24">
      <h1 className="text-center text-4xl font-semibold tracking-tight sm:text-5xl">
        RFP Intelligence Lab
      </h1>
    </section>
  );
}
