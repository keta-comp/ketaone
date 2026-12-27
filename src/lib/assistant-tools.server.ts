/**
 * AI yordamchining savol qrollari — baza tomoni.
 *
 * Har bir qural `context.supabase` (ya'ni `app_user` roli, RLS faol) orqali
 * ishlaydi: tenant chegarasi siyosatda qoladi, funksiya begona qatorni
 * texnikana o'qiya olmaydi. Ruxsat ro'l bo'yicha qatlamdan o'tadi — pul
 * bo'limi kassir va ustozga umuman taklif qilinmaydi, shuning uchun model
 * «qarz ro'yxati»ni so'ray olmaydi ham.
 */
import { tool } from "ai";
import { z } from "zod";

import {
  PROPOSAL_MAX_DAYS,
  PROPOSAL_NOTE_MAX,
  buildProposal,
  proposalRows,
  type BookingProposal,
  type ProposalEmployee,
} from "./assistant-booking";
import {
  CUSTOMER_SEARCH_LIMIT,
  DEBTOR_LIMIT,
  PAYMENT_SCAN_LIMIT,
  SERVICE_PREVIEW_LIMIT,
  clampDays,
  dayWindow,
  groupDebts,
  sanitizeSearchTerm,
  stockState,
  summarizeAppointments,
  summarizeStock,
  todayKey,
  windowStart,
  type AssistantCapability,
} from "./assistant-tools";
import { buildKpis, buildReport } from "./workspace.server";
import { BOOKED_STATUSES, appointmentEnd } from "./booking";
import { can, type MemberRole } from "./roles";
import type { DbClient } from "./pg-rest.server";

export interface AssistantScope {
  supabase: DbClient;
  businessId: string;
  role: MemberRole | null;
  hidden: Set<string>;
  /**
   * Yozuv qurali faqat odam javobni ko'radigan kanalda ochiladi: "web" va
   * "voice". Telegram botida kartochka yo'q — u yerda yozuv botning o'z
   * dialogidan boradi, shuning uchun bu maydon berilmaydi.
   */
  allowWrite?: "web" | "voice" | undefined;
  /** `propose_appointment` chiqargan taklif shu yig'ig'iga tushadi. */
  capture?: ((proposal: BookingProposal) => void) | undefined;
}

/** Rol + preset bo'limi: agentga qaysi savol toifasi ochiq. */
export function assistantCapabilities(scope: AssistantScope): AssistantCapability[] {
  const caps: AssistantCapability[] = [];
  if (can(scope.role, "finance.view")) caps.push("money");
  const catalogOpen =
    !scope.hidden.has("/dashboard/products") || !scope.hidden.has("/dashboard/inventory");
  if (can(scope.role, "catalog.manage") && catalogOpen) caps.push("stock");
  if (can(scope.role, "appointments.manage") && !scope.hidden.has("/dashboard/appointments")) {
    caps.push("appointments");
    // Yozuv — o'qish bilan bir xil rol, lekin kartochka kanali bo'lgandagina.
    if (scope.allowWrite) caps.push("write");
  }
  if (!scope.hidden.has("/dashboard/customers")) caps.push("customers");
  return caps;
}

const rows = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

/** Ro'yxatdan bitta nom/telefon bo'yicha izlash: aniq moslik bo'lmasa nomzodlar qaytadi. */
type Candidate = { id: string; label: string };
type Match<T> = { row: T } | { error: string } | { candidates: Candidate[] };

interface CustomerHit {
  id: string;
  full_name: string | null;
  phone: string | null;
}
interface ServiceHit {
  id: string;
  name: string;
  price: number | null;
  duration_minutes: number;
}
interface EmployeeHit {
  id: string;
  full_name: string | null;
}

function pickMatch<T extends { id: string }>(
  found: T[],
  term: string,
  labelOf: (row: T) => string,
  noun: string,
): Match<T> {
  if (!found.length) {
    return { error: `${noun} topilmadi: «${term}». Ro'yxatdan boshqasini tanlang.` };
  }
  const only = found[0];
  if (found.length === 1 && only) return { row: only };
  return { candidates: found.map((row) => ({ id: row.id, label: labelOf(row) })) };
}

async function matchCustomer(
  supabase: DbClient,
  businessId: string,
  term: string,
): Promise<Match<CustomerHit>> {
  const clean = sanitizeSearchTerm(term);
  if (clean.length < 2) return { error: "Mijozning ismi yoki telefoni kamida 2 belgi." };
  const { data } = await supabase
    .from("customers")
    .select("id, full_name, phone")
    .eq("business_id", businessId)
    .is("erased_at", null)
    .or(`full_name.ilike.%${clean}%,phone.ilike.%${clean}%`)
    .order("last_interaction_at", { ascending: false })
    .limit(3);
  const found = rows<CustomerHit>(data);
  // Telefon bir xil bo'lsa bu aynan o'z odami — ikki nomzod deb so'ralmaydi.
  const exact = found.filter(
    (row) =>
      row.phone?.replace(/\D/g, "") === clean.replace(/\D/g, "") ||
      row.full_name?.trim().toLowerCase() === clean.toLowerCase(),
  );
  return pickMatch(
    exact.length === 1 ? exact : found,
    clean,
    (row) => `${row.full_name || "Nomlanmagan"}${row.phone ? ` — ${row.phone}` : ""}`,
    "Mijoz",
  );
}

async function matchService(
  supabase: DbClient,
  businessId: string,
  term: string,
): Promise<Match<ServiceHit>> {
  const clean = sanitizeSearchTerm(term);
  if (clean.length < 2) return { error: "Xizmat nomi kamida 2 belgi." };
  const { data } = await supabase
    .from("services")
    .select("id, name, price, duration_minutes")
    .eq("business_id", businessId)
    .eq("is_active", true)
    .ilike("name", `%${clean}%`)
    .order("name", { ascending: true })
    .limit(3);
  const found = rows<ServiceHit>(data);
  const exact = found.filter((row) => row.name.trim().toLowerCase() === clean.toLowerCase());
  return pickMatch(
    exact.length === 1 ? exact : found,
    clean,
    (row) => `${row.name} — ${row.duration_minutes} daqiqa`,
    "Xizmat",
  );
}

async function matchEmployee(
  supabase: DbClient,
  businessId: string,
  term: string,
): Promise<Match<EmployeeHit>> {
  const clean = sanitizeSearchTerm(term);
  if (clean.length < 2) return { error: "Xodim ismi kamida 2 belgi." };
  const { data } = await supabase
    .from("employees")
    .select("id, full_name")
    .eq("business_id", businessId)
    .eq("is_active", true)
    .ilike("full_name", `%${clean}%`)
    .order("full_name", { ascending: true })
    .limit(3);
  const found = rows<EmployeeHit>(data);
  const exact = found.filter((row) => row.full_name?.trim().toLowerCase() === clean.toLowerCase());
  return pickMatch(
    exact.length === 1 ? exact : found,
    clean,
    (row) => row.full_name || "Xodim",
    "Xodim",
  );
}

/** Kartochka chiqishidan oldin bandlik: odam «yozildi» deb o'ylab qolmasin. */
async function slotClash(
  supabase: DbClient,
  businessId: string,
  candidate: { employeeId: string | null; startsAt: string; endsAt: string },
): Promise<string> {
  let query = supabase
    .from("appointments")
    .select("starts_at, service_name, customers:customer_id(full_name)")
    .eq("business_id", businessId)
    .in("status", [...BOOKED_STATUSES])
    .lt("starts_at", candidate.endsAt)
    .gt("ends_at", candidate.startsAt)
    .limit(2);
  query = candidate.employeeId
    ? query.eq("employee_id", candidate.employeeId)
    : query.is("employee_id", null);
  const { data } = await query;
  const clash = (data ?? [])[0] as
    | {
        starts_at: string;
        service_name: string | null;
        customers?: { full_name: string | null } | null;
      }
    | undefined;
  if (!clash) return "";
  const who = clash.customers?.full_name || clash.service_name || "";
  return `Bu vaqtda joy band${who ? ` — ${who}` : ""}. Tasdiqlasangiz yozuv ro'yxatdan o'tmaydi, boshqa vaqt bering.`;
}

async function loadCustomerBrief(client: DbClient, ids: string[]) {
  const map = new Map<string, { full_name: string | null; phone: string | null }>();
  if (!ids.length) return map;
  const { data } = await client
    .from("customers")
    .select("id, full_name, phone")
    .in("id", ids)
    .limit(ids.length);
  for (const row of rows<{ id: string; full_name: string | null; phone: string | null }>(data)) {
    map.set(row.id, { full_name: row.full_name, phone: row.phone });
  }
  return map;
}

export async function buildAssistantTools(scope: AssistantScope) {
  const caps = new Set(assistantCapabilities(scope));
  const money = caps.has("money");
  const stock = caps.has("stock");
  const bookings = caps.has("appointments");
  const customers = caps.has("customers");
  const write = caps.has("write");
  // Xizmatlar bo'limi preset'da o'chirilgan bo'lsa ular haqida son ham berilmaydi.
  const servicesOpen = !scope.hidden.has("/dashboard/services");
  const { supabase, businessId } = scope;
  const today = todayKey();

  return {
    capabilities: [...caps],
    tools: {
      ...(money
        ? {
            today_numbers: tool({
              description:
                "Bugungi kirim, chiqim, sof foyda, yangi buyurtma/mijoz soni va kutilayotgan to'lovlar. «Bugun qancha savdo?» deganda shu qural.",
              inputSchema: z.object({}),
              execute: async () => {
                const kpis = await buildKpis(supabase, businessId);
                return {
                  today,
                  currency: kpis.currency,
                  revenue_today: Math.round(kpis.revenueToday),
                  expenses_today: Math.round(kpis.expenseToday),
                  profit_today: Math.round(kpis.profitToday),
                  new_orders_today: kpis.newOrders,
                  new_customers_today: kpis.newCustomers,
                  pending_payments: {
                    count: kpis.pendingPaymentsCount,
                    amount: Math.round(kpis.pendingPaymentsAmount),
                  },
                  tasks_due: kpis.dueTasks,
                };
              },
            }),
            period_report: tool({
              description:
                "Biror davr uchun daromad, xarajat, foyda, buyurtma soni, o'rtacha chek, kunlar dinamikasi, xodim va mahsulot kesimida. «So'nggi 7 kunda», «shu oyda» kabi savollar uchun.",
              inputSchema: z.object({
                days: z
                  .number()
                  .int()
                  .min(1)
                  .max(366)
                  .describe("Nechta kunlik oyni sanash kerak (1 = bugun)")
                  .optional(),
              }),
              execute: async ({ days }) => {
                const span = clampDays(days, 30);
                const report = await buildReport(
                  supabase,
                  windowStart(span).toISOString(),
                  new Date().toISOString(),
                );
                return {
                  days: span,
                  currency: report.currency,
                  revenue: Math.round(report.kpis.revenue),
                  expenses: Math.round(report.kpis.expenses),
                  profit: Math.round(report.kpis.profit),
                  orders: report.kpis.orders,
                  completed_orders: report.kpis.completedOrders,
                  average_order_value: report.kpis.averageOrderValue,
                  new_customers: report.kpis.newCustomers,
                  pending_payments: Math.round(report.kpis.pendingPayments),
                  last_days: report.days.slice(-14),
                  by_member: report.byMember.slice(0, 8),
                  top_products: report.topProducts,
                  sources: report.bySource.slice(0, 8),
                };
              },
            }),
            debtors: tool({
              description:
                "Qarzdor mijozlar ro'yxati: ism, telefon, qarz summasi va eng eski muddat. «Kimlarning qarzi bor, qancha?» savoli shu yerdan.",
              inputSchema: z.object({
                limit: z
                  .number()
                  .int()
                  .min(1)
                  .max(DEBTOR_LIMIT)
                  .describe("Eng katta qarzdorlardan nechtasi kerak")
                  .optional(),
              }),
              execute: async ({ limit }) => {
                const { data, error } = await supabase
                  .from("payments")
                  .select("id, customer_id, amount, due_date")
                  .eq("business_id", businessId)
                  .eq("status", "pending")
                  .not("customer_id", "is", null)
                  .limit(PAYMENT_SCAN_LIMIT);
                if (error) return { error: error.message };
                const groups = groupDebts(
                  rows<Parameters<typeof groupDebts>[0][number]>(data),
                  today,
                );
                const take = groups.slice(0, clampDays(limit, DEBTOR_LIMIT));
                const names = await loadCustomerBrief(
                  supabase,
                  take.map((g) => g.customerId),
                );
                return {
                  today,
                  debtor_count: groups.length,
                  total_amount: Math.round(groups.reduce((sum, g) => sum + g.amount, 0)),
                  overdue_amount: Math.round(
                    groups.filter((g) => g.overdue).reduce((sum, g) => sum + g.amount, 0),
                  ),
                  list: take.map((g) => ({
                    name: names.get(g.customerId)?.full_name || "Nomlanmagan mijoz",
                    phone: names.get(g.customerId)?.phone || "",
                    amount: Math.round(g.amount),
                    due_date: g.dueDate || "",
                    payments: g.payments,
                    overdue: g.overdue,
                  })),
                };
              },
            }),
          }
        : {}),
      ...(stock
        ? {
            stock_balance: tool({
              description:
                "Ombor qoldig'i: jami dona, ombor qiymati, tugagan va tugayotgan mahsulotlar. «Qoldiq qancha», «nima tugadi» savollari uchun. Mahsulot nomi berilsa — `query`.",
              inputSchema: z.object({
                query: z
                  .string()
                  .max(60)
                  .describe("Faqat shu nomdagi mahsulotlarni qaytarish uchun (ixtiyoriy)")
                  .optional(),
              }),
              execute: async ({ query }) => {
                let builder = supabase
                  .from("products")
                  .select(
                    "name, sku, stock_quantity, reserved_quantity, low_stock_threshold, cost_price, price",
                  )
                  .eq("business_id", businessId)
                  .eq("is_active", true)
                  .eq("is_archived", false)
                  .limit(1000);
                const term = sanitizeSearchTerm(query ?? "");
                if (term) builder = builder.or(`name.ilike.%${term}%,sku.ilike.%${term}%`);
                const { data, error } = await builder;
                if (error) return { error: error.message };
                const list = rows<{
                  name: string;
                  sku: string | null;
                  stock_quantity: number;
                  reserved_quantity: number;
                  low_stock_threshold: number;
                  cost_price: number | null;
                  price: number;
                }>(data);
                const summary = summarizeStock(list);
                return {
                  filtered_by: term || null,
                  ...summary,
                  // Bir mahsulot aniq so'ralsa: holati shu yerda.
                  matched: term
                    ? list.slice(0, 10).map((p) => ({ name: p.name, state: stockState(p) }))
                    : undefined,
                  note: list.length === 1000 ? "1000 ta mahsulotdan sanaldi" : undefined,
                };
              },
            }),
          }
        : {}),
      ...(servicesOpen
        ? {
            /**
             * Xizmatlar — salon/klublik biznesning «mahsuloti». Bu qural bo'lmasa
             * «qancha xizmat turimiz bor?» deganda model ombor quraliga sakrab
             * «ma'lumot yetarli emas» deb yozardi (27.12, ega skrinshoti).
             */
            service_catalog: tool({
              description:
                "Xizmatlar ro'yxati: nechta xizmat turi bor, nomlari, davomiyligi va baholari. «Qancha xizmat turimiz bor?», «qaysi xizmatlar beriladi?» deganda shu qural — ombor qoldig'i uchun emas.",
              inputSchema: z.object({}),
              execute: async () => {
                const [total, list] = await Promise.all([
                  supabase
                    .from("services")
                    .select("id", { count: "exact", head: true })
                    .eq("business_id", businessId)
                    .eq("is_active", true),
                  supabase
                    .from("services")
                    .select("name, price, duration_minutes")
                    .eq("business_id", businessId)
                    .eq("is_active", true)
                    .order("name", { ascending: true })
                    .limit(SERVICE_PREVIEW_LIMIT),
                ]);
                if (total.error) return { error: total.error.message };
                const items = rows<{
                  name: string | null;
                  price: number | null;
                  duration_minutes: number | null;
                }>(list.data);
                return {
                  jami: total.count ?? 0,
                  xizmatlar: items.map((s) => ({
                    nomi: s.name ?? "Nomsiz",
                    daqiqa: s.duration_minutes ?? 0,
                    // Pulga ruxsat bo'lmasa narx umuman chiqmaydi.
                    ...(money ? { narxi: Math.round(s.price ?? 0) } : {}),
                  })),
                };
              },
            }),
          }
        : {}),
      ...(bookings
        ? {
            appointments_on_day: tool({
              description:
                "Biror kundagi qabullar: soat, mijoz, xodim, xizmat va holati. «Bugun qabulga kimlar yozilgan?» savoli uchun. offset_days: 0 bugun, 1 ertaga, -1 kecha.",
              inputSchema: z.object({
                offset_days: z
                  .number()
                  .int()
                  .min(-60)
                  .max(60)
                  .describe("Bugundan necha kun keyin/oldin")
                  .optional(),
              }),
              execute: async ({ offset_days }) => {
                const offset = Math.trunc(Number(offset_days ?? 0)) || 0;
                const { from, to } = dayWindow(offset);
                const { data, error } = await supabase
                  .from("appointments")
                  .select(
                    "starts_at, status, customers(full_name), employees:employee_id(full_name), services(name)",
                  )
                  .eq("business_id", businessId)
                  .gte("starts_at", from)
                  .lt("starts_at", to)
                  .order("starts_at", { ascending: true })
                  .limit(200);
                if (error) return { error: error.message };
                const summary = summarizeAppointments(
                  rows<{
                    starts_at: string;
                    status: string;
                    customers?: { full_name: string | null } | null;
                    employees?: { full_name: string | null } | null;
                    services?: { name: string | null } | null;
                  }>(data).map((row) => ({
                    starts_at: row.starts_at,
                    status: row.status,
                    customer_name: row.customers?.full_name ?? null,
                    employee_name: row.employees?.full_name ?? null,
                    service_name: row.services?.name ?? null,
                  })),
                );
                return { day_offset: offset, window: { from, to }, ...summary };
              },
            }),
          }
        : {}),
      ...(customers
        ? {
            /**
             * «Nechta bemor bor?» — bazaning jami sani. `find_customer` bitta
             * odamni izlaydi, umumiy son chiqarmaydi; shu qural bo'lmaganda model
             * «ma'lumot yetarli emas» deb javob berardi (27.12, ega skrinshoti).
             */
            customer_count: tool({
              description:
                "Mijozlar (bemorlar/o'quvchilar/xaridorlar) bazasining SANI: jami, bugun qo'shilgan, so'nggi 7 va 30 kun. «Bizlarda qancha bemor bor?», «nechta mijozimiz bor?» deganda shu qural chaqiriladi — bitta odamni izlash uchun emas.",
              inputSchema: z.object({}),
              execute: async () => {
                const base = () =>
                  supabase
                    .from("customers")
                    .select("id", { count: "exact", head: true })
                    .eq("business_id", businessId)
                    .is("erased_at", null);
                const [all, fresh, week, month] = await Promise.all([
                  base(),
                  base().gte("created_at", today),
                  base().gte("created_at", windowStart(7).toISOString()),
                  base().gte("created_at", windowStart(30).toISOString()),
                ]);
                const failed = [all, fresh, week, month].find((res) => res.error);
                if (failed?.error) return { error: failed.error.message };
                return {
                  jami: all.count ?? 0,
                  bugun: fresh.count ?? 0,
                  songgi_7_kun: week.count ?? 0,
                  songgi_30_kun: month.count ?? 0,
                };
              },
            }),
            find_customer: tool({
              description:
                "Mijozni ism yoki telefon bo'yicha topish: kontakt, jami xarajati, so'nggi muloqot sanasi. «Ahmatga qancha qarzi bor?» kabi aniq bir odam haqidagi savolda avval shu qural.",
              inputSchema: z.object({ query: z.string().min(1).max(60) }),
              execute: async ({ query }) => {
                const term = sanitizeSearchTerm(query);
                if (term.length < 2) {
                  return { error: "Ism yoki telefon kamida 2 belgi bo'lishi kerak." };
                }
                const { data, error } = await supabase
                  .from("customers")
                  .select(
                    "id, full_name, phone, location, total_orders, total_spent, last_interaction_at",
                  )
                  .eq("business_id", businessId)
                  .is("erased_at", null)
                  .or(`full_name.ilike.%${term}%,phone.ilike.%${term}%`)
                  .order("last_interaction_at", { ascending: false })
                  .limit(CUSTOMER_SEARCH_LIMIT);
                if (error) return { error: error.message };
                const found = rows<{
                  id: string;
                  full_name: string | null;
                  phone: string | null;
                  location: string | null;
                  total_orders: number;
                  total_spent: number;
                  last_interaction_at: string;
                }>(data);
                // Pulga ruxsat bo'lmasa qarz maydoni umuman chiqmaydi: «0» degan
                // yozuv ham son ko'rinadi, holbuki hech qayerda sanalmagan.
                if (!money) return { count: found.length, customers: found };
                if (!found.length) return { count: 0, customers: [] };
                const { data: pending } = await supabase
                  .from("payments")
                  .select("id, customer_id, amount, due_date")
                  .eq("business_id", businessId)
                  .eq("status", "pending")
                  .in(
                    "customer_id",
                    found.map((c) => c.id),
                  )
                  .limit(PAYMENT_SCAN_LIMIT);
                const debts = new Map(
                  groupDebts(rows<Parameters<typeof groupDebts>[0][number]>(pending), today).map(
                    (g) => [g.customerId, g],
                  ),
                );
                return {
                  count: found.length,
                  customers: found.map((c) => ({
                    ...c,
                    debt: Math.round(debts.get(c.id)?.amount ?? 0),
                    debt_due_date: debts.get(c.id)?.dueDate ?? "",
                  })),
                };
              },
            }),
          }
        : {}),
      ...(write
        ? {
            propose_appointment: tool({
              description:
                "Qabulga yozish TAKLIFINI kartochkaga chiqaradi — bazaga hech narsa yozilmaydi. Foydalanuvchi «Tasdiqlash» tugmasini bosgandagina qabul yoziladi. «Manabu odamni ertaga 15:00 ga qabulga yoz» deganda shu quralni chaqiring.",
              inputSchema: z.object({
                customer: z.string().min(2).max(60).describe("Mijoz ismi yoki telefon raqami"),
                service: z.string().min(2).max(60).describe("Xizmat nomi"),
                employee: z
                  .string()
                  .max(60)
                  .describe("Xodim ismi — bo'lmasa qabulxona keyin biriktiradi")
                  .optional(),
                date: z
                  .string()
                  .regex(/^\d{4}-\d{2}-\d{2}$/)
                  .describe("YYYY-MM-DD; offset_days berilsa shu o'rinadi")
                  .optional(),
                offset_days: z
                  .number()
                  .int()
                  .min(0)
                  .max(PROPOSAL_MAX_DAYS)
                  .describe("0 bugun, 1 ertaga, 2 ertadan keyin")
                  .optional(),
                time: z.string().min(3).max(8).describe("«15:00» kabi, 24 soatlik format"),
                duration_minutes: z
                  .number()
                  .int()
                  .positive()
                  .max(1440)
                  .describe("Bo'lmasa xizmatning o'z davomiyligi olinadi")
                  .optional(),
                note: z.string().max(PROPOSAL_NOTE_MAX).optional(),
              }),
              execute: async (input) => {
                // Yig'ig'i bo'lmasa kartochka qayerga chiqishi noma'lum — taklifni
                // umuman bermaymiz: model «yozdim» deb aytib qo'ymasligi kerak.
                if (!scope.capture) {
                  return {
                    ok: false,
                    message: "Kartochka kanali yopiq — yozuv taklifi berilmaydi.",
                  };
                }
                const customer = await matchCustomer(supabase, businessId, input.customer);
                if (!("row" in customer)) return { ok: false, ...customer };
                const service = await matchService(supabase, businessId, input.service);
                if (!("row" in service)) return { ok: false, ...service };

                let employee: ProposalEmployee | null = null;
                if (input.employee) {
                  const found = await matchEmployee(supabase, businessId, input.employee);
                  if (!("row" in found)) return { ok: false, ...found };
                  employee = { id: found.row.id, name: found.row.full_name || "Xodim" };
                }

                const built = buildProposal({
                  draft: {
                    date: input.date,
                    offsetDays: input.offset_days,
                    time: input.time,
                    durationMinutes: input.duration_minutes,
                    note: input.note,
                  },
                  today,
                  customer: {
                    id: customer.row.id,
                    name: customer.row.full_name || "Nomlanmagan mijoz",
                    phone: customer.row.phone,
                  },
                  service: {
                    id: service.row.id,
                    name: service.row.name,
                    durationMinutes: Number(service.row.duration_minutes) || 30,
                    price: service.row.price === null ? null : Number(service.row.price),
                  },
                  employee,
                  source: scope.allowWrite ?? "web",
                });
                if ("error" in built) return { ok: false, message: built.error };

                const proposal = built.proposal;
                const clash = await slotClash(supabase, businessId, {
                  employeeId: employee?.id ?? null,
                  startsAt: proposal.startsAt,
                  endsAt: appointmentEnd(proposal.startsAt, proposal.durationMinutes),
                });
                if (clash) proposal.warnings.push(clash);
                scope.capture(proposal);

                return {
                  ok: true,
                  status: "proposal_ready",
                  card: proposalRows(proposal),
                  warnings: proposal.warnings,
                  instruction:
                    "Kartochka foydalanuvchiga ko'rsatildi, bazaga hali yozilmadi. Javobda «kartochka tayyor — Tasdiqlashni bosing» deb yozing; «yozib qo'ydim» demang.",
                };
              },
            }),
          }
        : {}),
    },
  };
}
