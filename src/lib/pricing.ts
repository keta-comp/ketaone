/**
 * Ommaviy narx sahifasining katalogi.
 *
 * Narxlar bu yerda YOZILMAYDI — hammasi `billing.ts` reestridan o'qiladi, shuning
 * uchun sayt, kabinet va Super Admin bir xil raqamni ko'rsatadi. Soha tanlanganda
 * o'sha sohaning oilasi, limitlari va o'lchov birliklari jonli almashadi.
 */
import {
  limitsFor,
  meterLabels,
  monthlyPrice,
  PLANS,
  PLAN_KEYS,
  priceFamilyOf,
  priceOf,
  PRICE_FAMILIES,
  YEARLY_MONTHS,
  type Feature,
  type PeriodKey,
  type PlanKey,
  type PlanLimits,
  type PriceFamilyId,
} from "./billing";
import { INDUSTRIES, PRESETS, UNIVERSAL_PRESET_ID } from "./presets";

export type PricingIndustry = {
  /** URL parametri (`?soha=beauty`) — presetning industryKey'i. */
  key: string;
  /** Billing reestridagi preset id (universal → "boshqa" industryKey). */
  presetId: string;
  label: string;
  family: PriceFamilyId;
};

const PARENT_PRESETS = Object.values(PRESETS).filter((preset) => preset.parentId === undefined);

export const PRICING_INDUSTRIES: PricingIndustry[] = INDUSTRIES.map((industry) => {
  const preset = PARENT_PRESETS.find((item) => item.industryKey === industry.key);
  const presetId = preset?.id ?? UNIVERSAL_PRESET_ID;
  return { key: industry.key, presetId, label: industry.label, family: priceFamilyOf(presetId) };
});

/** Eng ko'p sotiladigan soha birinchi ochiladi, lekin tartib oilalar bo'yicha guruhlanadi. */
export const FAMILY_ORDER: PriceFamilyId[] = ["xizmat", "biznes", "tibbiyot"];
export const DEFAULT_INDUSTRY_KEY = "beauty";
export const HIGHLIGHT_PLAN: PlanKey = "pro";
export const PERIODS: PeriodKey[] = ["month", "year"];

export function pricingIndustry(key: string | null | undefined): PricingIndustry {
  return (
    PRICING_INDUSTRIES.find((industry) => industry.key === key) ??
    PRICING_INDUSTRIES.find((industry) => industry.key === DEFAULT_INDUSTRY_KEY) ??
    PRICING_INDUSTRIES[0]!
  );
}

export function industriesInFamily(family: PriceFamilyId): PricingIndustry[] {
  return PRICING_INDUSTRIES.filter((industry) => industry.family === family);
}

/** Oilaning «…dan» narxi — guruh sarlavhasida ko'rinadi. */
export function familyFromPrice(family: PriceFamilyId): number {
  return PRICE_FAMILIES[family].prices.start;
}

export function familyLabel(family: PriceFamilyId): string {
  return PRICE_FAMILIES[family].name;
}

/** Yillik to'lovda tejaladigan summa: 12 oylik o'rniga 10 oylik to'lanadi. */
export function yearlySaving(monthly: number): number {
  return monthly * (12 - YEARLY_MONTHS);
}

/** So'mdagi narx mahalliy ko'rinishda: mingliklar bo'sh joy bilan ajratiladi. */
export function formatPrice(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export type PricingPlan = {
  key: PlanKey;
  name: string;
  tagline: string;
  /** Tanlangan davr uchun to'lanadigan summa. */
  price: number;
  monthly: number;
  /** Yillikda oyiga to'g'ri keladigan summa. */
  perMonth: number;
  saving: number;
  limits: PlanLimits;
  meters: { staff: string; records: string };
  features: Feature[];
};

export const PLAN_TAGLINE: Record<PlanKey, string> = {
  start: "Yakka usta yoki kichik jamoa",
  pro: "O'sayotgan biznes uchun",
  max: "Cheklovsiz, to'liq nazorat",
};

export function pricingPlans(presetId: string, period: PeriodKey): PricingPlan[] {
  const family = priceFamilyOf(presetId);
  const meters = meterLabels(presetId);
  return PLAN_KEYS.map((key) => {
    const monthly = monthlyPrice(family, key);
    const price = priceOf(family, key, period);
    return {
      key,
      name: PLANS[key].name,
      tagline: PLAN_TAGLINE[key],
      price,
      monthly,
      perMonth: period === "year" ? Math.round(price / 12) : monthly,
      saving: period === "year" ? yearlySaving(monthly) : 0,
      limits: limitsFor(presetId, key),
      meters,
      features: PLANS[key].features,
    };
  });
}

export const FEATURE_LABELS: Record<Feature, string> = {
  ai_assistant: "AI yordamchi",
  excel_export: "Excel eksport",
  telegram_reports: "Telegram hisobotlar",
  advanced_analytics: "Ilg‘or analitika",
};

/** Har bir tarifda bor — limitlar faqat xodim va yozuv soniga tegadi. */
export const CORE_INCLUDED: string[] = [
  "Onlayn bron sahifasi",
  "Mijozlar bazasi (CRM)",
  "Qabul va jadval",
  "Savdo, ombor va moliya",
  "Telegram xabarnomalar",
  "4 til va mobil ko'rinish",
];

export type ComparisonRow =
  | { kind: "feature"; label: string; plans: Record<PlanKey, boolean> }
  | { kind: "limit"; field: "staff" | "records" };

const ALL_PLANS: Record<PlanKey, boolean> = { start: true, pro: true, max: true };
const PRO_AND_MAX: Record<PlanKey, boolean> = { start: false, pro: true, max: true };

export const COMPARISON_ROWS: ComparisonRow[] = [
  { kind: "feature", label: "Onlayn bron va qabul", plans: ALL_PLANS },
  { kind: "feature", label: "Mijozlar bazasi (CRM)", plans: ALL_PLANS },
  { kind: "feature", label: "Savdo, ombor va moliya", plans: ALL_PLANS },
  { kind: "feature", label: "Telegram xabarnomalar", plans: ALL_PLANS },
  { kind: "feature", label: "4 til: o‘zbek, qoraqalpoq, rus, ingliz", plans: ALL_PLANS },
  { kind: "limit", field: "staff" },
  { kind: "limit", field: "records" },
  { kind: "feature", label: FEATURE_LABELS.excel_export, plans: PRO_AND_MAX },
  { kind: "feature", label: FEATURE_LABELS.ai_assistant, plans: PRO_AND_MAX },
  { kind: "feature", label: FEATURE_LABELS.telegram_reports, plans: PRO_AND_MAX },
  { kind: "feature", label: FEATURE_LABELS.advanced_analytics, plans: { start: false, pro: false, max: true } },
];

export const PRICING_FAQ: { q: string; a: string }[] = [
  {
    q: "Narx nega sohaga qarab farq qiladi?",
    a: "Klinika va o‘quv markazida yozuvlar murakkabroq: bemor kartasi, davolash rejasi, guruhlar va ustoz haqi. Salon yoki klubda asosiy oqim — qabul va to‘lov. Shuning uchun uchta narx oilasi bor: sohangizni tanlaganingizda aynan sizga tegishli narx va limitlar ko‘rinadi.",
  },
  {
    q: "Bepul sinov bormi?",
    a: "Ha. Ro‘yxatdan o‘tgach 14 kun bepul ishlatasiz, bank kartasi so‘ralmaydi.",
  },
  {
    q: "To‘lovni qanday amalga oshiraman?",
    a: "Tarifni faollashtirish uchun qo‘llab-quvvatlashga yozing yoki qo‘ng‘iroq qiling — to‘lovni qabul qilib, hisobingizni ochamiz.",
  },
  {
    q: "Yillik to‘lovda chegirma bormi?",
    a: "Ha: 12 oy o‘rniga 10 oylik summa to‘laysiz — 2 oy bepul. Yuqoridagi «Yillik to‘lov» tugmasini bossangiz, yillik narx va oyiga to‘g‘ri keladigan summa ko‘rinadi.",
  },
  {
    q: "Tarifni keyin o‘zgartirsam bo‘ladimi?",
    a: "Ha. Biznes o‘sishi bilan tarifni yuqoriga almashtirasiz — yozuvlaringiz joyida qoladi, faqat limitlar kengayadi.",
  },
  {
    q: "Ma'lumotlarim xavfsizmi?",
    a: "Har bir biznesning yozuvlari bazada alohida himoyalangan (row-level security): boshqa biznes ularni ko‘ra olmaydi. Batafsil — Maxfiylik siyosatida.",
  },
  {
    q: "Soham ro‘yxatda yo‘qchi?",
    a: "«Boshqa» ni tanlang — universal sozlama bilan boshlaysiz. Yoki taklif yuboring: yangi sohani qo‘shamiz.",
  },
];
