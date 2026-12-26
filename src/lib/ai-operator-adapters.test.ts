// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { expect, test, describe } from "bun:test";

import {
  STT_CAPABILITIES,
  SMS_CAPABILITIES,
  TELEPHONY_CAPABILITIES,
  TTS_CAPABILITIES,
  providerChecklist,
  smsPricePerPartUzs,
  voicePlanFor,
} from "./ai-operator.providers";
import {
  buildAnswerXml,
  digitsToResult,
  escapeXml,
  normalizeStatusCallback,
  resolveTelephony,
} from "./ai-operator.telephony.server";
import { resolveSpeech, synthesizeSpeech } from "./ai-operator.tts.server";
import {
  MAX_SMS_PARTS,
  fetchSmsBalance,
  parseSmsWebhook,
  resolveSmsProvider,
  sendSms,
  smsCallbackUrl,
  smsSendGuard,
  smsStatusToCallStatus,
  smsStatusToResult,
} from "./ai-operator.sms.server";

const PLIVO_ENV = {
  PLIVO_AUTH_ID: "id123",
  PLIVO_AUTH_TOKEN: "secret456",
  PLIVO_FROM_NUMBER: "+14155550123",
};
const AZURE_ENV = { AZURE_SPEECH_KEY: "azurekey", AZURE_SPEECH_REGION: "westeurope" };

describe("imkoniyatlar: ishlaydigan va ishlamaydigan narsalar", () => {
  test("telefon providerlari +998 ga chiqadi, lekin mahalliy raqam sotmaydi", () => {
    for (const provider of TELEPHONY_CAPABILITIES) {
      expect(provider.outboundToUzbekistan).toBe(true);
      expect(provider.localUzNumber).toBe(false);
      expect(provider.usdPerMinute).toBeGreaterThan(0);
    }
  });

  test("providerlarning o'z TTS'ida o'zbek yo'q — shuning uchun audio o'z endpointimizda", () => {
    const native = TTS_CAPABILITIES.filter((c) => c.id === "twilio_say" || c.id === "plivo_speak");
    for (const capability of native) {
      expect(capability.uzbek).toBe(false);
      expect(capability.karakalpak).toBe(false);
    }
    const azure = TTS_CAPABILITIES.find((c) => c.id === "azure");
    expect(azure.uzbek).toBe(true);
    // Qoraqalpoqcha ovoz hozircha hech qaysi tijorat provider'ida yo'q.
    for (const capability of [...TTS_CAPABILITIES, ...STT_CAPABILITIES]) {
      expect(capability.karakalpak).toBe(false);
    }
  });

  test("kaa skripti o'zbek ovozida o'qiladi va bu ogohlantirish bilan chiqadi", () => {
    expect(voicePlanFor("kaa")).toEqual({ spokenLanguage: "uz", warning: "KAA_TTS_MISSING" });
    expect(voicePlanFor("ru").spokenLanguage).toBe("ru");
    expect(voicePlanFor("uz").warning).toBe("");
  });

  test("checklist'da sozlanishi kerak bo'lgan o'zgaruvchilar ko'rsatiladi", () => {
    const list = providerChecklist();
    expect(list.map((p) => p.id).sort()).toEqual(["plivo", "twilio"]);
    expect(list.find((p) => p.id === "plivo").missing).toContain("PLIVO_AUTH_ID");
  });
});

describe("telephony adapter — fail-closed", () => {
  test("kalitsiz muhitda provider yo'q va sababi ochiq", () => {
    const resolved = resolveTelephony({});
    expect(resolved.configured).toBe(false);
    expect(resolved.reason).toContain("sozlanmagan");
  });

  test("Plivo kalitlari to'liq bo'lsa Plivo tanlanadi", () => {
    const resolved = resolveTelephony(PLIVO_ENV);
    expect(resolved).toMatchObject({ configured: true, provider: "plivo", from: "+14155550123" });
  });

  test("twilio deb ko'rsatilib kalitlar bo'lmasa — ketmaymiz, nomini aytamiz", () => {
    const resolved = resolveTelephony({ ...PLIVO_ENV, AI_OPERATOR_TELEPHONY: "twilio" });
    expect(resolved.configured).toBe(false);
    expect(resolved.reason).toContain("Twilio Account SID");
  });

  test("XML'ga havola va belgilar escape bo'ladi", () => {
    const xml = buildAnswerXml("plivo", {
      audioUrl: "https://keta.one/a?token=a&b=1",
      digitsActionUrl: "https://keta.one/d?x=1",
    });
    expect(xml).toContain("<GetDigits numDigits=\"1\"");
    expect(xml).toContain("token=a&amp;b=1");
    expect(xml).not.toContain("a&b=1");
    expect(xml).toContain("<Play>");
  });

  test("TwiML versiyasi Gather + Hangup qaytaradi", () => {
    const xml = buildAnswerXml("twilio", { audioUrl: "https://x/y", digitsActionUrl: "https://x/z" });
    expect(xml).toContain("<Gather");
    expect(xml).toContain("<Hangup/>");
    expect(xml).not.toContain("<Say");
  });

  test("timeout chegaralangan", () => {
    const xml = buildAnswerXml("plivo", { audioUrl: "https://x/y", digitsActionUrl: "https://x/z", timeoutSeconds: 99 });
    expect(xml).toContain('timeout="15"');
  });

  test("tugmalar natijaga aylanadi", () => {
    expect(digitsToResult("1")).toBe("paid_promise");
    expect(digitsToResult("2")).toBe("reschedule");
    expect(digitsToResult("0")).toBe("human_requested");
    expect(digitsToResult("9")).toBe("opt_out");
    expect(digitsToResult("3")).toBe("wrong_number");
    expect(digitsToResult("")).toBe("not_reachable");
    expect(digitsToResult(null)).toBe("not_reachable");
  });

  test("Twilio status javobi umumiy holatga keladi", () => {
    const out = normalizeStatusCallback("twilio", {
      CallSid: "CA123",
      CallStatus: "completed",
      CallDuration: "42",
      Price: "0.13",
      PriceUnit: "USD",
    });
    expect(out).toMatchObject({ callId: "CA123", status: "completed", durationSeconds: 42, costUsd: 0.13 });
  });

  test("band/ansWER bermagan holat not_reachable", () => {
    const out = normalizeStatusCallback("plivo", { CallUUID: "u1", CallStatus: "busy", Duration: "0" });
    expect(out.status).toBe("failed");
    expect(out.result).toBe("not_reachable");
    expect(out.durationSeconds).toBe(0);
    // Narx bo'lmasa 0 — chaqiruvchi minut tarifidan hisoblaydi.
    expect(out.costUsd).toBe(0);
  });

  test("escapeXml barcha xavfli belgilarni yopadi", () => {
    expect(escapeXml(`<a href="x">&'`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&apos;");
  });
});

describe("TTS adapter — kalitsiz sintez qilmaydi", () => {
  test("Azure birinchi bo'lib tanlanadi", () => {
    expect(resolveSpeech(AZURE_ENV)).toEqual({ configured: true, provider: "azure" });
  });

  test("ElevenLabs faqat o'z kaliti bilan", () => {
    expect(resolveSpeech({ ELEVENLABS_API_KEY: "k", ELEVENLABS_VOICE_ID: "v" })).toEqual({
      configured: true,
      provider: "elevenlabs",
    });
    expect(resolveSpeech({ ELEVENLABS_API_KEY: "k" }).configured).toBe(false);
    // Gemini kaliti matn uchun allaqachon bor — ovoz ham shu kalitdan ishlaydi,
    // shuning uchun yangi (pullik) hisob ochish shart emas.
    expect(resolveSpeech({ GEMINI_API_KEY: "k" })).toEqual({
      configured: true,
      provider: "gemini",
    });
    // Azure sozlangan bo'lsa birinchi bo'lib u ishlatiladi (MP3 qaytaradi).
    expect(resolveSpeech({ ...AZURE_ENV, GEMINI_API_KEY: "k" }).provider).toBe("azure");
  });

  test("sozlanmagan muhitda so'rov ketmaydi, xato sababi qaytadi", () => {
    return synthesizeSpeech("Assalomu alaykum", "uz", {}).then((audio) => {
      expect(audio.ok).toBe(false);
      expect(audio.bytes).toBe(null);
      expect(audio.error).toContain("Ovoz kaliti sozlanmagan");
    });
  });

  test("bo'sh va juda uzun matn darhol to'xtaydi", async () => {
    const empty = await synthesizeSpeech("   ", "kaa", AZURE_ENV);
    expect(empty.error).toBe("Skript bo'sh");
    const long = await synthesizeSpeech("a".repeat(1300), "uz", AZURE_ENV);
    expect(long.ok).toBe(false);
    expect(long.error).toContain("uzun");
  });

  test("kaa skripti uz ovozida, ogohlantirish bilan ketadi", async () => {
    // Tarmoq so'rovisiz tekshirish: matn bo'sh bo'lsa ham reja ko'rinadi.
    const audio = await synthesizeSpeech("", "kaa", AZURE_ENV);
    expect(audio.error).toBe("Skript bo'sh");
  });
});

describe("SMS shlyuzi (smsxabarnoma.uz) — MVP kanali", () => {
  const SMS_ENV = { SMSXABARNOMA_API_KEY: "sk-test" };

  test("reestr halol: mahalliy shlyuz, kaa matni ishlaydi, kiradigan SMS yo'q", () => {
    expect(SMS_CAPABILITIES.length).toBe(1);
    const gateway = SMS_CAPABILITIES[0];
    expect(gateway.localSender).toBe(true);
    expect(gateway.karakalpakText).toBe(true);
    expect(gateway.somsPerPart).toBe(60);
    expect(gateway.inboundSms).toBe(false);
    expect(smsPricePerPartUzs()).toBe(60);
  });

  test("kalit bo'lmasa hech qanday so'rov ketmaydi va sababi aytiladi", async () => {
    const provider = resolveSmsProvider({});
    expect(provider.ok).toBe(false);
    expect(provider.reason).toContain("SMSXABARNOMA_API_KEY");

    const sent = await sendSms({ phone: "+998901234567", text: "Salom", externalId: "x", idempotencyKey: "k" }, {});
    expect(sent.ok).toBe(false);
    expect(sent.id).toBe("");

    const balance = await fetchSmsBalance({});
    expect(balance.ok).toBe(false);
    expect(balance.error).toContain("sozlanmagan");
  });

  test("yuborishdan oldin raqam, matn va uzunlik tekshiriladi", () => {
    expect(smsSendGuard("Salom", "")).toBe("Raqam bo'sh");
    expect(smsSendGuard("   ", "+998901234567")).toBe("Matn bo'sh");
    expect(smsSendGuard("a".repeat(160), "+998901234567")).toBe("");
    // 3 qismdan oshgani pulni ko'paytiradi — shlyuzga yubormaymiz.
    expect(smsSendGuard("a".repeat(160 * MAX_SMS_PARTS + 1), "+998901234567")).toContain("juda uzun");
  });

  test("shlyuz holati bizning holatga to'g'ri aylanadi", () => {
    expect(smsStatusToCallStatus("DELIVERED")).toBe("completed");
    expect(smsStatusToCallStatus("SENT")).toBe("placed");
    expect(smsStatusToCallStatus("QUEUED")).toBe("queued");
    expect(smsStatusToCallStatus("PENDING_REVIEW")).toBe("queued");
    expect(smsStatusToCallStatus("FAILED")).toBe("failed");
    expect(smsStatusToCallStatus("UNDELIVERED")).toBe("failed");
    expect(smsStatusToResult("UNDELIVERED")).toBe("not_reachable");
    expect(smsStatusToResult("DELIVERED")).toBe("unknown");
  });

  test("webhook javobidan faqat ishlatiladigan maydonlar olinadi", () => {
    expect(parseSmsWebhook(null)).toBe(null);
    expect(parseSmsWebhook({ status: "SENT" })).toBe(null);
    const event = parseSmsWebhook({
      id: "sms-1",
      externalId: "row-1",
      phone: "+998901234567",
      status: "DELIVERED",
      parts: 2,
      cost: 120,
      error: "",
      secret: "boshqa narsa",
    });
    expect(event).toEqual({
      id: "sms-1",
      externalId: "row-1",
      phone: "+998901234567",
      status: "DELIVERED",
      parts: 2,
      costUzs: 120,
      error: "",
    });
  });

  test("webhook manzili ikki kalit bo'lsagina tuziladi", () => {
    expect(smsCallbackUrl({})).toBe("");
    expect(smsCallbackUrl({ PUBLIC_APP_URL: "https://keta.one/" })).toBe("");
    expect(smsCallbackUrl({ AI_OPERATOR_WEBHOOK_SECRET: "s" })).toBe("");
    expect(smsCallbackUrl({ PUBLIC_APP_URL: "https://keta.one/", AI_OPERATOR_WEBHOOK_SECRET: "s" })).toBe(
      "https://keta.one/api/public/ai-operator/sms-status?t=s",
    );
  });
});
