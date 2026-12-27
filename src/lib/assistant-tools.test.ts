// @ts-nocheck
import { describe, expect, test } from "bun:test";

import {
  DEBTOR_LIMIT,
  asksMoney,
  asksOtherPeriod,
  MAX_PERIOD_DAYS,
  NO_DATA_ANSWER,
  appointmentTime,
  buildAssistantRules,
  clampDays,
  dayWindow,
  groupDebts,
  sanitizeSearchTerm,
  stockState,
  summarizeAppointments,
  summarizeStock,
  todayKey,
  windowStart,
} from "./assistant-tools";

const NOW = new Date("2026-12-26T09:30:00.000Z");

describe("davr hisob-kitobi", () => {
  test("clampDays: 0 va manfiy son fallback'ga, chekkadan oshgani qirqiladi", () => {
    expect(clampDays(undefined, 30)).toBe(30);
    expect(clampDays(0, 30)).toBe(30);
    expect(clampDays(-5, 30)).toBe(30);
    expect(clampDays("abc", 30)).toBe(30);
    expect(clampDays("7", 30)).toBe(7);
    expect(clampDays(100000, 30)).toBe(MAX_PERIOD_DAYS);
  });

  test("windowStart(1) bugungi yarim tun, windowStart(7) olti kun oldin", () => {
    expect(windowStart(1, NOW).toISOString()).toBe("2026-12-26T00:00:00.000Z");
    expect(windowStart(7, NOW).toISOString()).toBe("2026-12-20T00:00:00.000Z");
    // Model 0 kun so'rasa — bir kunlik oyna, bo'sh so'rov emas.
    expect(windowStart(0, NOW).toISOString()).toBe("2026-12-26T00:00:00.000Z");
  });

  test("dayWindow: ertaga, bugun va kecha — 24 soatlik oynalar tutash", () => {
    const today = dayWindow(0, NOW);
    const tomorrow = dayWindow(1, NOW);
    const yesterday = dayWindow(-1, NOW);
    expect(today).toEqual({ from: "2026-12-26T00:00:00.000Z", to: "2026-12-27T00:00:00.000Z" });
    expect(new Date(tomorrow.from).getTime() - new Date(today.from).getTime()).toBe(86_400_000);
    expect(new Date(today.from).getTime() - new Date(yesterday.from).getTime()).toBe(86_400_000);
  });

  test("todayKey biznes zonasida sana qaytaradi (YYYY-MM-DD)", () => {
    expect(todayKey(NOW)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("qarz mijoz bo'yicha bitta qatorga yig'iladi", () => {
  const rows = [
    { id: "p1", customer_id: "c1", amount: "150000", due_date: "2026-12-10" },
    { id: "p2", customer_id: "c1", amount: 50000, due_date: "2026-11-05" },
    { id: "p3", customer_id: "c2", amount: 100000, due_date: "2027-01-20" },
    { id: "p4", customer_id: "c3", amount: 90000, due_date: null },
    // Mijozga bog'lanmagan to'lov qarz ro'yxatiga kirmaydi.
    { id: "p5", customer_id: null, amount: 999999, due_date: "2026-01-01" },
  ];

  test("bir mijozning bir nechta qarzi yig'iladi, eng eski muddat qoladi", () => {
    const groups = groupDebts(rows, "2026-12-26");
    const first = groups.find((g) => g.customerId === "c1");
    expect(first?.amount).toBe(200000);
    expect(first?.dueDate).toBe("2026-11-05");
    expect(first?.payments).toBe(2);
    expect(groups.map((g) => g.amount)).toEqual([200000, 100000, 90000]);
    expect(groups.some((g) => g.customerId === "c9")).toBe(false);
  });

  test("muddati ko'rsatilmagan to'lov qarzdor hisoblanadi (sanalmay qolmasligi uchun)", () => {
    const groups = groupDebts(rows, "2026-12-26");
    const noDue = groups.find((g) => g.customerId === "c3");
    expect(noDue?.overdue).toBe(true);
    expect(noDue?.dueDate).toBe("");
  });

  test("muddati kelgusi to'lov — qarz, lekin muddati o'tmagan", () => {
    const groups = groupDebts(rows, "2026-12-26");
    expect(groups.find((g) => g.customerId === "c2")?.overdue).toBe(false);
  });

  test("summalar xatolikdan himoyalangan: NaN 0 bo'ladi", () => {
    const groups = groupDebts([{ id: "x", customer_id: "c1", amount: "abc", due_date: null }]);
    expect(groups[0].amount).toBe(0);
  });

  test("DEBTOR_LIMIT ro'yxatdan tashqariga chiqmaydi", () => {
    const many = Array.from({ length: DEBTOR_LIMIT + 10 }, (_, i) => ({
      id: `p${i}`,
      customer_id: `c${i}`,
      amount: i + 1,
      due_date: "2026-12-01",
    }));
    expect(groupDebts(many, "2026-12-26")).toHaveLength(DEBTOR_LIMIT + 10);
  });
});

describe("ombor qoldig'i", () => {
  const product = (over = {}) => ({
    name: "Mahsulot",
    sku: "A-1",
    stock_quantity: 10,
    reserved_quantity: 2,
    low_stock_threshold: 5,
    cost_price: 1000,
    price: 1500,
    ...over,
  });

  test("band qism ayiriladi: 10-2=8 — chegaradan yuqori", () => {
    expect(stockState(product())).toBe("ok");
    expect(stockState(product({ stock_quantity: 7 }))).toBe("low");
    expect(stockState(product({ reserved_quantity: 10 }))).toBe("out");
  });

  test("qiymati o'z narxidan, o'z narxi bo'lmasa sotish narxidan sanaladi", () => {
    const summary = summarizeStock([
      product({ stock_quantity: 10, reserved_quantity: 0, cost_price: 1000 }),
      product({ name: "B", sku: "B-1", stock_quantity: 4, reserved_quantity: 0, cost_price: null }),
    ]);
    expect(summary.units).toBe(14);
    expect(summary.value).toBe(10 * 1000 + 4 * 1500);
    expect(summary.tracked).toBe(2);
  });

  test("manfiy qoldiq dona yig'indisiga tushmaydi, tugaganlar ro'yxatiga tushadi", () => {
    const summary = summarizeStock([
      product({ name: "C", stock_quantity: 1, reserved_quantity: 9 }),
    ]);
    expect(summary.units).toBe(0);
    expect(summary.outOfStock.map((p) => p.name)).toEqual(["C"]);
    expect(summary.lowStock).toEqual([]);
  });

  test("bo'sh ombor — 0, «ma'lumot yo'q» emas", () => {
    expect(summarizeStock([])).toMatchObject({ tracked: 0, units: 0, value: 0 });
  });
});

describe("qabullar", () => {
  test("vaqt biznes zonasida, holatlar sanaladi", () => {
    const summary = summarizeAppointments([
      {
        starts_at: "2026-12-26T05:30:00.000Z",
        status: "new",
        customer_name: "Aziz",
        employee_name: "Dilnoza",
        service_name: "Tozalash",
      },
      {
        starts_at: "2026-12-26T07:00:00.000Z",
        status: "confirmed",
        customer_name: null,
        employee_name: null,
        service_name: null,
      },
      {
        starts_at: "2026-12-26T09:15:00.000Z",
        status: "new",
        customer_name: "Sardor",
        employee_name: "Umid",
        service_name: "Plomba",
      },
    ]);
    expect(summary.total).toBe(3);
    expect(summary.byStatus).toEqual({ new: 2, confirmed: 1 });
    // Toshkent vaqti = UTC+5
    expect(summary.list[0].time).toBe(appointmentTime("2026-12-26T05:30:00.000Z"));
    expect(Number(summary.list[0].time.slice(0, 2))).toBe(10);
    expect(summary.list[1].customer).toBe("");
  });

  test("sanash bo'sh ro'yxatda nol — model «0 ta qabul» deb javob bera oladi", () => {
    expect(summarizeAppointments([])).toEqual({ total: 0, byStatus: {}, list: [] });
  });
});

describe("qidiruv iborasi", () => {
  test("PostgREST `or()` sintaksisini buzadigan belgilar tushirib qoldiriladi", () => {
    expect(sanitizeSearchTerm("Aziz, (A)")).toBe("Aziz   A");
    expect(sanitizeSearchTerm("90*123%456")).toBe("90 123 456");
    expect(sanitizeSearchTerm("   ")).toBe("");
    expect(sanitizeSearchTerm('a" or 1=1--,(b)')).not.toMatch(/[,(*)%]/);
  });

  test("60 belgidan uzoq ibor qirqiladi", () => {
    expect(sanitizeSearchTerm("a".repeat(120))).toHaveLength(60);
  });
});

describe("javob qoidalari", () => {
  test("«ma'lumot yo'q» jumlasi bilan bir xil matn qatorda qoladi", () => {
    expect(NO_DATA_ANSWER).toBe("Bu ma'lumotni aniqlash uchun yetarli ma'lumot mavjud emas.");
    const rules = buildAssistantRules({ currency: "UZS", today: "2026-12-26", capabilities: [] });
    expect(rules).toContain(NO_DATA_ANSWER);
    expect(rules).toContain("Hech qachon taxminiy yoki uydirma raqam bermang.");
  });

  test("ruxsat ro'yxati rol bilan cheklanadi, bo'sh ro'yxatda «faqat umumiy savollar»", () => {
    const money = buildAssistantRules({
      currency: "UZS",
      today: "2026-12-26",
      capabilities: ["money"],
    });
    expect(money).toContain("pul, daromad, xarajat, foyda, to'lov va qarz");
    expect(money).not.toContain("ombor qoldig'i");
    expect(
      buildAssistantRules({ currency: "UZS", today: "2026-12-26", capabilities: [] }),
    ).toContain("faqat umumiy savollar");
  });

  test("mijoz bo'limi ochiq bo'lsa ularni sanash ham ruxsat etiladi", () => {
    // «Qancha bemor bor?» savolida model quralga chiqa olmasa «ma'lumot yo'q»
    // deb yozardi — ruxsat ro'yxatida sanash ochiq ko'rinishi shart.
    const rules = buildAssistantRules({
      currency: "UZS",
      today: "2026-12-26",
      capabilities: ["customers"],
    });
    expect(rules).toContain("mijozlar (bemorlar) soni");
    expect(rules).not.toContain("pul, daromad");
  });

  test("sana va valyuta promptga kiradi — model «bugun»ni o'zi ixtiyoriga tanlamaydi", () => {
    const rules = buildAssistantRules({
      currency: "USD",
      today: "2026-12-26",
      capabilities: ["money", "stock", "appointments", "customers"],
    });
    expect(rules).toContain("Bugungi sana: 2026-12-26");
    expect(rules).toContain("Pul birligi: USD");
    // Model «USZ» kabi buzilgan qisqartma yozib, birlikni almashtirmasin.
    expect(rules).toContain("qisqartma yozib, uni buzma");
  });
});

describe("pul savoli matn ajratiladi", () => {
  test("bugungi pul so'zlari sanokni qo'zgatadi", () => {
    for (const text of [
      "bugungi savdo qancha",
      "tushum qancha bo'ldi",
      "kimlarning qarzi bor",
      "qarzdorlar ro'yxati",
      "menga hisobot yubor",
      "qancha to'lov kutilmoqda",
      "сколько денег заработали",
      "sawda qansha bolǵan",
      "búgin qansha túsim boldi",
      "neshe qarız bar",
    ])
      expect(asksMoney(text), text).toBe(true);
  });

  test("ombor, qabul va qidiruv savollari pul sanog'ini talab qilmaydi", () => {
    for (const text of [
      "omborda qoldiq qancha",
      "nima tugadi",
      "bugungi qabullar",
      "Azizani top",
      "salom",
    ])
      expect(asksMoney(text), text).toBe(false);
  });
});

describe("boshqa davr so'rovi", () => {
  /**
   * Bugungi sanok hafta/oy so'rovida behuda sanaladi (3,6 soniya) va javobga
   * begona sonlarni aralashtiradi — shuning uchun davr belgisi Aniqlanishi kerak.
   */
  test("davr so'zchalari taniladi", () => {
    for (const text of [
      "menga telegramnan butin haftalik hisobot yubor",
      "o'tgan oy daromadi qancha",
      "hafta davomida savdo qancha",
      "yil yakunida foyda qancha",
      "oy bo'yi tushum qancha",
      "сколько за неделю выручки",
      "этот месяц qancha",
    ])
      expect(asksOtherPeriod(text), text).toBe(true);
  });

  /**
   * «qoyil», «to'yilgan» — «oy» va «yil» qism holda kirgan so'zlar; ular davr
   * emas. «bugun» esa aynan shu sanokni so'rash.
   */
  test("bugungi va davrsiz savollar sanokni saqlab qoladi", () => {
    for (const text of [
      "bugungi savdo qancha",
      "kimlarning qarzi bor",
      "qancha to'lov kutilmoqda",
      "qoyil mijoz bormi",
      "to'yilgan miqdor qancha",
      "omborda qoldiq qancha",
    ])
      expect(asksOtherPeriod(text), text).toBe(false);
  });
});
