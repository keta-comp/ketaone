// Shared, browser-safe tariff definitions and access rules.
//
// Narxlar sohaga qarab bo'linadi: har bir preset bitta narx oilasiga tegishli
// (PRESET_PRICE_FAMILY), shuning uchun Interfeys, Super Admin va to'lov
// hisob-kitobi bir xil reestrni o'qiydi — hech qayerda "o'rtacha narx" yo'q.
export type PlanKey = "start" | "pro" | "max";
export type Feature = "ai_assistant" | "excel_export" | "telegram_reports" | "advanced_analytics";
export type PeriodKey = "month" | "year";
export type PriceFamilyId = "tibbiyot" | "biznes" | "xizmat";

export const TRIAL_DAYS = 14;

/** Yillik to'lovda 2 oy bepul: narx 10 oylikka teng, muddat 12 oy. */
export const YEARLY_MONTHS = 10;

export const PLANS: Record<PlanKey, { name: string; features: Feature[] }> = {
  start: { name: "Start", features: [] },
  pro: { name: "Pro", features: ["ai_assistant", "excel_export", "telegram_reports"] },
  max: { name: "Max", features: ["ai_assistant", "excel_export", "telegram_reports", "advanced_analytics"] },
};
export const PLAN_KEYS: PlanKey[] = ["start", "pro", "max"];

/** Every plan id the platform stores in businesses.plan — free workspaces included.
 *  The Control Center and the paywall both read this list, so a plan name can never
 *  drift into a state nobody can buy or filter by. */
export const PLAN_IDS = ["free", "start", "pro", "max"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export type PlanLimits = { staff: number | null; records: number | null };

/** Bir oila — uch narx + uch limit. `prices` oylik so'm; yillik `priceOf` orqali. */
export const PRICE_FAMILIES: Record<
  PriceFamilyId,
  { name: string; prices: Record<PlanKey, number>; limits: Record<PlanKey, PlanLimits> }
> = {
  tibbiyot: {
    name: "Tibbiyot va ta’lim",
    prices: { start: 129_000, pro: 199_000, max: 299_000 },
    limits: {
      start: { staff: 2, records: 150 },
      pro: { staff: 6, records: 600 },
      max: { staff: null, records: null },
    },
  },
  biznes: {
    name: "O’suvchi biznes",
    prices: { start: 89_000, pro: 149_000, max: 219_000 },
    limits: {
      start: { staff: 2, records: 200 },
      pro: { staff: 8, records: 1_000 },
      max: { staff: null, records: null },
    },
  },
  xizmat: {
    name: "Xizmat ko’rsatish",
    prices: { start: 59_000, pro: 99_000, max: 149_000 },
    limits: {
      start: { staff: 2, records: 200 },
      pro: { staff: 5, records: 1_000 },
      max: { staff: null, records: null },
    },
  },
};

export const PRESET_PRICE_FAMILY: Record<string, PriceFamilyId> = {
  stomatologiya: "tibbiyot",
  klinika: "tibbiyot",
  oquv: "tibbiyot",
  avtoservis: "biznes",
  ecommerce: "biznes",
  qurilish: "biznes",
  xizmat: "biznes",
  kochmas_mulk: "biznes",
  beauty: "xizmat",
  barbershop: "xizmat",
  playstation: "xizmat",
  bilyard: "xizmat",
  smm: "xizmat",
  universal: "xizmat",
};

/** Noma'lum soha — eng arzon oila: biz xato narxni hisoblagichdan qo'yib
 *  mijozni ortiqcha to'lovga majburlamasligimiz kerak. */
export const DEFAULT_PRICE_FAMILY: PriceFamilyId = "xizmat";

/** Sovetning o'lchov birligi — limit raqami bilan birgalikda ko'rsatiladi,
 *  chunki "2 ta" nimaning 2 tasi ekanligi sohaga qarab farq qiladi. */
const METERS: Record<string, { staff: string; records: string }> = {
  stomatologiya: { staff: "Faol shifokor", records: "Oylik qabul" },
  klinika: { staff: "Faol shifokor", records: "Oylik qabul" },
  oquv: { staff: "Faol o’qituvchi", records: "Faol o’quvchi" },
  ecommerce: { staff: "Xodim", records: "Oylik buyurtma" },
  avtoservis: { staff: "Faol usta", records: "Oylik yozuv" },
  kochmas_mulk: { staff: "Agent", records: "Oylik obyekt" },
  qurilish: { staff: "Xodim", records: "Oylik obyekt" },
  beauty: { staff: "Faol usta", records: "Oylik yozuv" },
  barbershop: { staff: "Faol usta", records: "Oylik yozuv" },
  playstation: { staff: "Administrator", records: "Oylik tashrif" },
  bilyard: { staff: "Administrator", records: "Oylik tashrif" },
  xizmat: { staff: "Faol xodim", records: "Oylik yozuv" },
  smm: { staff: "Xodim", records: "Oylik loyiha" },
  universal: { staff: "Xodim", records: "Oylik yozuv" },
};
const DEFAULT_METER = { staff: "Xodim", records: "Oylik yozuv" };

/** Bir sohaning limitlari oila limitlaridan farq qilishi mumkin: o'quv
 *  markazida sinf kichik, lekin guruhlar ko'p — ustoz soni shunga ko'ra ko'p. */
const LIMIT_OVERRIDES: Record<string, Partial<Record<PlanKey, Partial<PlanLimits>>>> = {
  oquv: { start: { staff: 3 }, pro: { staff: 10 } },
};

export function priceFamilyOf(preset: string | null | undefined): PriceFamilyId {
  return (preset && PRESET_PRICE_FAMILY[preset]) || DEFAULT_PRICE_FAMILY;
}

/** Oylik narx (so'm). */
export function monthlyPrice(family: PriceFamilyId, plan: PlanKey): number {
  return PRICE_FAMILIES[family].prices[plan];
}

/** To'lovga yoziladigan haqiqiy summa: yillik = 10 oylik narx. */
export function priceOf(family: PriceFamilyId, plan: PlanKey, period: PeriodKey): number {
  return period === "year" ? monthlyPrice(family, plan) * YEARLY_MONTHS : monthlyPrice(family, plan);
}

/** Muddat uzaytiriladigan kunlar: oy = 30, yil = 12 oy. */
export const PERIOD_DAYS: Record<PeriodKey, number> = { month: 30, year: 365 };

export function meterLabels(preset: string | null | undefined): { staff: string; records: string } {
  return (preset && METERS[preset]) || DEFAULT_METER;
}

export function limitsFor(preset: string | null | undefined, plan: PlanKey): PlanLimits {
  const family = priceFamilyOf(preset);
  const base = PRICE_FAMILIES[family].limits[plan];
  const override = LIMIT_OVERRIDES[preset ?? ""]?.[plan];
  return override ? { ...base, ...override } : base;
}

export type AccessInput = {
  plan?: string | null;
  trial_ends_at?: string | null;
  subscription_ends_at?: string | null;
  is_super_admin?: boolean | null;
  /** Feature flags resolved for this caller's workspace (absent key = no override). */
  features?: Record<string, boolean> | null;
};
export type AccessState = "active" | "trial" | "expired";

/**
 * Billing stays unlimited during the pilot. Set VITE_BILLING_ENFORCED="true"
 * at build time to enforce plans/trials — the value is baked into the deploy,
 * so visitors cannot flip it at runtime.
 */
const buildEnv: Record<string, string | undefined> = import.meta.env ?? {};
export const UNLIMITED_ACCESS = buildEnv["VITE_BILLING_ENFORCED"] !== "true";

export function computeAccess(s: AccessInput, now = Date.now()): AccessState {
  if (UNLIMITED_ACCESS || s.is_super_admin) return "active";
  if (s.subscription_ends_at && new Date(s.subscription_ends_at).getTime() > now) return "active";
  if (s.trial_ends_at && new Date(s.trial_ends_at).getTime() > now) return "trial";
  return "expired";
}

export function hasFeature(s: AccessInput, feature: Feature, now = Date.now()): boolean {
  // A Control Center flag that addresses this workspace wins over the plan table,
  // but never over an expired subscription.
  const flag = s.features?.[feature];
  if (flag === false) return false;
  const access = computeAccess(s, now);
  if (access === "expired") return false;
  if (flag === true) return true;
  if (UNLIMITED_ACCESS || access === "trial" || s.is_super_admin) return true;
  const plan = PLANS[s.plan as PlanKey];
  return plan ? plan.features.includes(feature) : false;
}

/** New subscription end: extends from the later of now and the current end. */
export function extendSubscription(
  currentEnd: string | null | undefined,
  period: PeriodKey = "month",
  now = Date.now(),
): string {
  const base = Math.max(now, currentEnd ? new Date(currentEnd).getTime() : 0);
  return new Date(base + PERIOD_DAYS[period] * 86_400_000).toISOString();
}

export function daysLeft(until: string | null | undefined, now = Date.now()): number {
  if (!until) return 0;
  return Math.max(0, Math.ceil((new Date(until).getTime() - now) / 86_400_000));
}
