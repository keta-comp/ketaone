// Browser-safe order lifecycle rules. The dashboard offers exactly the transitions the
// server accepts, so a status a user can click is always a status the database will write.
import { ORDER_STATUSES, statusLabel, type OrderStatus, type PaymentStatus } from "./types";

/** Stages that consume stock, in workflow order. `cancelled` sits outside the ladder. */
const RANK: Record<Exclude<OrderStatus, "cancelled">, number> = {
  new: 0,
  confirming: 1,
  confirmed: 2,
  preparing: 3,
  delivered: 4,
};

/** Entering any of these stages reserves goods in the warehouse. */
export const STOCK_APPLY_STATUSES: readonly OrderStatus[] = ["confirmed", "preparing", "delivered"];

export function orderRank(status: OrderStatus): number | null {
  return status === "cancelled" ? null : RANK[status];
}

/**
 * Forward jumps are welcome (a walk-in sale goes `new` → `delivered` in one click), going
 * back is limited to a single step so a mis-click is correctable but history is not
 * rewritten wholesale, and `delivered` is final. `cancelled` is reachable from anywhere —
 * it is the return path — and a cancelled order reopens only to `new`.
 */
export function canMoveOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true;
  if (to === "cancelled") return true;
  if (from === "cancelled") return to === "new";
  const before = orderRank(from);
  const after = orderRank(to);
  if (before === null || after === null) return false;
  if (after > before) return true;
  return after === before - 1 && from !== "delivered";
}

/** Holatdan tashqari tanlash mumkin bo‘lgan keyingi holatlar (joriy qiymat alohida ko‘rsatiladi). */
export function allowedNextStatuses(from: OrderStatus): OrderStatus[] {
  return ORDER_STATUSES.filter((next) => next !== from && canMoveOrderStatus(from, next));
}

export function orderStatusDenied(from: OrderStatus, to: OrderStatus): string {
  return `Buyurtma holatini «${statusLabel(from)}»dan «${statusLabel(to)}»ga o‘tkazib bo‘lmaydi — ruxsat etilgan holatni tanlang.`;
}

/** Stock is released when an order leaves the fulfilled ladder for good. */
export function stockShouldApply(to: OrderStatus, applied: boolean): boolean {
  return !applied && STOCK_APPLY_STATUSES.includes(to);
}

export function stockShouldRevert(to: OrderStatus, applied: boolean): boolean {
  return to === "cancelled" && applied === true;
}

export type MoneyRow = { amount: number | string | null; status: string };

/** Money collected for an order: `refunded` rows are excluded because they went back out. */
export function collectedForOrder(rows: readonly MoneyRow[]): number {
  return round2(
    rows
      .filter((row) => row.status === "paid" || row.status === "partial")
      .reduce((total, row) => total + Number(row.amount ?? 0), 0),
  );
}

export function refundedForOrder(rows: readonly MoneyRow[]): number {
  return round2(
    rows
      .filter((row) => row.status === "refunded")
      .reduce((total, row) => total + Number(row.amount ?? 0), 0),
  );
}

/**
 * Order payment state derived from the recorded money, never typed by hand. A `refunded`
 * row is money that came in and went back out, so it no longer sits in `collected`: the
 * held sum alone is compared with the total, and an order whose whole sum went back
 * reads `refunded` rather than `unpaid`.
 */
export function orderPaymentStatus(collected: number, refunded: number, total: number): PaymentStatus {
  const held = round2(collected);
  if (held <= 0) return refunded > 0 ? "refunded" : "unpaid";
  if (held >= total) return "paid";
  return "partial";
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** What the customer still owes the shop for an open (non-cancelled) order. */
export function orderDebt(total: number, collected: number): number {
  return Math.max(0, round2(Number(total ?? 0) - collected));
}
