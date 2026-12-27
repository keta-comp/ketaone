// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
/**
 * Ovozli bosqichning ulanishini statik tekshirish. Bu test brauzerni ochmaydi:
 * maqsad — xavfsizlik belgilari (auth, biznes chegarasi, hajm limiti) va
 * ishlab chiqarishda unutiladigan mayda shartlar (transkripsiyani saqlamaslik,
 * mikrofonga ruxsat berilmasa tugmani ko'rsatmaslik) buzilmasligi.
 */
import { expect, test, describe } from "bun:test";
import { existsSync, readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

const voiceFns = read("./voice.functions.ts");
const sttServer = read("./voice-stt.server.ts");
const ttsServer = read("./voice-tts.server.ts");
const agent = read("./assistant-agent.server.ts");
const webFns = read("./workspace.functions.ts");
const recorder = read("./voice-recorder.ts");
const askUi = read("../components/app/VoiceAsk.tsx");
const telegram = read("./telegram.server.ts");
const telegramReport = read("./telegram-report.server.ts");
const webhook = read("../routes/api/public/telegram/webhook.ts");
const rootRoute = read("../routes/__root.tsx");
const pwa = read("./pwa.ts");
const sw = read("../../public/sw.js");
const shell = read("../components/app/DashboardShell.tsx");
const assistantPage = read("../routes/_authenticated/dashboard.assistant.tsx");
const serverEntry = read("../server.ts");

describe("ovozli so'rov server funksiylari", () => {
  test("mikrofon funksiyasi auth + biznes chegarasi + hajm limiti bilan keladi", () => {
    expect(voiceFns).toContain("requireSupabaseAuth");
    expect(voiceFns).toContain("requireBusinessId(");
    expect(voiceFns).toMatch(/audio: z\s*\.?[\s\S]{0,40}\.min\(64\)\.max\(1_500_000\)/);
    expect(voiceFns).toContain('source: "voice"');
  });

  test("brauzer tanib olgan matn ham shu tekshiruvdan o'tadi", () => {
    // Tekin yo'l audio yubormaydi — kirish chegarasi kamaymasligi kerak.
    expect(voiceFns).toMatch(/transcript:[\s\S]{0,80}\.trim\(\)\s*\.min\(2\)/);
    expect(voiceFns).toMatch(/Boolean\(value\.audio\) !== Boolean\(value\.transcript\)/);
    expect(voiceFns).toContain("cleanTranscript(data.transcript)");
    expect(voiceFns).toContain("if (question.trim().length < 2) throw new Error(STT_EMPTY)");
  });

  test("bo'sh yoki rad etilgan transkripsiya javobsiz qolmaydi", () => {
    expect(voiceFns).toContain("if (!transcript.ok) throw new Error(transcript.error)");
    expect(voiceFns).toContain("STT_EMPTY");
  });
  test("TTS ishlamasa javob baribir matn bo'lib chiqadi", () => {
    expect(voiceFns).toMatch(/audio: spoken\?\.base64 \?\? null/);
    expect(ttsServer).toMatch(/catch/);
  });

  /**
   * Telefon ekrani «jimgina» qolmasin: javob matni chiqqach audio alohida
   * so'rovda keladi. Aks holda 2-4 soniyalik sintez javobning o'zidan keyin
   * qo'shiladi va odam ikkinchi marta bosganda so'rovlar ustma-ust tushadi.
   */
  test("ovozli javob matn bilan darrov, audio bilan keyin qaytadi", () => {
    const askBody = voiceFns.slice(
      voiceFns.indexOf("export const askVoiceAssistant"),
      voiceFns.indexOf("export const speakVoiceAnswer"),
    );
    expect(askBody).not.toContain("synthesizeAnswerAudio");
    expect(askBody).toMatch(/answer: turn\.answer/);
    expect(voiceFns).toContain("export const speakVoiceAnswer = createServerFn({ method: \"POST\" })");
    expect(askUi).toContain("void attachAudio(next.answer)");
    // Audio kechiksa ham javob yo'qolmasin: matn avval, ovoz keyin.
    expect(askUi).toMatch(/setPhase\("answered"\);[\s\S]{0,200}attachAudio/);
  });

  /**
   * Tarmoq uzilganda `fetch` tugamaydi — aylanish cheksiz «o'ylayapti» bo'lib
   * qoladi va keyingi bosishlar ishlamaydi. Shuning uchun brauzer tomonida ham
   * vaqt chegarasi bor.
   */
  test("so'rov vaqt chegarasi bilan kutiladi", () => {
    const deadline = read("./request-deadline.ts");
    expect(deadline).toContain("export const ASK_DEADLINE_MS = 60_000");
    expect(deadline).toMatch(/setTimeout\(\(\) => reject\(new Error\(message\)\)/);
    expect(askUi).toContain("ASK_DEADLINE_MS");
    expect(askUi).toContain("withDeadline(");
    // Matnli suhbat ham shu chegarani ishlatadi — «bir soatlik» javob shu
    // yerda paydo bo'ladi: tugamaydigan `fetch` tugmani band qilib qo'yadi.
    expect(assistantPage).toContain("withDeadline(");
    expect(assistantPage).toContain('t("Javob kech keldi — qayta urinib ko‘ring.")');
  });

  /**
   * Mikrofon yopilmasa qurilmada qizil nuqta qoladi va keyingi `getUserMedia`
   * «mikrofon band» deydi. Har yangi bosishda eski yozuv bekor qilinadi.
   */
  test("yangi yozuvdan oldin eski kanal yopiladi", () => {
    const startBody = askUi.slice(askUi.indexOf("const start = useCallback"), askUi.indexOf("const reset = useCallback"));
    expect(startBody).toMatch(/speech\.current\?\.cancel\(\)/);
    expect(startBody).toMatch(/recorder\.current\?\.cancel\(\)/);
    expect(recorder).toMatch(/if \(this\.stopPromise\) return this\.stopPromise/);
  });

  test("holat so'rovi kalitlarni emas, faqat mavjudlikni qaytaradi", () => {
    expect(voiceFns).toMatch(/return \{ stt: sttConfigured\(\), tts: ttsConfigured\(\) \}/);
    expect(voiceFns).not.toMatch(/process\.env/);
  });
});

describe("transkripsiya maxfiyligi", () => {
  test("ovozdan chiqqan matn logga chiqarilmaydi va yozib qo'yilmaydi", () => {
    expect(sttServer).not.toMatch(/console\.\w+\([^)]*\btext\b/);
    expect(sttServer).not.toMatch(/\.from\(\s*["'](voice|audio|transcript)/);
    expect(sttServer).not.toContain("upsert");
    expect(telegramReport).toMatch(/escapeHtml\(transcript\.text\)/);
    expect(telegramReport).not.toMatch(/insert[\s\S]{0,80}transcript/);
  });

  test("tarmoqqa chiqishda vaqt chegarasi va hajm tekshiruvi bor", () => {
    expect(sttServer).toContain("AbortSignal.timeout(");
    expect(sttServer).toContain("STT_MAX_BYTES");
    expect(sttServer).toContain("sniffAudioKind(");
    expect(sttServer).toContain("x-goog-api-key");
    expect(sttServer).not.toMatch(/console\.\w+\([^)]*GEMINI_API_KEY/);
  });
});

describe("uch kanal — bitta savol aylanishi", () => {
  test("veb, ovoz va Telegram bitta funksiyaga boradi", () => {
    expect(webFns).toContain("runAssistantTurn");
    expect(voiceFns).toContain("runAssistantTurn");
    expect(telegramReport).toContain("runAssistantTurn");
    expect(telegramReport).toContain('source: "telegram"');
  });

  test("generateText faqat aylanish ichida — kanal o'z rolini ocholmaydi", () => {
    expect(agent).toContain("generateText(");
    for (const [name, source] of [
      ["workspace.functions", webFns],
      ["voice.functions", voiceFns],
      ["telegram-report", telegramReport],
    ]) {
      expect(source, name).not.toContain("generateText(");
    }
  });

  test("aylanish pul va feature eshigini o'zida tekshiradi", () => {
    expect(agent).toContain('assertFeature(input.supabase, "ai_assistant")');
    expect(agent).toContain("buildAssistantTools");
    expect(agent).toContain("hiddenRoutesForTenant");
    expect(agent).toContain("AbortSignal.timeout(");
    expect(agent).toContain("stepCountIs(");
    expect(agent).toContain("logAiUsage(");
  });

  test("Telegram yordamchisi mijozning o'z klienti bilan ishlaydi (RLS saqlanadi)", () => {
    expect(telegramReport).toContain("userClient(link.user_id)");
    // Biznes ham bog'lanish satridan olinadi: foydalanuvchining «joriy» ish
    // joyi boshqa bo'lsa, RLS ruxsat bersa-yu sonlar adashadi.
    expect(telegramReport).toContain("businessId: link.business_id");
    expect(telegramReport).not.toMatch(/supabaseAdmin[\s\S]{0,200}runAssistantTurn/);
  });
});

describe("Telegram ovozli xabari", () => {
  test("webhook voice shoxini chaqiradi va yozuvni matn bilan bir xil ishlaydi", () => {
    expect(webhook).toContain("handleTelegramVoice");
    expect(webhook).toMatch(/message\.voice\?\.file_id/);
    expect(telegramReport).toContain("handleTelegramText({");
    expect(telegramReport).toMatch(/spoken: true/);
  });

  test("uzun yozuv yuklab olinmasdan rad etiladi", () => {
    expect(telegramReport).toContain("export const VOICE_MAX_SECONDS = 60;");
    expect(telegramReport).toMatch(/if \(seconds > VOICE_MAX_SECONDS\)/);
    expect(telegramReport.slice(0, telegramReport.indexOf("downloadTelegramFile(token"))).toContain(
      "VOICE_MAX_SECONDS",
    );
  });

  test("bog'lanmagan foydalanuvchi avval akkaunt so'raydi", () => {
    expect(telegramReport).toContain("sendAuthIntro");
  });

  test("fayl yuklashda yo'l tekshiriladi, hajm qayta tekshiriladi, token yashiriladi", () => {
    expect(telegram).toContain("export function telegramFileUrl");
    expect(telegram).toContain('clean.split("/").includes("..")');
    expect(telegram).toContain("if (!clean ||");
    expect(telegram).toContain('filePath.replace(/^\\/+/, "")');
    expect(telegram).toContain("if (!fileId)");
    expect(telegram).toContain("TELEGRAM_FILE_MAX_BYTES = 2 * 1024 * 1024");
    expect(telegram).toMatch(/info\.file_size \?\? 0\) > maxBytes/);
    expect(telegram).toMatch(/!bytes\.length \|\| bytes\.length > maxBytes/);
    expect(telegram).toMatch(/scrubTelegramToken\(`download \$\{response\.status\}`, token\)/);
    expect(telegram).toContain("AbortSignal.timeout(20_000)");
  });

  test("ovozni yuborish multipart orqali, HTML emas", () => {
    expect(telegramReport).toContain("/sendVoice");
    expect(telegramReport).toContain('form.append("voice"');
    expect(telegramReport).toContain("Uint8Array.from(atob(base64)");
    // Format adapterdan keladi: Azure MP3, Gemini WAV — bir xil "audio/mpeg"
    // deb yuborsak Telegram rad etadi.
    expect(telegramReport).toMatch(/new Blob\(\[bytes\], \{ type: contentType \}\)/);
    expect(telegramReport).toContain('contentType = "audio/mpeg"');
    expect(telegramReport).toContain("/sendAudio");
    expect(telegramReport).toContain("voice rad etildi, audio bilan yuboriladi");
    expect(telegramReport).toContain("scrubTelegramToken(await response.text(), token)");
    expect(ttsServer).toContain('contentType: result.contentType || "audio/mpeg"');
  });
});

describe("PWA", () => {
  test("manifest head'dagi links'da, meta emas", () => {
    expect(rootRoute).toMatch(/rel: "manifest"/);
    expect(rootRoute).toContain("viewport-fit=cover");
    expect(rootRoute).toContain("registerServiceWorker()");
    const linksIndex = rootRoute.indexOf("links:");
    const metaIndex = rootRoute.indexOf("meta:");
    expect(linksIndex).toBeGreaterThan(-1);
    expect(rootRoute.indexOf('rel: "manifest"')).toBeGreaterThan(linksIndex);
    expect(metaIndex).toBeGreaterThan(-1);
  });

  test("manifest fayllari mavjud va mustaqil ilova sifatida ochiladi", () => {
    const manifest = JSON.parse(read("../../public/manifest.webmanifest"));
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("/dashboard");
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
    for (const icon of manifest.icons) {
      expect(existsSync(new URL(`../../public${icon.src}`, import.meta.url)), icon.src).toBe(true);
    }
    for (const shortcut of manifest.shortcuts ?? []) {
      expect(shortcut.url.startsWith("/dashboard")).toBe(true);
    }
  });

  test("service worker faqat production'da ulanadi", () => {
    expect(pwa).toContain("export function shouldRegisterServiceWorker");
    expect(pwa).toMatch(/input\.prod && input\.supported/);
    expect(pwa).toContain('SERVICE_WORKER_URL = "/sw.js"');
  });

  test("xizmat ko'rsatuvchi xodim ma'lumoti chiqadigan yo'llarni keshlamaydi", () => {
    for (const prefix of ["/api/", "/dashboard", "/super-admin", "/auth/"]) {
      expect(sw, prefix).toContain(`"${prefix}"`);
    }
    expect(sw).toMatch(/request\.mode === "navigate"\) return/);
    expect(sw.indexOf("isPrivate(url.pathname) return")).toBeLessThan(
      sw.indexOf("event.respondWith("),
    );
    expect(sw).not.toMatch(/respondWith\([^)]*fetch\(new Request\(/);
  });
});

describe("model nomlari — kalitga berilmagan model qayta kirib kelmasin", () => {
  /**
   * Google `gemini-2.5-flash` ni yangi kalitlardan yashirib qo'ydi (404), keyin
   * tekin darajani `gemini-3.5-flash` va undan yuqorilar uchun yopdi: har bir
   * so'rov 429/503 qaytadi (26.12-da o'lchangan). Model nomini «yangi» deb
   * almashtirish javob bermaydi — ishlaydigan qatorni ushlab turish kerak.
   */
  test("ovoz navbatda va darvoza defaulti — faqat tekin kalitda ishlaydiganlar", () => {
    const stt = read("./voice-stt.ts");
    const chain = /export const STT_MODELS = \[([\s\S]*?)\];/.exec(stt)?.[1] ?? "";
    const models = [...chain.matchAll(/"([^"]+)"/g)].map((row) => row[1]);
    expect(models.length).toBeGreaterThanOrEqual(2);
    for (const dead of ['"gemini-3.5-flash"', '"gemini-2.5-flash"']) {
      expect(models, dead).not.toContain(dead.replace(/"/g, ""));
    }
    expect(models.every((name) => name.includes("lite") || name.includes("transcribe"))).toBe(true);
    expect(read("./ai-gateway.server.ts")).toMatch(
      /defaultModel: env\["GEMINI_MODEL"\]\?\.trim\(\) \|\| "gemini-3\.5-flash-lite"/,
    );
  });

  test("rad etilsa keyingi modelga o'tiladi, 400 esa takrorlanmaydi", () => {
    expect(sttServer).toContain("for (const model of resolution.models)");
    expect(sttServer).toContain("canTryAnotherModel(");
    expect(sttServer).toMatch(/status === 404 \|\| status === 429 \|\| status >= 500/);
    expect(sttServer).toMatch(/if \(!canTryAnotherModel\(status\)\) return/);
    // Transkripsiya matni logga chiqmasligi kerak — faqat model va vaqt.
    expect(sttServer).toMatch(/console\.log\(`\[stt\] \$\{model\} /);
  });
});

describe("mikrofon interfeysi", () => {
  test("hech bir ovoz yo'li bo'lmasa tugma ko'rinmaydi", () => {
    expect(askUi).toMatch(/if \(!serverStt && !freeStt\) return null/);
    expect(askUi).toMatch(/serverStt: sttConfigured && micSupported\(\)/);
  });

  /**
   * `Permissions-Policy: microphone=()` hujjat darajasida mikrofonni o'chiradi:
   * brauzer ruxsat so'ramaydi, `getUserMedia` darhol NotAllowedError beradi.
   * Ovozli CRM shu belgiga bog'liq — kamera yopiq qolsin, mikrofon ochiq bo'lsin.
   */
  test("server javoblari mikrofonga ruxsat beradi, kamerani bermaydi", () => {
    const policy = /"permissions-policy":\s*"([^"]+)"/.exec(serverEntry)?.[1] ?? "";
    expect(policy).toContain("microphone=(self)");
    expect(policy).not.toMatch(/microphone=\(\)/);
    expect(policy).toContain("camera=()");
  });

  test("STT kaliti bo'lmasa tekin brauzer yo'liga o'tiladi", () => {
    expect(askUi).toContain("browserSttSupported()");
    expect(askUi).toContain("startBrowserSpeech(");
    expect(askUi).toContain("const useBrowser = freeStt && !serverStt");
    // Audio yuborilmaydigan yo'lda ham mikrofonsiz qolmaymiz.
    expect(askUi).toMatch(/submit\(\{ transcript: text \}\)/);
    expect(askUi).toMatch(/submit\(\{ audio: clip\.base64 \}\)/);
  });

  test("qurilma imkoniyati mountdan keyin tekshiriladi (gidratatsiya barqaror)", () => {
    expect(askUi).toMatch(/function useVoicePaths/);
    expect(askUi).toMatch(
      /const \[paths, setPaths\] = useState\(\{ serverStt: false, freeStt: false \}\)/,
    );
  });

  test("katta mikrofon qabulxona sahifasida, chatda esa qo'shimcha tugma bor", () => {
    expect(shell).toContain("<VoiceAsk");
    expect(assistantPage).toContain("<VoiceMicButton");
    expect(assistantPage).toContain("appendTurn");
  });

  test("yozuv tugaganda mikrofon o'chadi (qizil nuqta qolmasligi kerak)", () => {
    expect(recorder).toContain("getTracks()");
    expect(recorder).toMatch(/track\.stop\(\)/);
    expect(recorder).toMatch(/recorder\.onstop = \(\) => resolve\(\)/);
    expect(recorder).toContain("audioContext.close()");
  });

  test("yozuv hajmi brauzerda ham cheklanadi", () => {
    expect(recorder).toMatch(/blob\.size > RECORD_MAX_BYTES/);
    expect(recorder).toContain("RECORD_MAX_BYTES = 1024 * 1024");
  });
});
