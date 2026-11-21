// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { expect, test, describe } from "bun:test";

import {
  LEGAL_WINDOW,
  MAX_ATTEMPTS,
  RETRY_LADDER_MINUTES,
  SMS_PRICE_PER_PART_UZS,
  attemptTime,
  buildCallScript,
  buildMessage,
  buildSmsMessage,
  callablePhone,
  callWindowAllowed,
  costUsdFor,
  dedupKeyFor,
  detectHumanRequest,
  detectOptOut,
  hasCallConsent,
  hasCyrillic,
  localKey,
  minutesInTimeZone,
  minutesOf,
  planCampaignCalls,
  smsCostUzs,
  smsPartCount,
  sumUzsLabel,
  windowWithinLegalHours,
} from "./ai-operator";

const TZ = "Asia/Tashkent";

/** Soat mintaqasida aniq laHza: 2026-11-21 soat 12:00 (Toshkent). */
function at(hour: number, minute = 0): Date {
  // Toshkent = UTC+5, shuning uchun 12:00 mahalliy → 07:00 UTC.
  return new Date(Date.UTC(2026, 10, 21, hour - 5, minute, 0));
}

const CAMPAIGN = {
  kind: "debt",
  language: "uz",
  window_start: LEGAL_WINDOW.start,
  window_end: LEGAL_WINDOW.end,
  lead_minutes: 120,
  days_inactive: 60,
  max_calls_per_day: 3,
};

describe("ish derazasi — PQ-265 09:00–18:00", () => {
  test("HH:MM to'g'ri o'qiladi, noto'g'ri format rad etiladi", () => {
    expect(minutesOf("09:00")).toBe(540);
    expect(minutesOf("18:00")).toBe(1080);
    expect(minutesOf("9:00")).toBe(null);
    expect(minutesOf("24:00")).toBe(null);
    expect(minutesOf("")).toBe(null);
  });

  test("mahalliy vaqt hisobga olinadi, UTC emas", () => {
    expect(minutesInTimeZone(at(9, 0), TZ)).toBe(540);
    expect(minutesInTimeZone(at(18, 0), TZ)).toBe(1080);
  });

  test("deraza qonun chegarasidan chiqsa bo'lmaydi", () => {
    expect(windowWithinLegalHours("09:00", "18:00")).toBe(true);
    expect(windowWithinLegalHours("08:30", "18:00")).toBe(false);
    expect(windowWithinLegalHours("09:00", "20:00")).toBe(false);
    expect(windowWithinLegalHours("12:00", "11:00")).toBe(false);
  });

  test("soat 09:00 dan oldin va 18:00 dan keyin qo'ng'iroq yo'q", () => {
    expect(callWindowAllowed(CAMPAIGN, at(8, 59), TZ).ok).toBe(false);
    expect(callWindowAllowed(CAMPAIGN, at(18, 0), TZ).ok).toBe(false);
    expect(callWindowAllowed(CAMPAIGN, at(12, 0), TZ).ok).toBe(true);
    expect(callWindowAllowed(CAMPAIGN, at(8, 0), TZ).reason).toContain("09:00");
  });
});

describe("urinishlar va takrorlanmaslik", () => {
  test("narvon: darhol, 2 soat, erta kun", () => {
    const now = at(10, 0);
    expect(attemptTime(now, 1).getTime()).toBe(now.getTime());
    expect(attemptTime(now, 2).getTime()).toBe(now.getTime() + RETRY_LADDER_MINUTES[1] * 60_000);
    expect(MAX_ATTEMPTS).toBe(RETRY_LADDER_MINUTES.length);
  });

  test("qarzdorlik kaliti muddat bilan yangilanadi", () => {
    expect(dedupKeyFor("debt", { due_date: "2026-11-20" })).toBe("debt:2026-11-20");
    expect(dedupKeyFor("debt", { due_date: "2026-12-01" })).toBe("debt:2026-12-01");
  });

  test("qabul kaliti daqiqa darajasida, qayta aloqa kaliti kunida", () => {
    expect(dedupKeyFor("appointment", { starts_at: "2026-11-21T09:30:00.000Z" })).toBe("apt:2026-11-21T09:30");
    expect(dedupKeyFor("recontact", {}, at(12, 0), TZ)).toBe(`recontact:${localKey(at(12, 0), TZ)}`);
  });
});

describe("rozilik va rad etish", () => {
  test("sukunat rozilik emas", () => {
    expect(hasCallConsent(null)).toBe(false);
    expect(hasCallConsent({})).toBe(false);
    expect(hasCallConsent({ granted: false })).toBe(false);
    expect(hasCallConsent({ granted: true, revoked_at: "2026-11-01T00:00:00Z" })).toBe(false);
    expect(hasCallConsent({ granted: true })).toBe(true);
  });

  test("rad etish iboralari uch tilda taniladi", () => {
    expect(detectOptOut("Menga endi qo'ng'iroq qilmang")).toBe(true);
    expect(detectOptOut("Maǵan qońıraq qılmang")).toBe(true);
    expect(detectOptOut("Не звоните мне больше")).toBe(true);
    expect(detectOptOut("Ha, to'layman")).toBe(false);
  });

  test("odam bilan gaplashish so'rovi taniladi", () => {
    expect(detectHumanRequest("Meni operator bilan bog'lang")).toBe(true);
    expect(detectHumanRequest("Адам менен сөйлештим келеди")).toBe(true);
    expect(detectHumanRequest("Rahmat, hammasi joyida")).toBe(false);
  });
});

describe("raqam va xarajat", () => {
  test("faqat +998 formatidagi to'liq raqam teriladi", () => {
    expect(callablePhone("90 123 45 67")).toBe("+998901234567");
    expect(callablePhone("+998 90 123-45-67")).toBe("+998901234567");
    expect(callablePhone("12345")).toBe("");
    expect(callablePhone(null)).toBe("");
  });

  test("narx daqiqaga yaxlitlanadi, noma'lum provider 0", () => {
    expect(costUsdFor("plivo", 0)).toBe(0);
    expect(costUsdFor("plivo", 61)).toBe(0.2914);
    expect(costUsdFor("twilio", 30)).toBe(0.1972);
    expect(costUsdFor("unknown-provider", 120)).toBe(0);
  });
});

describe("skript matnlari", () => {
  test("o'zbek va ruscha matnlarda mijoz va biznes nomi turadi", () => {
    const uz = buildCallScript("debt", "uz", { name: "Aziza", business: "Nur Clinica", amount: "150 000", dueDate: "20-noyabr" });
    expect(uz).toContain("Aziza");
    expect(uz).toContain("Nur Clinica");
    expect(uz).toContain("150 000");
    expect(uz).toContain("20-noyabr");
    const ru = buildCallScript("appointment", "ru", { name: "Aziza", business: "Nur", date: "21.11", time: "14:00" });
    expect(ru).toContain("запись");
    expect(ru).toContain("14:00");
  });

  test("qoraqalpoqcha matn adabiy tilida, xato so'zlarsiz", () => {
    const kaa = buildCallScript("debt", "kaa", { name: "Áziza", business: "Nur", amount: "150 000", dueDate: "20-noyabr" });
    expect(kaa).toContain("qońıraq");
    expect(kaa).toContain("tólem");
    const lower = kaa.toLowerCase();
    for (const banned of ["alshaq", "mıyzer", "doikon"]) {
      expect(lower.includes(banned)).toBe(false);
    }
  });

  test("xizmat bo'lmasa skriptda tirqish qolmaydi", () => {
    const text = buildCallScript("appointment", "uz", { name: "Otabek", business: "Salon Zebo", date: "21-noyabr", time: "15:00" });
    expect(text).not.toContain("{service}");
    expect(text).not.toContain("{name}");
  });
});

describe("reja (planCampaignCalls)", () => {
  const target = {
    customerId: "c1",
    sourceId: "p1",
    phone: "90 123 45 67",
    name: "Aziza",
    dueDate: "2026-11-20",
  };

  test("deraza yopiq bo'lsa reja bo'sh va sababi ko'rsatiladi", () => {
    const out = planCampaignCalls({ campaign: CAMPAIGN, targets: [target], now: at(20, 0), timeZone: TZ, businessName: "Nur" });
    expect(out.calls.length).toBe(0);
    expect(out.window.ok).toBe(false);
    expect(out.skipped[0].reason).toContain("18:00");
  });

  test("roziliksiz mijoz qo'ng'iroqsiz qoladi", () => {
    const out = planCampaignCalls({
      campaign: CAMPAIGN,
      targets: [target],
      now: at(12, 0),
      timeZone: TZ,
      businessName: "Nur",
      consentByCustomer: { c1: null },
    });
    expect(out.calls.length).toBe(0);
    expect(out.skipped[0].reason).toBe("Rozilik yo'q");
  });

  test("mavjud qo'ng'iroq bo'lsa keyingi urinishga o'tadi", () => {
    const out = planCampaignCalls({
      campaign: CAMPAIGN,
      targets: [target],
      now: at(12, 0),
      timeZone: TZ,
      businessName: "Nur",
      consentByCustomer: { c1: { granted: true } },
      maxAttempts: 3,
      alreadyPlaced: (key, attempt) => key.includes("c1") && attempt === 1,
    });
    expect(out.calls.length).toBe(1);
    expect(out.calls[0].attempt).toBe(2);
    expect(out.calls[0].phone).toBe("+998901234567");
    expect(out.calls[0].text).toContain("Nur");
  });

  test("barcha urinishlar bo'lsa mijoz takrorlanmaydi", () => {
    const out = planCampaignCalls({
      campaign: CAMPAIGN,
      targets: [target],
      now: at(12, 0),
      timeZone: TZ,
      businessName: "Nur",
      consentByCustomer: { c1: { granted: true } },
      maxAttempts: 2,
      alreadyPlaced: () => true,
    });
    expect(out.calls.length).toBe(0);
    expect(out.skipped[0].reason).toContain("yuborilgan");
  });

  test("ma'lumotlari o'chirilgan mijozga qo'ng'iroq qilinmaydi", () => {
    const out = planCampaignCalls({
      campaign: CAMPAIGN,
      targets: [{ ...target, erased: true }],
      now: at(12, 0),
      timeZone: TZ,
      businessName: "Nur",
      consentByCustomer: { c1: { granted: true } },
    });
    expect(out.calls.length).toBe(0);
    expect(out.skipped[0].reason).toContain("o'chirilgan");
  });

  test("raqami bo'lmagan mijoz terilmaydi", () => {
    const out = planCampaignCalls({
      campaign: CAMPAIGN,
      targets: [{ ...target, phone: "" }],
      now: at(12, 0),
      timeZone: TZ,
      businessName: "Nur",
      consentByCustomer: { c1: { granted: true } },
    });
    expect(out.skipped[0].reason).toContain("Raqam");
  });

  test("kunlik limitdan oshib ketmaydi", () => {
    const many = [
      { customerId: "c1", sourceId: "s1", phone: "901234567", dueDate: "2026-11-20" },
      { customerId: "c1", sourceId: "s2", phone: "901234567", dueDate: "2026-11-21" },
    ];
    const out = planCampaignCalls({
      campaign: { ...CAMPAIGN, max_calls_per_day: 1 },
      targets: many,
      now: at(12, 0),
      timeZone: TZ,
      businessName: "Nur",
      consentByCustomer: { c1: { granted: true } },
    });
    expect(out.calls.length).toBe(1);
    expect(out.skipped[0].reason).toBe("Kunlik limit tugadi");
  });
});

describe("SMS matni, qismi va narxi", () => {
  test("lotin 160 belgigacha bitta qism, keyini 153 belgiga bo'ladi", () => {
    expect(smsPartCount("")).toBe(0);
    expect(smsPartCount("a".repeat(160))).toBe(1);
    expect(smsPartCount("a".repeat(161))).toBe(2);
    expect(smsPartCount("a".repeat(313))).toBe(2);
    expect(smsPartCount("a".repeat(314))).toBe(3);
    expect(smsCostUzs("a".repeat(160))).toBe(60);
    expect(smsCostUzs("a".repeat(314))).toBe(180);
  });

  test("kirill yozuvi qimmatroq: 70 belgi/qism", () => {
    expect(hasCyrillic("Салем")).toBe(true);
    expect(hasCyrillic("Salom")).toBe(false);
    expect(smsPartCount("а".repeat(70))).toBe(1);
    expect(smsPartCount("а".repeat(71))).toBe(2);
  });

  test("sum so'm ko'rinishida yoziladi", () => {
    expect(sumUzsLabel(1000000)).toBe("1 000 000 so'm");
    expect(sumUzsLabel("150000.5")).toBe("150 001 so'm");
    expect(sumUzsLabel(null)).toBe("");
  });

  test("SMS xabarchasi imzo bilan boshlanadi va tayyor bo'ladi", () => {
    for (const kind of ["debt", "appointment", "recontact"]) {
      for (const language of ["uz", "kaa", "ru"]) {
        const text = buildSmsMessage(kind, language, {
          name: "Aziza",
          business: "Nur",
          amount: "150 000 so'm",
          dueDate: "20-noyabr",
          date: "21-noyabr",
          time: "15:00",
        });
        expect(text.startsWith("Nur:")).toBe(true);
        expect(text).toContain("Aziza");
        expect(text).not.toContain("{");
        // Iqtisod: eslatma uchun 3 qismdan uzun xabar bo'lmasin.
        expect(smsPartCount(text)).toBeLessThanOrEqual(3);
      }
    }
  });

  test("kaa SMS matnida tasdiqlangan atamalar ishlatiladi, xato so'zlar yo'q", () => {
    const kaa = buildSmsMessage("debt", "kaa", {
      name: "Áziza",
      business: "Nur",
      amount: "150 000 so'm",
      dueDate: "20-noyabr",
    });
    expect(kaa).toContain("tólem");
    expect(kaa).toContain("jazıń");
    const lower = kaa.toLowerCase();
    for (const banned of ["alshaq", "mıyzer", "doikon", "qong'iroq qilmang"]) {
      expect(lower.includes(banned)).toBe(false);
    }
  });

  test("kanal matnni tanlaydi: SMS qisqa, ovoz skripti to'liq", () => {
    const vars = { name: "Aziza", business: "Nur", amount: "150 000 so'm", dueDate: "20-noyabr" };
    const sms = buildMessage("sms", "debt", "uz", vars);
    const voice = buildMessage("voice", "debt", "uz", vars);
    expect(sms.length).toBeLessThan(voice.length);
    expect(voice).toContain("eslatma qo'ng'irogi");
  });

  test("reja SMS kanalida qism va narxni hisoblaydi (ovozda 0)", () => {
    const target = { customerId: "c1", sourceId: "p1", phone: "90 123 45 67", name: "Aziza", dueDate: "2026-11-20" };
    const consent = { c1: { granted: true } };
    const base = { targets: [target], now: at(12, 0), timeZone: TZ, businessName: "Nur", consentByCustomer: consent };

    const smsPlan = planCampaignCalls({ ...base, campaign: { ...CAMPAIGN, language: "kaa" } });
    expect(smsPlan.calls[0].channel).toBe("sms");
    expect(smsPlan.calls[0].text.startsWith("Nur:")).toBe(true);
    expect(smsPlan.calls[0].parts).toBe(smsPartCount(smsPlan.calls[0].text));
    expect(smsPlan.calls[0].costUzs).toBe(smsPlan.calls[0].parts * SMS_PRICE_PER_PART_UZS);

    const voicePlan = planCampaignCalls({ ...base, campaign: { ...CAMPAIGN, channel: "voice" } });
    expect(voicePlan.calls[0].channel).toBe("voice");
    expect(voicePlan.calls[0].parts).toBe(0);
    expect(voicePlan.calls[0].costUzs).toBe(0);
  });
});
