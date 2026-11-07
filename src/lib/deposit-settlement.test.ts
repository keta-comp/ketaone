// @ts-nocheck
import { describe, expect, test } from "bun:test";

import { recordDepositPayment } from "./deposit-settlement.server";

const BUSINESS = "11111111-1111-4111-8111-111111111111";
const APPOINTMENT = "22222222-2222-4222-8222-222222222222";
const OTHER = "55555555-5555-4555-8555-555555555555";
const CUSTOMER = "33333333-3333-4333-8333-333333333333";
const ACTOR = "44444444-4444-4444-8444-444444444444";

function pendingRow(overrides = {}) {
  return {
    id: APPOINTMENT,
    business_id: BUSINESS,
    customer_id: CUSTOMER,
    service_name: "Soch olish",
    deposit_amount: 20_000,
    deposit_paid_at: null,
    deposit_paid_amount: null,
    deposit_method: "",
    deposit_refunded_at: null,
    ...overrides,
  };
}

/**
 * So'rovni eslab javob beradigan mijoz: filtrlar haqiqiy qator ustida ishlaydi,
 * shunda «band qilish» (claim) sharti ham sinovdan o'tadi — `UPDATE ... RETURNING`
 * kabi o'zgartirishdan OLDINGI qatorlar qaytadi.
 */
function fakeDb(rows, options = {}) {
  const appointments = rows.map((row) => ({ ...row }));
  const payments = [];
  const calls = [];

  const builder = (table) => {
    const filters = [];
    let mutation = null;
    const matched = () =>
      appointments.filter((row) => filters.every(([column, value]) => row[column] === value));

    const run = async () => {
      if (table === "payments") {
        calls.push({ table, insert: mutation.values });
        if (options.failLedger) return { data: null, error: { message: "daftar yozib bo'lmadi" } };
        payments.push(mutation.values);
        return { data: payments, error: null };
      }
      if (mutation?.kind === "update") {
        calls.push({ table, update: mutation.values });
        const hit = matched();
        hit.forEach((row) => Object.assign(row, mutation.values));
        return { data: hit, error: null };
      }
      calls.push({ table, select: true });
      return { data: matched(), error: null };
    };

    const api = {
      select: () => api,
      eq: (column, value) => (filters.push([column, value]), api),
      is: (column, value) => (filters.push([column, value]), api),
      not: () => api,
      insert: (values) => ((mutation = { kind: "insert", values }), Promise.resolve(run())),
      update: (values) => ((mutation = { kind: "update", values }), api),
      maybeSingle: async () => {
        const result = await run();
        return { data: result.data?.[0] ?? null, error: result.error };
      },
      then: (resolve, reject) => run().then(resolve, reject),
    };
    return api;
  };

  return { calls, payments, appointments, from: (table) => builder(table) };
}

const input = (client, extra = {}) => ({
  client,
  businessId: BUSINESS,
  appointmentId: APPOINTMENT,
  method: "transfer",
  actorUserId: ACTOR,
  ...extra,
});

describe("avansni To'lovlar daftariga yozish", () => {
  test("kutilayotgan avans: holat band qilinadi, kirim yoziladi", async () => {
    const db = fakeDb([pendingRow()]);
    const result = await recordDepositPayment(input(db));

    expect(result).toMatchObject({ status: "recorded", amount: 20_000, note: "Depozit · Soch olish" });
    const row = db.appointments[0];
    expect(row.deposit_paid_at).toBeTruthy();
    expect(row.deposit_paid_amount).toBe(20_000);
    expect(row.deposit_method).toBe("transfer");
    expect(db.payments).toHaveLength(1);
    expect(db.payments[0]).toMatchObject({
      business_id: BUSINESS,
      customer_id: CUSTOMER,
      appointment_id: APPOINTMENT,
      amount: 20_000,
      method: "transfer",
      status: "paid",
      created_by: ACTOR,
    });
  });

  test("band qilish `payments` yozuvidan oldin bo'ladi", async () => {
    const db = fakeDb([pendingRow()]);
    await recordDepositPayment(input(db));
    expect(db.calls.map((call) => (call.insert ? "insert" : call.update ? "update" : "select"))).toEqual([
      "select",
      "update",
      "insert",
    ]);
  });

  test("mijoz kamroq yubordi — talab qilingan summa emas, o'sha pul yoziladi", async () => {
    const db = fakeDb([pendingRow()]);
    const result = await recordDepositPayment(input(db, { amount: 15_000 }));
    expect(result.amount).toBe(15_000);
    expect(db.payments[0].amount).toBe(15_000);
    expect(db.appointments[0].deposit_paid_amount).toBe(15_000);
  });

  test("allaqachon qabul qilingan — ikkinchi kirim paydo bo'lmaydi", async () => {
    const db = fakeDb([pendingRow({ deposit_paid_at: "2026-11-07T09:00:00Z", deposit_paid_amount: 20_000 })]);
    expect((await recordDepositPayment(input(db))).status).toBe("already-paid");
    expect(db.payments).toHaveLength(0);
  });

  test("ikki tasdiq: birinchisi yozadi, ikkinchisi faqat holatni ko'radi", async () => {
    const db = fakeDb([pendingRow()]);
    expect((await recordDepositPayment(input(db))).status).toBe("recorded");
    expect((await recordDepositPayment(input(db))).status).toBe("already-paid");
    expect(db.payments).toHaveLength(1);
  });

  test("avans so'ralmagan bron — hech qanday yozuv bo'lmaydi", async () => {
    const db = fakeDb([pendingRow({ deposit_amount: 0 })]);
    expect((await recordDepositPayment(input(db))).status).toBe("no-deposit");
    expect(db.calls).toHaveLength(1);
  });

  test("boshqa biznesning broni — topilmaydi va yozilmaydi", async () => {
    const db = fakeDb([pendingRow()]);
    expect((await recordDepositPayment(input(db, { appointmentId: OTHER }))).status).toBe("missing");
    expect(db.payments).toHaveLength(0);
  });

  test("qaytarilgan avans bir bosishda qabul qilingan bo'lib yozilmaydi", async () => {
    const db = fakeDb([pendingRow({ deposit_refunded_at: "2026-11-07T10:00:00Z" })]);
    expect((await recordDepositPayment(input(db))).status).toBe("race-lost");
    expect(db.payments).toHaveLength(0);
  });

  test("daftar yozilmasa, band qilingan holat orqaga qaytariladi", async () => {
    const db = fakeDb([pendingRow()], { failLedger: true });
    await expect(recordDepositPayment(input(db))).rejects.toThrow("daftar yozib bo'lmadi");
    const row = db.appointments[0];
    expect(row.deposit_paid_at).toBeNull();
    expect(row.deposit_paid_amount).toBeNull();
    expect(row.deposit_method).toBe("");
  });
});
