import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { withAssigneeNames } from "./assignee.server";
import { compact } from "./compact";
import { requirePermission } from "./guards.server";
import {
  canMoveOrderStatus,
  orderStatusDenied,
  round2,
  stockShouldApply,
  stockShouldRevert,
} from "./order-flow";
import { requireSection } from "./section-guards.server";
import type { OrderStatus } from "./types";

/**
 * Ikki marta bosilgan «Saqlash» ikki xaridorni yaratmasligi uchun: bir xil mijozning shu
 * summadagi «new» buyurtmasi shu oynadan beri saqlangan bo‘lsa, yangisini ochmaymiz —
 * mavjud yozuv qaytadi. Oyna ataylab qisqa: haqiqiy takroriy xaridni yashirmasligi kerak.
 */
const DUPLICATE_WINDOW_MS = 20_000;

const ORDER_STATUSES_ENUM = ["new", "confirming", "confirmed", "preparing", "delivered", "cancelled"] as const;

export const listOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        status: z.string().optional(),
        search: z.string().optional(),
        customerId: z.string().optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    let query = context.supabase
      .from("orders")
      .select(
        "*, customers(id, full_name, telegram_username), order_items(id, product_name, quantity, unit_price, line_total), payments(id, amount, status)",
      )
      .order("created_at", { ascending: false })
      .limit(300);
    if (data.status && data.status !== "all") query = query.eq("status", data.status as never);
    if (data.customerId) query = query.eq("customer_id", data.customerId);
    if (data.search) query = query.ilike("order_number", `%${data.search}%`);
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return withAssigneeNames(context.supabase, rows ?? []);
  });

export const updateOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string(),
        status: z.enum(ORDER_STATUSES_ENUM).optional(),
        payment_status: z.enum(["unpaid", "partial", "paid", "refunded"]).optional(),
        assigned_member_id: z.string().nullable().optional(),
        delivery_address: z.string().optional(),
        phone: z.string().optional(),
        notes: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(
      context.supabase,
      "sales.manage",
      "Buyurtmani faqat savdo bilan shug‘ullanadigan xodim o‘zgartiradi.",
    );
    const { id, ...patch } = data;
    const { data: current, error: readError } = await context.supabase
      .from("orders")
      .select("id, status, stock_applied, total")
      .eq("id", id)
      .eq("business_id", businessId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!current) throw new Error("Buyurtma topilmadi — sahifani yangilab, qayta urinib ko‘ring.");
    const from = current.status as OrderStatus;
    if (patch.status && !canMoveOrderStatus(from, patch.status)) {
      throw new Error(orderStatusDenied(from, patch.status));
    }

    // Inventory is applied exactly once, transactionally, inside the database.
    if (patch.status && stockShouldApply(patch.status, current.stock_applied)) {
      const { error } = await context.supabase.rpc("apply_order_stock", {
        _order_id: id,
        _actor: context.userId,
      });
      if (error) throw new Error(error.message);
    }
    if (patch.status && stockShouldRevert(patch.status, current.stock_applied)) {
      const { error } = await context.supabase.rpc("revert_order_stock", {
        _order_id: id,
        _actor: context.userId,
      });
      if (error) throw new Error(error.message);
    }

    // Bekor qilish omborni qaytaradi, ammo pulni qaytarish — inson amali: to‘langan
    // summa «qaytarilishi kerak» holatida qoladi va `refundOrderPayments` bilan yopiladi.

    const { error } = await context.supabase
      .from("orders")
      .update(compact(patch) as never)
      .eq("id", id)
      .eq("business_id", businessId);
    if (error) throw new Error(error.message);
    return { ok: true as const, status: patch.status ?? from };
  });

export const createOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        customer_id: z.string(),
        phone: z.string().optional(),
        delivery_address: z.string().optional(),
        notes: z.string().optional(),
        discount: z.number().min(0, "Chegirma manfiy bo‘lmaydi.").optional(),
        items: z
          .array(z.object({ product_id: z.string(), quantity: z.number().int().positive() }))
          .min(1),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(
      context.supabase,
      "sales.manage",
      "Buyurtmani faqat savdo bilan shug‘ullanadigan xodim ochadi.",
    );
    await requireSection(context.supabase, "/dashboard/orders");
    const { data: ownCustomer, error: customerError } = await context.supabase
      .from("customers")
      .select("id")
      .eq("business_id", businessId)
      .eq("id", data.customer_id)
      .maybeSingle();
    if (customerError) throw new Error(customerError.message);
    if (!ownCustomer) throw new Error("Mijoz topilmadi.");

    // Bitta mahsulot ikki qator bo‘lib yozilsa, ombor ikki marta yechiladi — bir xil
    // mahsulot sonlarini boshidan birlashtiramiz.
    const quantities = new Map<string, number>();
    for (const item of data.items) {
      quantities.set(item.product_id, (quantities.get(item.product_id) ?? 0) + item.quantity);
    }

    const { data: products, error: productError } = await context.supabase
      .from("products")
      .select("id, name, sku, price")
      .eq("business_id", businessId)
      .in(
        "id",
        [...quantities.keys()],
      );
    if (productError) throw new Error(productError.message);

    const lines = [...quantities.entries()].map(([productId, quantity]) => {
      const product = products?.find((p) => p.id === productId);
      if (!product) throw new Error("Mahsulot topilmadi — ro'yxatdan qayta tanlang.");
      return {
        product_id: product.id,
        product_name: product.name,
        sku: product.sku,
        quantity,
        unit_price: Number(product.price),
        line_total: round2(Number(product.price) * quantity),
      };
    });
    const gross = round2(lines.reduce((sum, l) => sum + l.line_total, 0));
    const discount = round2(Math.min(Number(data.discount ?? 0), gross));
    const total = round2(gross - discount);

    const { data: twin, error: twinError } = await context.supabase
      .from("orders")
      .select("id, order_number")
      .eq("business_id", businessId)
      .eq("customer_id", data.customer_id)
      .eq("status", "new")
      .eq("total", total)
      .gte("created_at", new Date(Date.now() - DUPLICATE_WINDOW_MS).toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (twinError) throw new Error(twinError.message);
    if (twin) return { ...twin, deduplicated: true as const };

    const { data: order, error } = await context.supabase
      .from("orders")
      .insert({
        customer_id: data.customer_id,
        phone: data.phone ?? null,
        delivery_address: data.delivery_address ?? null,
        notes: data.notes ?? null,
        discount,
        total,
      })
      .select("id, order_number")
      .single();
    if (error) throw new Error(error.message);

    const { error: itemError } = await context.supabase
      .from("order_items")
      .insert(lines.map((l) => ({ ...l, order_id: order.id, business_id: businessId })));
    if (itemError) throw new Error(itemError.message);
    return { ...order, deduplicated: false as const };
  });
