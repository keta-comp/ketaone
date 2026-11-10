import { createFileRoute } from "@tanstack/react-router";

import { LegalPage } from "@/components/landing/legal-page";
import { legalDoc } from "@/lib/legal";
import { seoTags } from "@/lib/seo";

function TermsPage() {
  return <LegalPage kind="terms" />;
}

export const Route = createFileRoute("/terms")({
  head: () => {
    const doc = legalDoc("terms");
    return seoTags({ title: doc.title, description: doc.description, path: "/terms" });
  },
  component: TermsPage,
});
