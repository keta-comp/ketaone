import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  CalendarCheck,
  Check,
  ChevronDown,
  CircleDot,
  CreditCard,
  Gamepad2,
  Gift,
  GraduationCap,
  Handshake,
  HardHat,
  Languages,
  Layers,
  Mail,
  Megaphone,
  Minus,
  Phone,
  Scissors,
  ShieldCheck,
  ShoppingCart,
  Smile,
  Stethoscope,
  Users,
  Wallet,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/landing/reveal";
import { CONTACT_EMAIL, CONTACT_EMAIL_HREF, CONTACT_PHONE, CONTACT_PHONE_HREF } from "@/components/app/brand";
import { TRIAL_DAYS, type PeriodKey, type PriceFamilyId } from "@/lib/billing";
import { t } from "@/lib/i18n";
import {
  COMPARISON_ROWS,
  CORE_INCLUDED,
  DEFAULT_INDUSTRY_KEY,
  FAMILY_ORDER,
  FEATURE_LABELS,
  HIGHLIGHT_PLAN,
  PERIODS,
  PRICING_FAQ,
  familyFromPrice,
  familyLabel,
  formatPrice,
  industriesInFamily,
  pricingIndustry,
  pricingPlans,
} from "@/lib/pricing";
import { cn } from "@/lib/utils";

/** Landing'dagi soha kartochkalari bilan bir xil ikonkalar — kalitlar reestr bilan teng. */
const INDUSTRY_ICONS: Record<string, LucideIcon> = {
  stomatologiya: Smile,
  klinika: Stethoscope,
  oquv: GraduationCap,
  ecommerce: ShoppingCart,
  avtoservis: Wrench,
  kochmas_mulk: Building2,
  beauty: Scissors,
  qurilish: HardHat,
  xizmat: Handshake,
  smm: Megaphone,
  playstation: Gamepad2,
  bilyard: CircleDot,
  boshqa: Layers,
};

const CORE_ICONS: LucideIcon[] = [CalendarCheck, Users, CalendarCheck, Wallet, Zap, Languages];

const FAMILY_ACCENT: Record<PriceFamilyId, string> = {
  xizmat: "var(--price-xizmat)",
  biznes: "var(--price-biznes)",
  tibbiyot: "var(--price-tibbiyot)",
};

function accentStyle(family: PriceFamilyId): CSSProperties {
  return { "--price-accent": FAMILY_ACCENT[family] } as CSSProperties;
}

const GUARANTEES: { icon: LucideIcon; label: string }[] = [
  { icon: Gift, label: "{n} kun bepul sinov" },
  { icon: CreditCard, label: "Bank kartasi so'ralmaydi" },
  { icon: ShieldCheck, label: "Ma'lumotlar himoyalangan" },
  { icon: BadgeCheck, label: "Tarifni istalgan vaqtda almashtirasiz" },
];

export function PricingPlans({
  initialIndustry,
  initialPeriod,
  onSelectionChange,
  variant = "full",
}: {
  initialIndustry?: string | undefined;
  initialPeriod?: PeriodKey | undefined;
  onSelectionChange?: ((industryKey: string, period: PeriodKey) => void) | undefined;
  /** "section" — landing'dagi ixcham ko'rinish: jadval va FAQ /pricing sahifasida. */
  variant?: "full" | "section";
}) {
  const [industryKey, setIndustryKey] = useState(initialIndustry ?? DEFAULT_INDUSTRY_KEY);
  const [period, setPeriod] = useState<PeriodKey>(initialPeriod ?? "month");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Havola orqali kelgan tanlov (yoki brauzer «orqaga») ichki holatni yangilaydi.
  useEffect(() => {
    if (initialIndustry) setIndustryKey(initialIndustry);
  }, [initialIndustry]);
  useEffect(() => {
    if (initialPeriod) setPeriod(initialPeriod);
  }, [initialPeriod]);

  const industry = pricingIndustry(industryKey);
  const plans = useMemo(() => pricingPlans(industry.presetId, period), [industry.presetId, period]);
  const proLimits = plans.find((plan) => plan.key === "pro")?.limits;
  const SelectedIcon = INDUSTRY_ICONS[industry.key] ?? Layers;

  const selectIndustry = (key: string) => {
    setIndustryKey(key);
    onSelectionChange?.(key, period);
  };
  const selectPeriod = (value: PeriodKey) => {
    setPeriod(value);
    onSelectionChange?.(industryKey, value);
  };

  return (
    <div className="space-y-6">
      {/* Soha tanlash — uch oila guruhi, har birida o'zining «…dan» narxi */}
      <div className="grid gap-3 lg:grid-cols-3">
        {FAMILY_ORDER.map((family) => {
          const items = industriesInFamily(family);
          return (
            <div key={family} style={accentStyle(family)} className="clay-panel min-w-0 p-4">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <p className="flex items-center gap-2 font-display text-sm font-semibold text-foreground">
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: "var(--price-accent)" }}
                  />
                  {t(familyLabel(family))}
                </p>
                <p className="text-xs tabular-nums text-muted-foreground">
                  {t("{v0} so‘mdan", { v0: formatPrice(familyFromPrice(family)) })}
                </p>
              </div>
              <div className="price-scroll mt-3 flex gap-2 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-x-visible sm:pb-0">
                {items.map((item) => {
                  const Icon = INDUSTRY_ICONS[item.key] ?? Layers;
                  const active = item.key === industry.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => selectIndustry(item.key)}
                      className={cn(
                        "price-chip flex shrink-0 items-center gap-2 px-3.5 py-2 text-sm font-medium text-foreground",
                        active && "price-chip-active price-ink",
                      )}
                    >
                      <Icon className="size-4 shrink-0" />
                      {t(item.label)}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Davr + tanlangan soha */}
      <div
        style={accentStyle(industry.family)}
        className="flex flex-wrap items-center justify-between gap-4"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="price-soft price-ink inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold">
            <SelectedIcon className="size-4" />
            {t(industry.label)}
          </span>
          <p className="text-sm text-muted-foreground">
            {t("{v0} oilasi narxlari", { v0: t(familyLabel(industry.family)) })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label={t("To'lov davri")}
            className="clay-inset relative grid w-56 grid-cols-2 p-1"
          >
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-card shadow-clay-sm transition-transform duration-300 ease-out motion-reduce:transition-none"
              style={{ transform: period === "year" ? "translateX(100%)" : "translateX(0)" }}
            />
            {PERIODS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={period === value}
                onClick={() => selectPeriod(value)}
                className={cn(
                  "relative z-10 rounded-full px-3 py-2 text-sm font-semibold transition-colors",
                  period === value ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {value === "month" ? t("Oylik to‘lov") : t("Yillik to‘lov")}
              </button>
            ))}
          </div>
          <span className="price-soft price-ink inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold">
            <Gift className="size-3.5" />
            {t("Yillikda 2 oy bepul")}
          </span>
        </div>
      </div>

      {/* Tarif kartochkalari */}
      <div style={accentStyle(industry.family)} className="grid gap-4 lg:grid-cols-3">
        {plans.map((plan, index) => {
          const featured = plan.key === HIGHLIGHT_PLAN;
          return (
            <Reveal key={plan.key} delay={index * 70}>
              <div
                className={cn(
                  "clay-panel relative flex h-full flex-col gap-5 p-6",
                  featured && "price-featured lg:-mt-3 lg:pb-9",
                )}
              >
                {featured && (
                  <span className="price-soft price-ink absolute -top-3 left-6 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide">
                    <BadgeCheck className="size-3.5" />
                    {t("Eng ko'p tanlanadi")}
                  </span>
                )}

                <div>
                  <h3 className="font-display text-xl font-bold text-foreground">{plan.name}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{t(plan.tagline)}</p>
                </div>

                <div key={`${industry.presetId}-${period}`} className="price-pop">
                  <p className="flex flex-wrap items-baseline gap-x-2 font-display text-3xl font-bold tabular-nums text-foreground sm:text-4xl">
                    {formatPrice(plan.price)}
                    <span className="text-base font-semibold text-muted-foreground">{t("so‘m")}</span>
                    <span className="text-sm font-medium text-muted-foreground">
                      / {period === "month" ? t("oy uchun") : t("yil uchun")}
                    </span>
                  </p>
                  {period === "year" ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {t("Oyiga {v0} so‘m · {v1} so‘m tejaysiz", {
                        v0: formatPrice(plan.perMonth),
                        v1: formatPrice(plan.saving),
                      })}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {t("Yillik to‘lovda {v0} so‘m", {
                        v0: formatPrice(plan.monthly * 10),
                      })}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {(["staff", "records"] as const).map((field) => {
                    const value = plan.limits[field];
                    const reference = proLimits?.[field];
                    const ratio =
                      value === null || !reference ? 1 : Math.max(0.12, Math.min(1, value / reference));
                    return (
                      <div key={field} className="clay-inset min-w-0 p-3">
                        <div className="flex min-h-8 items-center">
                          <p
                            className={cn(
                              "font-display font-bold tabular-nums text-foreground",
                              value === null ? "text-sm leading-tight" : "text-2xl leading-none",
                            )}
                          >
                            {value ?? t("cheksiz")}
                          </p>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground">
                          {t(plan.meters[field])}
                        </p>
                        <div aria-hidden className="price-bar mt-2 h-1.5">
                          <div className="price-bar-fill" style={{ width: `${Math.round(ratio * 100)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <ul className="flex-1 space-y-2 text-sm">
                  {plan.features.length === 0 ? (
                    <li className="flex gap-2 text-muted-foreground">
                      <Check className="size-4 shrink-0" />
                      {t("Barcha asosiy bo'limlar kiradi")}
                    </li>
                  ) : (
                    <>
                      <li className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        {t("Start'dagi hamma narsa, qo'shimcha:")}
                      </li>
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex gap-2 text-foreground">
                          <Check className="price-ink size-4 shrink-0" />
                          {t(FEATURE_LABELS[feature])}
                        </li>
                      ))}
                    </>
                  )}
                </ul>

                <Button
                  asChild
                  variant={featured ? "default" : "outline"}
                  className={cn("w-full rounded-full", featured && "price-soft")}
                >
                  <Link
                    to="/auth"
                    search={{ mode: "register", redirect: undefined }}
                    aria-label={t("{plan} tarifini boshlash", { plan: plan.name })}
                  >
                    {t("Boshlash")} <ArrowRight className="ml-1 size-4" />
                  </Link>
                </Button>
              </div>
            </Reveal>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        {t("Ro‘yxatdan o‘tgach kabinetda tarifni tanlaysiz. Narxlar sohangizga qarab avtomatik hisoblanadi.")}
      </p>

      {/* Barcha tariflarda bor */}
      <div className="clay-panel p-5">
        <p className="font-display text-sm font-semibold text-foreground">{t("Barcha tariflarda bor")}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CORE_INCLUDED.map((label, index) => {
            const Icon = CORE_ICONS[index] ?? Check;
            return (
              <div key={label} className="flex items-center gap-2.5 text-sm text-foreground">
                <span className="clay-inset grid size-8 shrink-0 place-items-center">
                  <Icon className="size-4" />
                </span>
                {t(label)}
              </div>
            );
          })}
        </div>
        <div className="mt-5 grid gap-3 border-t border-border/60 pt-5 sm:grid-cols-2 lg:grid-cols-4">
          {GUARANTEES.map((item) => (
            <div key={item.label} className="flex items-center gap-2 text-xs text-muted-foreground">
              <item.icon className="size-4 shrink-0" />
              {t(item.label, { n: TRIAL_DAYS })}
            </div>
          ))}
        </div>
      </div>

      {variant === "section" ? (
        <div className="flex justify-center">
          <Button asChild variant="outline" className="rounded-full bg-card px-6">
            <Link to="/pricing">
              {t("To'liq tariflar va savollar")} <ArrowRight className="ml-1 size-4" />
            </Link>
          </Button>
        </div>
      ) : (
        <>
          <ComparisonTable industryKey={industry.key} />
          <FaqBlock open={openFaq} setOpen={setOpenFaq} />
          <div className="clay-panel flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold text-foreground">
                {t("Qaysi tarif mosligini birga tanlaymiz")}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("Sohangiz va jamoangizni ayting — mos tarifni aytamiz va hisobingizni ochamiz.")}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" className="rounded-full bg-card">
                <a href={CONTACT_PHONE_HREF}>
                  <Phone className="mr-1.5 size-4" /> {CONTACT_PHONE}
                </a>
              </Button>
              <Button asChild variant="outline" className="rounded-full bg-card">
                <a href={CONTACT_EMAIL_HREF}>
                  <Mail className="mr-1.5 size-4" /> {CONTACT_EMAIL}
                </a>
              </Button>
              <Button asChild className="rounded-full">
                <Link to="/auth" search={{ mode: "register", redirect: undefined }}>
                  {t("Bepul boshlash")} <ArrowRight className="ml-1 size-4" />
                </Link>
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ComparisonTable({ industryKey }: { industryKey: string }) {
  const industry = pricingIndustry(industryKey);
  const plans = pricingPlans(industry.presetId, "month");

  return (
    <section id="solishtirish" className="scroll-mt-28">
      <h2 className="font-display text-xl font-semibold text-foreground sm:text-2xl">
        {t("Tariflarni solishtiring")}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("{v0} uchun limitlar va imkoniyatlar", { v0: t(industry.label) })}
      </p>
      <div style={accentStyle(industry.family)} className="clay-panel mt-4 overflow-hidden">
        <div className="price-scroll overflow-x-auto">
          <table className="w-full min-w-[38rem] border-collapse text-sm">
            <caption className="sr-only">{t("Tariflarni solishtirish jadvali")}</caption>
            <thead>
              <tr className="border-b border-border/60">
                <th scope="col" className="p-4 text-left font-medium text-muted-foreground">
                  {t("Imkoniyat")}
                </th>
                {plans.map((plan) => (
                  <th
                    key={plan.key}
                    scope="col"
                    className={cn(
                      "p-4 text-center font-display text-base font-bold text-foreground",
                      plan.key === HIGHLIGHT_PLAN && "price-ink",
                    )}
                  >
                    {plan.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARISON_ROWS.map((row) => {
                const label = row.kind === "limit" ? t(plans[0]!.meters[row.field]) : t(row.label);
                return (
                  <tr key={row.kind === "limit" ? `limit-${row.field}` : row.label} className="border-b border-border/40 last:border-0">
                    <th scope="row" className="p-4 text-left font-normal text-foreground">
                      {label}
                    </th>
                    {plans.map((plan) => {
                      const included = row.kind === "feature" ? row.plans[plan.key] : true;
                      const text =
                        row.kind === "limit"
                          ? (plan.limits[row.field] ?? t("cheksiz"))
                          : null;
                      return (
                        <td key={plan.key} className="p-4 text-center tabular-nums text-foreground">
                          {row.kind === "limit" ? (
                            <span className="font-semibold">{text}</span>
                          ) : included ? (
                            <Check className="price-ink mx-auto size-4" />
                          ) : (
                            <Minus className="mx-auto size-4 text-muted-foreground/50" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function FaqBlock({ open, setOpen }: { open: number | null; setOpen: (value: number | null) => void }) {
  return (
    <section id="savollar" className="scroll-mt-28">
      <h2 className="font-display text-xl font-semibold text-foreground sm:text-2xl">
        {t("Ko'p so'raladigan savollar")}
      </h2>
      <div className="mt-4 space-y-3">
        {PRICING_FAQ.map((item, index) => {
          const expanded = open === index;
          return (
            <div key={item.q} className="clay-panel overflow-hidden">
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : index)}
                className="flex w-full items-center justify-between gap-3 p-4 text-left"
              >
                <span className="font-medium text-foreground">{t(item.q)}</span>
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 text-muted-foreground transition-transform duration-300 motion-reduce:transition-none",
                    expanded && "rotate-180",
                  )}
                />
              </button>
              <div className={cn("price-collapse", expanded && "price-collapse-open")}>
                <div>
                  <p className="px-4 pb-4 text-sm leading-relaxed text-muted-foreground">{t(item.a)}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
