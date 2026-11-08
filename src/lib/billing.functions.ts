import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import type { requireBusinessId } from "./tenant.server";
import {
  limitsFor,
  meterLabels,
  PLAN_KEYS,
  PLANS,
  priceFamilyOf,
  priceOf,
  TRIAL_DAYS,
  type PeriodKey,
  type PlanKey,
  type PriceFamilyId,
} from "./billing";

const PERIODS: PeriodKey[] = ["month", "year"];

export const getBilling = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [{ data: state }, { data: invoices }] = await Promise.all([
      context.supabase.rpc("my_access_state"),
      context.supabase
        .from("billing_invoices")
        .select("id, invoice_no, plan, amount, period, provider, status, created_at, perform_time")
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    const s = (state ?? {}) as {
      plan?: string;
      business_id?: string;
      trial_ends_at?: string;
      subscription_ends_at?: string;
      is_super_admin?: boolean;
    };
    // Sohani aynan shu biznesning CRM konfiguratsiyasidan olamiz: narx mijozdan
    // keladigan parametr emas, reestr hisoblagichi.
    const businessId = s.business_id ?? null;
    const { data: config } = businessId
      ? await context.supabase.from("crm_configs").select("industry").eq("business_id", businessId).maybeSingle()
      : { data: null };
    const industry = (config?.industry as string | null | undefined) ?? null;
    const family = priceFamilyOf(industry);
    return {
      plan: (s.plan as string | null) ?? null,
      trial_ends_at: (s.trial_ends_at as string | null) ?? null,
      subscription_ends_at: (s.subscription_ends_at as string | null) ?? null,
      is_super_admin: Boolean(s.is_super_admin),
      invoices: invoices ?? [],
      industry,
      family,
      trial_days: TRIAL_DAYS,
      // Reestr shu yerda hisoblanadi: sahifa narx yozmasini o'zi yaratmaydi.
      catalog: PLAN_KEYS.map((plan) => ({
        plan,
        name: PLANS[plan].name,
        features: PLANS[plan].features,
        limits: limitsFor(industry, plan),
        prices: Object.fromEntries(PERIODS.map((p) => [p, priceOf(family, plan, p)])) as Record<
          PeriodKey,
          number
        >,
      })),
      meters: meterLabels(industry),
      providers: {
        payme: Boolean(process.env["PAYME_MERCHANT_ID"] && process.env["PAYME_KEY"]),
        click: Boolean(
          process.env["CLICK_SERVICE_ID"] && process.env["CLICK_MERCHANT_ID"] && process.env["CLICK_SECRET_KEY"],
        ),
      },
    };
  });

export const createCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        plan: z.enum(["start", "pro", "max"]),
        period: z.enum(["month", "year"]).default("month"),
        provider: z.enum(["payme", "click"]),
        returnUrl: z.string().url(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { requireBusinessId } = await import("./tenant.server");
    const { getAdmin } = await import("./billing.server");
    const businessId = await requireBusinessId(context.supabase);
    const amount = await invoiceAmount(context.supabase, businessId, data.plan, data.period);

    if (data.provider === "payme" && !process.env["PAYME_MERCHANT_ID"]) {
      throw new Error("Payme hali ulanmagan.");
    }
    if (data.provider === "click" && !process.env["CLICK_SERVICE_ID"]) {
      throw new Error("Click hali ulanmagan.");
    }

    const admin = await getAdmin();
    const { data: inv, error } = await admin
      .from("billing_invoices")
      .insert({
        business_id: businessId,
        plan: data.plan,
        amount,
        period: data.period,
        provider: data.provider,
        created_by: context.userId,
      })
      .select("id, invoice_no")
      .single();
    if (error) throw new Error(error.message);

    if (data.provider === "payme") {
      const params = `m=${process.env["PAYME_MERCHANT_ID"]};ac.invoice_id=${inv.invoice_no};a=${amount * 100};c=${data.returnUrl}`;
      const base = process.env["PAYME_TEST"] === "1" ? "https://test.paycom.uz" : "https://checkout.paycom.uz";
      return { url: `${base}/${btoa(params)}` };
    }
    const q = new URLSearchParams({
      service_id: process.env["CLICK_SERVICE_ID"]!,
      merchant_id: process.env["CLICK_MERCHANT_ID"]!,
      amount: String(amount),
      transaction_param: String(inv.invoice_no),
      return_url: data.returnUrl,
    });
    return { url: `https://my.click.uz/services/pay?${q}` };
  });

/** Summa hech qachon mijozdan kelmaydi — biznesning o'z sohasi bo'yicha
 *  reestrda hisoblanadi (yo'q soha eng arzon oilaga tushadi). */
async function invoiceAmount(
  supabase: Parameters<typeof requireBusinessId>[0],
  businessId: string,
  plan: PlanKey,
  period: PeriodKey,
): Promise<number> {
  const { data: config } = await supabase
    .from("crm_configs")
    .select("industry")
    .eq("business_id", businessId)
    .maybeSingle();
  const family: PriceFamilyId = priceFamilyOf(config?.industry as string | null | undefined);
  return priceOf(family, plan, period);
}
