import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Layers, Menu, Sparkles, Timer, X } from "lucide-react";

import { BrandMark, CONTACT_EMAIL, CONTACT_EMAIL_HREF, CONTACT_PHONE, CONTACT_PHONE_HREF, KarakalpakFlag } from "@/components/app/brand";
import { LanguageSwitcher } from "@/components/app/LanguageSwitcher";
import { PricingPlans } from "@/components/landing/pricing";
import { Button } from "@/components/ui/button";
import { TRIAL_DAYS, YEARLY_MONTHS, type PeriodKey } from "@/lib/billing";
import { t } from "@/lib/i18n";
import { LEGAL_KINDS, LEGAL_LABELS, LEGAL_PATHS } from "@/lib/legal";
import { PRICING_INDUSTRIES } from "@/lib/pricing";
import { PRICING_TITLE, pricingDescription, pricingJsonLd, seoTags } from "@/lib/seo";

type PricingSearch = { soha?: string | undefined; davri?: PeriodKey | undefined };

/**
 * Ommaviy narx sahifasi. Tanlov URL'da saqlanadi (`?soha=klinika&davri=year`),
 * shuning uchun sotuvchi mijozga aynan o'sha soha havolasini yubora oladi va
 * brauzerning «orqaga» tugmasi oldingi tanlovni qaytaradi.
 */
export const Route = createFileRoute("/pricing")({
  validateSearch: (search: Record<string, unknown>): PricingSearch => ({
    soha: typeof search["soha"] === "string" && search["soha"] ? search["soha"] : undefined,
    davri: search["davri"] === "year" ? "year" : search["davri"] === "month" ? "month" : undefined,
  }),
  head: () => seoTags({ title: t(PRICING_TITLE), description: pricingDescription(), path: "/pricing" }),
  component: PricingPage,
});

const NAV = [
  { href: "#tariflar", label: "Tariflar" },
  { href: "#solishtirish", label: "Solishtirish" },
  { href: "#savollar", label: "Savollar" },
];

function PricingPage() {
  const { soha, davri } = Route.useSearch();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const facts = [
    { icon: Layers, value: String(PRICING_INDUSTRIES.length), label: "Soha bo'yicha mos narx" },
    { icon: Timer, value: t("{n} kun", { n: TRIAL_DAYS }), label: "Bepul sinov davri" },
    { icon: Sparkles, value: t("{n} oy", { n: 12 - YEARLY_MONTHS }), label: "Yillik to‘lovda bepul" },
  ];

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/" aria-label={t("Bosh sahifaga")}>
            <BrandMark size="sm" subtitle={false} />
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground lg:flex">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} className="transition-colors hover:text-foreground">
                {t(item.label)}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <KarakalpakFlag className="hidden sm:block" />
            <Button asChild size="sm" className="hidden rounded-full px-5 sm:inline-flex">
              <Link to="/auth" search={{ mode: "login", redirect: undefined }}>
                {t("Kabinaga kirish")} <ArrowRight className="ml-1 size-4" />
              </Link>
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden"
              aria-label={t("Menyu")}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((value) => !value)}
            >
              {menuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
            </Button>
          </div>
        </div>
        {menuOpen && (
          <div className="border-t border-border/60 bg-background px-4 py-4 lg:hidden">
            <nav className="flex flex-col gap-3 text-sm font-medium">
              {NAV.map((item) => (
                <a key={item.href} href={item.href} onClick={() => setMenuOpen(false)}>
                  {t(item.label)}
                </a>
              ))}
              <Link to="/" onClick={() => setMenuOpen(false)}>
                {t("Bosh sahifaga")}
              </Link>
            </nav>
            <Button asChild className="mt-4 w-full rounded-full">
              <Link to="/auth" search={{ mode: "login", redirect: undefined }}>
                {t("Kabinaga kirish")}
              </Link>
            </Button>
          </div>
        )}
      </header>

      {/* Hero — oilalar rangidagi aurora, ustida nozik donador qatlam */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="price-aurora pointer-events-none absolute -inset-x-10 -top-24 h-[26rem]" />
        <div aria-hidden className="price-grain pointer-events-none absolute inset-0" />
        <div className="relative mx-auto w-full max-w-6xl px-4 pb-10 pt-12 sm:pt-16">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-4" /> {t("Bosh sahifaga")}
          </Link>
          <span className="clay-raised mt-5 flex w-fit items-center gap-2 rounded-full bg-card px-4 py-2 text-xs font-medium text-muted-foreground">
            <KarakalpakFlag /> {t("Qoraqalpog‘istonidagi bizneslar uchun")}
          </span>
          <h1 className="mt-5 max-w-3xl font-display text-4xl font-bold leading-[1.08] text-foreground sm:text-5xl">
            {t("Narxlar —")} <span className="text-metal">{t("sohangizga qarab")}</span>
          </h1>
          <p className="mt-4 max-w-2xl text-base text-muted-foreground sm:text-lg">
            {t(
              "Sohangizni tanlang — narx, limitlar va o'lchov birliklari shu sohaga moslashadi. Yashirin to'lov yo'q.",
            )}
          </p>
          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {facts.map((fact) => (
              <div key={fact.label} className="clay-panel flex items-center gap-3 p-4">
                <span className="clay-inset grid size-10 shrink-0 place-items-center">
                  <fact.icon className="size-4 text-foreground" />
                </span>
                <div>
                  <p className="font-display text-xl font-bold tabular-nums text-foreground">{fact.value}</p>
                  <p className="text-xs text-muted-foreground">{t(fact.label)}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <main id="tariflar" className="mx-auto w-full max-w-6xl scroll-mt-24 px-4 pb-16">
        <PricingPlans
          initialIndustry={soha}
          initialPeriod={davri}
          onSelectionChange={(industryKey, period) =>
            navigate({
              to: "/pricing",
              search: { soha: industryKey, davri: period },
              replace: true,
            })
          }
        />
      </main>

      <footer className="border-t border-border/60 bg-card">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <BrandMark />
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm" className="rounded-full bg-card">
                <a href={CONTACT_PHONE_HREF}>{CONTACT_PHONE}</a>
              </Button>
              <Button asChild variant="outline" size="sm" className="rounded-full bg-card">
                <a href={CONTACT_EMAIL_HREF}>{CONTACT_EMAIL}</a>
              </Button>
            </div>
          </div>
          <nav
            className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground"
            aria-label={t("Huquqiy sahifalar")}
          >
            <Link to="/" className="hover:text-foreground">
              {t("Bosh sahifaga")}
            </Link>
            {LEGAL_KINDS.map((kind) => (
              <a key={kind} href={LEGAL_PATHS[kind]} className="hover:text-foreground">
                {t(LEGAL_LABELS[kind])}
              </a>
            ))}
          </nav>
          <p className="border-t border-border pt-6 text-xs text-muted-foreground">
            {t("© 2026 KetaOne — keta.one. Barcha huquqlar himoyalangan.")}
          </p>
        </div>
      </footer>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: pricingJsonLd() }} />
    </div>
  );
}