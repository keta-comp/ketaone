// @ts-nocheck
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, test } from "bun:test";

import en from "@/lib/i18n/en";
import kaa from "@/lib/i18n/kaa";
import ru from "@/lib/i18n/ru";
import { buildNavItems } from "@/lib/nav";
import {
  isTeacherRouteAllowed,
  splitAutoBusinesses,
  TEACHER_NAV_ROUTES,
  teacherLoginOutcome,
} from "@/lib/teacher-account";

const TABLES = { en, ru, kaa };

function source(path: string): string {
  return readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
}

/** Ikki marker orasidagi matn — qadam shu oraliqda bajarilishini tekshirish uchun. */
function sliceBetween(text: string, from: string, to: string): string {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start + from.length);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return text.slice(start, end);
}

function translationKeys(text: string): string[] {
  const keys = new Set<string>();
  const re = /\bt\(\s*"((?:[^"\\]|\\.)*)"/g;
  let match;
  while ((match = re.exec(text))) keys.add(JSON.parse(`"${match[1]}"`));
  return [...keys];
}

describe("ustoz kirishi: ish joyi va rol yadrodan tekshiriladi", () => {
  test("teacher roli o'z biznesiga tushganda kirish ochiq", () => {
    expect(teacherLoginOutcome("biz-1", "teacher")).toEqual({ status: "allowed", businessId: "biz-1" });
  });

  test("ish joyi bo'lmasa — hech qanday ruxsat yo'q (bog'lanmagan hisob)", () => {
    expect(teacherLoginOutcome(null, "teacher")).toEqual({ status: "no_workspace" });
    expect(teacherLoginOutcome("", "teacher")).toEqual({ status: "no_workspace" });
  });

  test("boshqa rol — parol to'g'ri bo'lsa ham bu sahifa yopiq", () => {
    expect(teacherLoginOutcome("biz-1", "owner")).toEqual({ status: "other_role", role: "owner" });
    expect(teacherLoginOutcome("biz-1", "manager")).toEqual({ status: "other_role", role: "manager" });
    expect(teacherLoginOutcome("biz-1", null)).toEqual({ status: "other_role", role: null });
  });
});

describe("ro'yxatdan o'tish triggeri ochgan bo'sh bizneslar", () => {
  test("bitta o'zi a'zo bo'lgan biznes — xavfsiz o'chiriladi", () => {
    expect(splitAutoBusinesses([{ id: "b1", memberCount: 1 }])).toEqual({
      removable: ["b1"],
      kept: [],
    });
  });

  test("ichida qo'shimcha a'zo bor biznes qimirlamaydi — bu begona ish", () => {
    const rows = [
      { id: "b1", memberCount: 1 },
      { id: "b2", memberCount: 3 },
      { id: "b3", memberCount: 0 },
    ];
    expect(splitAutoBusinesses(rows)).toEqual({ removable: ["b1"], kept: ["b2", "b3"] });
  });

  test("bo'sh ro'yxat — hech narsa o'chirilmaydi", () => {
    expect(splitAutoBusinesses([])).toEqual({ removable: [], kept: [] });
  });
});

describe("ustoz menyusida faqat o'z bo'limlari qoladi", () => {
  const school = {
    industry: "oquv",
    role: "teacher",
    branchCount: 0,
    config: { presetId: "oquv", modules: [] },
  };

  test("ruxsat etilgan manzillar ro'yxati", () => {
    for (const to of TEACHER_NAV_ROUTES) expect(isTeacherRouteAllowed(to)).toBe(true);
    expect(isTeacherRouteAllowed("/dashboard/payments")).toBe(false);
    expect(isTeacherRouteAllowed("/dashboard/settings")).toBe(false);
    expect(isTeacherRouteAllowed("/dashboard/team")).toBe(false);
  });

  test("teacher roliga butun sidebar shu uch manzildan iborat", () => {
    const paths = buildNavItems(school).map((item) => item.to);
    expect(paths).toEqual([...TEACHER_NAV_ROUTES]);
  });

  test("ega o'z menyusini to'liq ko'radi — chegaraga tegilmadi", () => {
    const paths = buildNavItems({ ...school, role: "owner" }).map((item) => item.to);
    expect(paths).toContain("/dashboard/customers");
    expect(paths).toContain("/dashboard/settings");
    expect(paths.length).toBeGreaterThan(TEACHER_NAV_ROUTES.length);
  });

  test("sozlangan CRM moduli ustoz menyusini kengaytira olmaydi", () => {
    const items = buildNavItems({
      ...school,
      config: {
        presetId: "oquv",
        modules: [{ key: "mijozlar", label: "Mijozlar", icon: "users", link: "/dashboard/customers" }],
      },
    });
    expect(items.map((item) => item.to)).toEqual([...TEACHER_NAV_ROUTES]);
  });
});

describe("hisob ochish va kirish oqimi ulangan", () => {
  const fns = source("./teacher-account.functions.ts");
  const server = source("./teacher-account.server.ts");
  const route = source("../routes/ustoz.tsx");
  const dialog = source("../components/app/TeacherAccountDialog.tsx");
  const team = source("../routes/_authenticated/dashboard.team.tsx");
  const employeesPage = source("../routes/_authenticated/dashboard.employees.tsx");
  const authServer = source("./auth.server.ts");

  test("hisob ochish faqat members.manage — menejer ocholmaydi", () => {
    const handler = sliceBetween(fns, "export const createTeacherAccount", "export const teacherSignIn");
    expect(handler).toContain('"members.manage"');
    expect(handler).toContain("Ustoz hisobini faqat egasi yoki admin ochadi.");
  });

  test("band email rad etiladi — mavjud hisobning paroli o'zgarmaydi", () => {
    const handler = sliceBetween(fns, "export const createTeacherAccount", "export const teacherSignIn");
    expect(handler).toContain("await authUserExists(email)");
    expect(handler).toContain("Bu email allaqachon KetaOne");
  });

  test("ochilgan sessiya a'zolik yozuvidan oldin yopiladi — eganing brauzeriga tushmaydi", () => {
    const handler = sliceBetween(fns, "export const createTeacherAccount", "export const teacherSignIn");
    const beforeMembership = sliceBetween(handler, "await dropSession(account.cookie)", "attachTeacherMember");
    expect(beforeMembership).toContain("clearAutoFoundedBusinesses(account.userId)");
  });

  test("baza yozuvi buzilsa hisob qaytarib o'chiriladi", () => {
    const rollback = sliceBetween(fns, "} catch (error) {", "return { ok: true, email");
    expect(rollback).toContain("deleteAccount(account.userId)");
    expect(fns).toContain('await import("./super-admin.server")');
  });

  test("xodimni bog'lash shu biznes ichida tekshiriladi", () => {
    const link = sliceBetween(fns, "if (data.employeeId) {", "const { logActivity }");
    expect(link).toContain('.eq("business_id", businessId)');
    expect(link).toContain("Xodim topilmadi");
  });

  test("kirishda rad etilsa ochilgan sessiya yopiladi, faqat ruxsat berilsa qabul qilinadi", () => {
    const handler = sliceBetween(fns, "export const teacherSignIn", "adoptSession(session.cookie)");
    expect(handler).toContain("await dropSession(session.cookie)");
    expect(handler).toContain("outcome.status !== \"allowed\"");
    expect(fns).toContain("adoptSession(session.cookie);");
  });

  test("kirish funksiyasi ommaviy — auth middleware'siz", () => {
    const block = sliceBetween(fns, "export const teacherSignIn", ".handler(");
    expect(block).not.toContain(".middleware(");
  });

  test("a'zolik platforma roli bilan yoziladi — RLS INSERT siyosati yo'q", () => {
    expect(server).toContain("serviceClient()");
    expect(server).toContain('from("business_members")');
    expect(server).toContain('role: "teacher"');
  });

  test("bo'sh bizneslar bir tranzaksiyada, owner_id sharti bilan o'chiriladi", () => {
    expect(server).toContain("ownerSql().begin(");
    expect(server).toContain("and owner_id = ${userId}::uuid");
    expect(server).toContain("Bu email boshqa biznesga ulangan");
  });

  test("adoptSession yozadi, dropSession sessiyani yopadi", () => {
    expect(authServer).toContain("export function adoptSession(");
    expect(authServer).toContain("export async function dropSession(");
    expect(sliceBetween(authServer, "export function adoptSession(", "export async function dropSession("))
      .toContain("persist(cookie)");
  });

  test("/ustoz sahifasi ommaviy: ssr yo'q, indekslanmaydi, avtorizatsiya talab qilmaydi", () => {
    expect(route).toContain('createFileRoute("/ustoz")');
    expect(route).toContain("ssr: false");
    expect(route).toContain('robots: "noindex,follow"');
    expect(route).toContain("teacherSignIn");
    expect(route).toContain('TEACHER_HOME = "/dashboard/groups"');
    expect(route).not.toContain("createFileRoute(\"/_authenticated");
  });

  test("sahifaga kirgan ustoz parolini o'zi almashtiradi", () => {
    expect(route).toContain("changeOwnPassword");
    // Asosiy `/auth` oqimi bu sahifada ishlamaydi: parolni tekshirish faqat
    // `teacherSignIn` orqali — shunda rol darhol tekshiriladi.
    expect(route).not.toContain("signInWithPassword");
  });

  test("dialog havolani ko'rsatadi va faqat bog'lanmagan xodimlarni taklif qiladi", () => {
    expect(dialog).toContain("createTeacherAccount");
    expect(dialog).toContain("/ustoz");
    expect(dialog).toContain("filter((staff) => !staff.user_id)");
    expect(dialog).toContain("crypto.getRandomValues");
  });

  test("tugma faqat o'quv markazi + admin/ega uchun ko'rinadi", () => {
    expect(team).toContain("isEducationPreset(presetId)");
    expect(sliceBetween(team, "const teacherAccounts =", "<TeacherAccountDialog")).toContain("isAdmin");
    expect(team).toContain("<TeacherAccountDialog");
  });

  test("Xodimlar sahifasidagi «Kirish hisobi» o'quv markazida ham ochiladi", () => {
    const gate = sliceBetween(employeesPage, "const showAccounts =", "useSectionTitle");
    expect(gate).toContain("isEducation");
    expect(gate).toContain("isMedicalPreset(presetId)");
    expect(gate).toContain("isAdmin === true");
    expect(employeesPage).toContain("canCreateTeacherAccount={isEducation}");
  });

  test("ustoz hisobi xodim qatoridan ochiladi — qator allaqachon bog'langan bo'lmasin", () => {
    const trigger = sliceBetween(employeesPage, "{canCreateTeacherAccount &&", "<TeacherAccountDialog");
    expect(trigger).toContain("!employee.user_id");
    expect(trigger).toContain("setTeacherOpen(true)");
    const accountDialog = sliceBetween(employeesPage, "<TeacherAccountDialog", "/>");
    // Dialog shu xodimga qulflanadi: id va ism beriladi, qayta tanlanmaydi.
    expect(accountDialog).toContain("employee={{ id: employee.id, fullName: employee.full_name");
    expect(accountDialog).toContain('invalidateQueries({ queryKey: ["employees"] })');
  });

  test("qulflangan dialog xodim ro'yxatini so'ramaydi va tanlovni ko'rsatmaydi", () => {
    expect(dialog).toContain("enabled: open && !employee");
    expect(dialog).toContain("{!employee ? (");
    expect(dialog).toContain("onCreated?.()");
    expect(dialog).toContain('useState(employee?.fullName ?? "")');
    expect(dialog).toContain("employeeId: employeeId === NO_EMPLOYEE ? null : employeeId");
  });
});

describe("ustoz ish ekrani va davomati faqat o'z ma'lumotini oladi", () => {
  const attendanceFns = source("./attendance.functions.ts");
  const attendancePage = source("../routes/_authenticated/dashboard.attendance.tsx");
  const indexPage = source("../routes/_authenticated/dashboard.index.tsx");

  test("kun javobi cheklangan rolni belgilaydi", () => {
    const day = sliceBetween(attendanceFns, "export const getAttendanceDay", "export const setAttendanceMark");
    expect(day).toContain("restricted: !scope.unrestricted");
  });

  test("ustoz sahifasi ochilganda birinchi o'z guruhi tanlanadi", () => {
    const picker = sliceBetween(attendancePage, "const ownGroup =", "const applyLocal");
    expect(picker).toContain("day.data?.restricted");
    expect(picker).toContain("day.data.groups[0]?.id");
    expect(picker).toContain("setSelection((current) => (current ? current : { id: ownGroup }))");
  });

  test("ustozga «Barchasi» tugmasi ko'rsatilmaydi, bo'sh ro'yxat ham o'z guruhi bilan izohlanadi", () => {
    expect(attendancePage).toContain("hideAll={scopedRoster}");
    expect(attendancePage).toContain("restricted === true");
    const chips = sliceBetween(attendancePage, "const chips = [", "...groups.map");
    expect(chips).toContain("hideAll ? [] :");
    const empty = sliceBetween(attendancePage, "<EmptyState", "<AttendanceReport");
    expect(empty).toContain("Sizga biriktirilgan guruh yo‘q — guruhni ega yoki admin belgilaydi.");
    expect(empty).toContain("/dashboard/groups");
    for (const [lang, table] of Object.entries(TABLES)) {
      expect(
        Object.prototype.hasOwnProperty.call(table, "Sizga biriktirilgan guruh yo‘q — guruhni ega yoki admin belgilaydi."),
        `${lang} yetishmaydi`,
      ).toBe(true);
    }
  });

  test("tanlangan guruh tugmasi ajralib turadi — kaliti tugma kaliti bilan bir xil", () => {
    const key = sliceBetween(attendancePage, "const scope =", "const dayKey");
    expect(key).toContain("`g:${groupId}`");
    expect(key).toContain("`n:${groupName}`");
  });

  test("rol sahifa chiqarilmasdan oldin ma'lum — ustoz biznes pullari umuman so'ralmaydi", () => {
    const entry = sliceBetween(indexPage, "export const Route = createFileRoute", "function TeacherOverview(");
    expect(entry).toContain("loader: async () => ({ role: (await getMyCrmConfig()).role })");
    expect(entry).toContain('role === "teacher" ? <TeacherOverview /> : <Overview />');
  });

  test("ustoz ish ekrani faqat o'ziga qisqartirilgan ma'lumotdan tuziladi", () => {
    const view = sliceBetween(indexPage, "function TeacherOverview(", "function Overview(");
    expect(view).toContain("getEducationOverview");
    for (const leak of [
      "getDashboardKpis",
      "getBookingSummary",
      "listOrders",
      "getWidgetStats",
      "getMedicalDoctorActivity",
      "listUpcomingRecalls",
    ]) {
      expect(view, `ustoz ekrani so'ramaydi: ${leak}`).not.toContain(leak);
    }
    // Pul ko'rsatkichlari uning guruhlari oyliklaridan olinadi.
    expect(view).toContain("data.tuition.collected");
    expect(view).toContain("data.tuition.debt");
  });

  test("ustoz ekrani ruxsat etilmagan bo'limlarga havola bermaydi", () => {
    const view = sliceBetween(indexPage, "function TeacherOverview(", "function Overview(");
    for (const to of ["/dashboard/payments", "/dashboard/finance", "/dashboard/customers", "/dashboard/tasks"]) {
      expect(view, `yopiq manzil: ${to}`).not.toContain(to);
    }
    expect(view).toContain('to="/dashboard/groups"');
    expect(view).toContain('to="/dashboard/attendance"');
  });

  test("ustoz ekranidagi matnlar uchta lug'atda ham bor", () => {
    const view = sliceBetween(indexPage, "function TeacherOverview(", "function Overview(");
    for (const key of translationKeys(view)) {
      for (const [lang, table] of Object.entries(TABLES)) {
        expect(Object.prototype.hasOwnProperty.call(table, key), `${lang} yetishmaydi: ${key}`).toBe(true);
      }
    }
  });
});

describe("ustoz qatlamidagi barcha matnlar tarjima qilingan", () => {
  const employeesPage = source("../routes/_authenticated/dashboard.employees.tsx");
  const files = [
    source("../routes/ustoz.tsx"),
    source("../components/app/TeacherAccountDialog.tsx"),
    source("../routes/_authenticated/dashboard.team.tsx"),
    // Xodimlar sahifasidan faqat «Kirish hisobi» bo'limi: qolgan qismdagi
    // `{term}` kaliti so'zlikka yetib borishdan oldin atama bilan almashtiriladi.
    sliceBetween(employeesPage, "function AccountEditor(", "function TimeOffEditor("),
  ];

  test("har bir t() kaliti uchta lug'atda ham bor", () => {
    for (const text of files) {
      for (const key of translationKeys(text)) {
        for (const [lang, table] of Object.entries(TABLES)) {
          expect(Object.prototype.hasOwnProperty.call(table, key), `${lang} yetishmaydi: ${key}`).toBe(true);
        }
      }
    }
  });

  test("kirish manzili bir joyda — sahifa va funksiya bir xil havolani beradi", () => {
    expect(source("./teacher-account.functions.ts")).toContain('TEACHER_SIGN_IN_PATH = "/ustoz"');
    expect(source("../components/app/TeacherAccountDialog.tsx")).toContain("`${window.location.origin}/ustoz`");
  });
});
