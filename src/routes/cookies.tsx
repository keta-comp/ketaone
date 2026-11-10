import { createFileRoute } from "@tanstack/react-router";

import { LegalPage } from "@/components/landing/legal-page";
import { legalDoc } from "@/lib/legal";
import { seoTags } from "@/lib/seo";

function CookiesPage() {
  return <LegalPage kind="cookies" />;
}

export const Route = createFileRoute("/cookies")({
  head: () => {
    const doc = legalDoc("cookies");
    return seoTags({ title: doc.title, description: doc.description, path: "/cookies" });
  },
  component: CookiesPage,
});
