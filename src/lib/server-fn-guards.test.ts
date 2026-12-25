// @ts-nocheck
/**
 * Server funksiyalaridagi ruxsat qatlamini statik tekshiruv.
 *
 * Nima uchun test faylda: UI tugmani yashirishi mumkin, lekin server funksiyani
 * chaqirishni to'xtatmaydi. Shuning uchun har bir yozuv amali (POST) kamida bitta
 * tekshiruvdan o'tishi shart: rol/ruxsat (requirePermission, can, isAdminRole,
 * loadTeam+isAdmin), biznes a'zoligi (requireBusinessId, memberContext), bo'lim
 * ko'rinishi (requireSection, requireModuleAccess) yoki platform tekshiruvi
 * (requireSuperAdmin, assertFeature). Ro'yxatdan tashqaridagi funksiya — xato.
 */
import { expect, test, describe } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const LIB_DIR = fileURLToPath(new URL("./", import.meta.url));

/** Yozuv amali bo'lsa ham kirish cheklovi bo'lmaydigan funksiylar. */
const PUBLIC_WRITE_FNS = new Set([
  // Kirish/ro'yxatdan o'tish oqimi — seansi yo'q foydalanuvchi chaqiradi.
  "auth.functions.ts:signUp",
  "auth.functions.ts:signIn",
  "auth.functions.ts:signOut",
  // Parolni tiklash faqat token orqali: email transporti sozlanmagan,
  // shuning uchun "havola yuborish" funksiyesi o'chirildi.
  "auth.functions.ts:applyPasswordReset",
  // Auth quvurining o'zi yozadigan xatti-harakat jadvallari (sessiya yo'q).
  "session.functions.ts:recordLogin",
  "session.functions.ts:recordFailedLogin",
  "session.functions.ts:recordRegistration",
  // O'z profiliga bog'langan amallar: biznes emas, foydalanuvchi qatori.
  "telegram-link.functions.ts:getTelegramLinkRequest",
  "notifications.functions.ts:markAnnouncementRead",
  // Hisob paroli qadami: so'rovda identifikator yo'q — funksiya faqat sessiya
  // egasining `context.userId`i bilan ishlaydi va o'z ijtimoiy yozuvlarini
  // yangilaydi (biznes emas, odamning o'z qatori).
  "account-password.functions.ts:setAccountPassword",
  // Parolni almashtirish ham shu qator: oldingi parolni so'rov egasining o'zi
  // kiritadi, sessiya chalkashligi `changePassword`ning o'zida tekshiriladi.
  "auth.functions.ts:changeOwnPassword",
  // Ochiq sahifa: tashqi mijozning qabul yozuvi (token + rate limit bilan).
  "public-booking.functions.ts:createPublicBooking",
  // Ochiq sahifa: avans skrinshoti. Sessiya yo'q, lekin bron yaratilganda
  // berilgan bir martalik kalitsiz hech qanday rasm yozilmaydi; chegaralar —
  // bitta bron soatiga 5, bitta IP soatiga 20 urinish.
  "public-booking.functions.ts:uploadDepositReceipt",
  // Jamoa ichidagi ish vositasi: har a'zo o'z vazifasini yozadi, biznes chegarasi
  // va bog'langan ID'lar saveTask'ning o'zida tekshiriladi.
  "tasks.functions.ts:setTaskStatus",
  "tasks.functions.ts:deleteTask",
  // Landing'dagi «Taklif va e'tirozlar»: sessiyasiz, platforma jadvliga yozadi.
  // Tenant ma'lumotlariga tegmaydi, honeypot + 24 soatlik dedup + uzunlik chegarasi bor.
  "feedback.functions.ts:submitPlatformFeedback",
]);

/** Sessiyasiz o'qiy oladigan funksiylar: ochiq sahifa va kirish holati. */
const PUBLIC_READ_FNS = new Set([
  "auth.functions.ts:getAuthSession",
  // Kirish usullari bayrog'i: faqat Google sozlanganmi-yo'qmi, kalitning o'zi chiqmaydi.
  "auth.functions.ts:getAuthProviders",
  // Mikrofon yo'llari bayrog'i (stt/tts) — tenant ma'lumoti yo'q, kalit qaytarilmaydi.
  // Sessiya tekshiruvi olingan: har betda bir ortiqcha baza so'rovi ketmasligi uchun.
  "voice.functions.ts:getVoiceState",
  "public-booking.functions.ts:getPublicBookingPage",
  "public-booking.functions.ts:getPublicSlots",
  // Mijoz akkauntsiz bron holatini qaraydi — faqat o'qish, bitta biznes chegarasida.
  "public-booking.functions.ts:getPublicBookingStatus",
  // SSR sarlavhasi (og:title) uchun: faqat biznes nomi, havola yoqilgan bo'lsa.
  "public-booking.functions.ts:getPublicBookingMeta",
]);

/**
 * Sessiyani o'zi ochadigan kirish nuqtalari. Chaqiruvda seans bo'lmaydi,
 * shuning uchun `requireSupabaseAuth` ularga qo'llanilmaydi; ruxsat tekshiruvi
 * handler ichida qoladi — ish joyi va rol yadrodan o'qiladi, rad etilsa
 * ochilgan sessiya yopiladi.
 */
const SESSION_ISSUING_FNS = new Set(["teacher-account.functions.ts:teacherSignIn"]);

const AUTHZ_MARKERS = [
  "requirePermission(",
  "requireBusinessId(",
  "requireBusinessAdmin(",
  "requireStaffAdmin(",
  "requirePayrollAdmin(",
  "requireFinanceAccess(",
  "requireSettingsAdmin(",
  "requireBranchAdmin(",
  "requireSuperAdmin(",
  "requireSection(",
  "requireModuleAccess(",
  "memberContext(",
  "isAdminRole(",
  "team.isAdmin",
];

/** So'zboshimchalik bilan emas: `can(...` chaqiruvi alohida so'z bo'lishi kerak. */
const AUTHZ_PATTERNS = [/\bcan\(/];

function parseServerFns(source) {
  const lines = source.split(/\r?\n/);
  const found = [];
  lines.forEach((line, index) => {
    const match = /^export const (\w+) = createServerFn\(\{ method: "(\w+)" \}\)/.exec(line);
    if (match) found.push({ name: match[1], method: match[2], start: index });
  });
  return found.map((entry, index) => {
    const end = found[index + 1] ? found[index + 1].start : lines.length;
    return { ...entry, body: lines.slice(entry.start, end).join("\n") };
  });
}

function collect() {
  const rows = [];
  for (const file of readdirSync(LIB_DIR)
    .filter((name) => name.endsWith(".functions.ts"))
    .sort()) {
    const source = readFileSync(`${LIB_DIR}${file}`, "utf8");
    for (const fn of parseServerFns(source)) {
      rows.push({
        key: `${file}:${fn.name}`,
        file,
        name: fn.name,
        method: fn.method,
        body: fn.body,
        hasAuthz:
          AUTHZ_MARKERS.some((marker) => fn.body.includes(marker)) ||
          AUTHZ_PATTERNS.some((pattern) => pattern.test(fn.body)),
        middleware: /middleware\(\[requireSupabaseAuth\]\)/.test(fn.body),
      });
    }
  }
  return rows;
}

describe("server funksiya ruxsat qatlami", () => {
  const rows = collect();

  test("har bir yozuv amali rol yoki biznes tekshiruvidan o'tadi", () => {
    const ungated = rows
      .filter((row) => row.method !== "GET" && !row.hasAuthz && !PUBLIC_WRITE_FNS.has(row.key))
      .map((row) => row.key);
    expect(ungated).toEqual([]);
  });

  test("ruyxatdan tashqaridagi funksiylar haqiqatan mavjud va hali ochiq", () => {
    const stale = [...PUBLIC_WRITE_FNS].filter((key) => {
      const row = rows.find((entry) => entry.key === key);
      return !row || row.hasAuthz;
    });
    expect(stale).toEqual([]);
  });

  test("yozuv amallari faqat POST orqali keladi", () => {
    const unusual = rows
      .filter((row) => row.method !== "GET" && row.method !== "POST")
      .map((row) => `${row.key} (${row.method})`);
    expect(unusual).toEqual([]);
  });

  test("ochiq funksiylardan tashqari barchasi requireSupabaseAuth oladi", () => {
    const missingMiddleware = rows
      .filter(
        (row) =>
          !PUBLIC_WRITE_FNS.has(row.key) &&
          !PUBLIC_READ_FNS.has(row.key) &&
          !SESSION_ISSUING_FNS.has(row.key) &&
          !row.middleware,
      )
      .map((row) => row.key);
    expect(missingMiddleware).toEqual([]);
  });

  test("sessiya ochuvchi funksiylar ro'yxati eskirmagan", () => {
    for (const key of SESSION_ISSUING_FNS) {
      const row = rows.find((entry) => entry.key === key);
      expect(row, `bunday kirish nuqtasi yo'q: ${key}`).toBeDefined();
      expect(row.middleware).toBe(false);
      expect(row.hasAuthz).toBe(true);
    }
  });

  test("pul jadvallariga yozuv amali rol tekshiruvini chaqiradi", () => {
    const moneyFiles = [
      "payments.functions.ts",
      "finance.functions.ts",
      "payroll.functions.ts",
      "groups.functions.ts",
    ];
    const offenders = rows
      .filter((row) => moneyFiles.includes(row.file) && row.method !== "GET")
      .filter(
        (row) =>
          /(payments|expenses|payroll_statements|payroll_rules)"\)\.(insert|update|upsert|delete)/.test(
            row.body,
          ) &&
          !/requirePermission\(|requireFinanceAccess\(|requirePayrollAdmin\(|requireSuperAdmin\(/.test(
            row.body,
          ),
      )
      .map((row) => row.key);
    expect(offenders).toEqual([]);
  });

  /**
   * RLS chet biznesning qatorini ko'rsatmaydi, lekin bizning qatorimizga begona
   * FK ID'sini yozishga to'shmaydi — natijada qator bizniki bo'lib, bog'lamasi
   * begona biznesga ketadi. Shuning uchun FK ustunini yozuvchi har bir fayl
   * kamida bitta biznes bo'yicha tekshiruv (.eq("business_id")) qilishi shart.
   */
  const TENANT_FK_COLUMN =
    /\b(customer_id|assigned_member_id|service_id|product_id|employee_id|branch_id|category_id|course_id|group_id|order_id|lead_id|student_id)\s*:/;

  /** Bu fayldagi `service_id` — bazaning ustuni emas, Click to'lov tizimi parametri. */
  const FK_COLUMN_EXEMPT_FILES = new Set(["billing.functions.ts"]);

  test("FK ustunini yozuvchi fayl biznes bo'yicha tekshiruv qiladi", () => {
    const offenders = readdirSync(LIB_DIR)
      .filter((name) => name.endsWith(".functions.ts") && !FK_COLUMN_EXEMPT_FILES.has(name))
      .filter((name) => {
        const source = readFileSync(`${LIB_DIR}${name}`, "utf8");
        const writesRows = /\.(insert|update|upsert)\(/.test(source);
        return writesRows && TENANT_FK_COLUMN.test(source) && !source.includes('.eq("business_id"');
      });
    expect(offenders).toEqual([]);
  });

  /**
   * employees.user_id xodimni jamoa a'zosidagi tizim hisobiga bog'laydi.
   * Noto'g'ri yozilsa begona odamning yozuvlari shu xodimga yo'naltiriladi,
   * shuning uchun yozish faqat a'zolikni tekshirgan funksiya
   * orqali va xodim sahifasidagi oddiy tahrirdan alohida bo'lishi shart.
   */
  test("xodimni tizim hisobiga bog'lash shu biznes a'zoligini tekshiradi", () => {
    const source = readFileSync(`${LIB_DIR}employees.functions.ts`, "utf8");
    const fns = parseServerFns(source);

    const link = fns.find((fn) => fn.name === "linkEmployeeAccount");
    expect(link).toBeDefined();
    expect(link.body).toContain("requirePermission(");
    expect(link.body).toContain('"members.manage"');
    expect(link.body).toContain('.from("business_members")');
    expect(link.body).toContain('.eq("business_id", businessId)');
    expect(link.body).toContain('.eq("user_id", data.userId)');

    // «Faol» tugmasi va forma saqlashi user_id'ga tegmasligi kerak: aks holda
    // har tahrirda bog'lanish sezilmay yo'qoladi.
    const save = fns.find((fn) => fn.name === "saveEmployee");
    expect(save).toBeDefined();
    expect(save.body).not.toMatch(/user_id:/);
  });
});
