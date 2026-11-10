import { createFileRoute } from "@tanstack/react-router";

import { LegalPage } from "@/components/landing/legal-page";
import { legalDoc } from "@/lib/legal";
import { seoTags } from "@/lib/seo";

function PrivacyPage() {
  return <LegalPage kind="privacy" />;
}

export const Route = createFileRoute("/privacy")({
  head: () => {
    const doc = legalDoc("privacy");
    return seoTags({ title: doc.title, description: doc.description, path: "/privacy" });
  },
  component: PrivacyPage,
});
