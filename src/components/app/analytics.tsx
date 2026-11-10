import { analyticsIds, ga4Script, ga4Src, gtmScript } from "@/lib/analytics";

/**
 * GTM yoki GA4 — env'da qaysi biri sozlangan bo'lsa, o'sha yuklanadi. Ikkalasi
 * birga sozlanganida `analyticsIds()` GTMni tanlaydi, chunki konteyner GA4
 * oqimini o'zi yuboradi va ikki skript bir tashrifni ikki marta sanardi.
 */
export function AnalyticsScripts() {
  const { gtm, ga4 } = analyticsIds();

  if (gtm) return <script dangerouslySetInnerHTML={{ __html: gtmScript(gtm) }} />;
  if (!ga4) return null;

  return (
    <>
      <script async src={ga4Src(ga4)} />
      <script dangerouslySetInnerHTML={{ __html: ga4Script(ga4) }} />
    </>
  );
}
