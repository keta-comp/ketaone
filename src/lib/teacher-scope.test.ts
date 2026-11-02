// @ts-nocheck
/**
 * O‘qituvchi ko‘rish chegarasi testlari.
 *
 * Bu yerda ikki narsa tekshiriladi: sof qisqartirish funksiyalari (qaysi guruh
 * ko‘rinadi) va server tomonidagi ID zanjiri (login → employees.user_id →
 * study_groups.teacher_id). Zanjirning har bir uzilishi fail-closed bo‘lishi
 * kerak — bog‘lanmagan hisob hech narsa ko‘rmaydi, aks holda «o‘qituvchi faqat
 * o‘z guruhlarini ko‘radi» degani shunchaki UI ko‘rinishi bo‘lib qoladi.
 */
import { describe, expect, test } from "bun:test";

import {
  filterScopedGroups,
  fullScope,
  ownGroupScope,
  scopeAllows,
  scopedStudentIds,
} from "./teacher-scope";
import { resolveStudyScope, studyScopeFor, studyStudentIds } from "./teacher-scope.server";

const GROUPS = [
  { id: "g1", business_id: "b1", teacher_id: "e1" },
  { id: "g2", business_id: "b1", teacher_id: "e2" },
  { id: "g3", business_id: "b2", teacher_id: "e1" },
];
const EMPLOYEES = [
  { id: "e1", business_id: "b1", user_id: "u1" },
  { id: "e2", business_id: "b1", user_id: "u2" },
];
const MEMBERS = [
  { group_id: "g1", student_id: "s1", business_id: "b1", status: "active" },
  { group_id: "g1", student_id: "s2", business_id: "b1", status: "active" },
  { group_id: "g2", student_id: "s3", business_id: "b1", status: "active" },
  { group_id: "g1", student_id: "s4", business_id: "b1", status: "left" },
];

/** Talablarni eslab, javob qaytaruvdan-so‘rov mijoz: `.eq()/.in()` filtrlari haqiqiy ustunlar ustida ishlaydi. */
function fakeClient(rowsByTable, role = "teacher") {
  const calls = [];
  const match = (rows, filters) =>
    rows.filter((row) =>
      filters.every(([column, value]) =>
        Array.isArray(value) ? value.includes(row[column]) : row[column] === value,
      ),
    );

  const builder = (table, filters) => {
    const api = {};
    for (const method of ["select", "limit", "order"]) api[method] = () => api;
    for (const method of ["eq", "in", "neq"]) {
      api[method] = (column, value) => {
        filters.push([column, value]);
        return api;
      };
    }
    api.maybeSingle = async () => {
      calls.push({ table, filters });
      const found = match(rowsByTable[table] ?? [], filters);
      return { data: found[0] ?? null, error: null };
    };
    api.then = (resolve) => {
      calls.push({ table, filters });
      resolve({ data: match(rowsByTable[table] ?? [], filters), error: null });
    };
    return api;
  };

  return {
    calls,
    from: (table) => builder(table, []),
    rpc: async (name) => ({ data: name === "business_role" ? role : null, error: null }),
  };
}

const tables = { employees: EMPLOYEES, study_groups: GROUPS, group_members: MEMBERS };

describe("o‘qituvchi chegarasi (sof qisqartirish)", () => {
  test("cheklovsiz rol — hech narsa o‘zgarmaydi", () => {
    const scope = fullScope();
    const groups = [{ id: "g1" }, { id: "g2" }];
    expect(scopeAllows(scope, "g1")).toBe(true);
    expect(scopeAllows(scope, null)).toBe(true);
    expect(scopeAllows(scope, undefined)).toBe(true);
    expect(filterScopedGroups(scope, groups)).toEqual(groups);
    expect(scopedStudentIds(scope, MEMBERS)).toBeNull();
  });

  test("guruh ID‘si ro‘yxatdan tashqarida bo‘lsa — yo‘l yo‘q", () => {
    const scope = ownGroupScope(["g1"]);
    expect(scopeAllows(scope, "g1")).toBe(true);
    expect(scopeAllows(scope, "g2")).toBe(false);
    expect(scopeAllows(scope, null)).toBe(false);
    expect(filterScopedGroups(scope, [{ id: "g1" }, { id: "g2" }])).toEqual([{ id: "g1" }]);
  });

  test("bo‘sh chegara — guruh ham, o‘quvchi ham ko‘rinmaydi", () => {
    const scope = ownGroupScope([]);
    expect(filterScopedGroups(scope, [{ id: "g1" }])).toEqual([]);
    expect(scopedStudentIds(scope, MEMBERS)).toEqual(new Set());
  });

  test("o‘quvchilar faqat chegaradagi guruhlaridan yig‘iladi", () => {
    // Roster chaqiruvchidan faol a'zolar bilan keladi (status so‘rovda
    // qisqartiriladi) — bu funksiya faqat guruh chegarasiga qaraydi.
    const roster = [
      { group_id: "g1", student_id: "s1" },
      { group_id: "g2", student_id: "s3" },
    ];
    expect([...scopedStudentIds(ownGroupScope(["g1"]), roster)]).toEqual(["s1"]);
    expect([...scopedStudentIds(ownGroupScope(["g1", "g2"]), roster)]).toEqual(["s1", "s3"]);
  });
});

describe("o‘qituvchi chegarasi (ID zanjiri)", () => {
  test("teacher — faqat o‘zi yuritadigan guruhlar, o‘z biznesi ichida", async () => {
    const scope = await resolveStudyScope(fakeClient(tables), "b1", "u1", "teacher");
    expect(scope.unrestricted).toBe(false);
    expect([...scope.groupIds]).toEqual(["g1"]);
  });

  test("xodimga bog‘lanmagan teacher — fail-closed, bo‘sh to‘plam", async () => {
    const scope = await resolveStudyScope(fakeClient(tables), "b1", "u9", "teacher");
    expect(scope.unrestricted).toBe(false);
    expect([...scope.groupIds]).toEqual([]);
  });

  test("teacher bo‘lmagan rol — butun biznes, qo‘shimcha so‘rov yo‘q", async () => {
    const client = fakeClient(tables, "manager");
    const scope = await resolveStudyScope(client, "b1", "u1", "manager");
    expect(scope.unrestricted).toBe(true);
    expect(client.calls).toEqual([]);
  });

  test("studyScopeFor rolni o‘zidan o‘qib, zanjirni bir xil yig‘adi", async () => {
    const teacher = await studyScopeFor(fakeClient(tables, "teacher"), "b1", "u2");
    expect([...teacher.groupIds]).toEqual(["g2"]);
    const owner = await studyScopeFor(fakeClient(tables, "owner"), "b1", "u2");
    expect(owner.unrestricted).toBe(true);
  });

  test("o‘quvchi ro‘yxati: cheglov yo‘qda null, borida faqat o‘z guruhlarining faol a'zolari", async () => {
    const client = fakeClient(tables);
    expect(await studyStudentIds(client, "b1", fullScope())).toBeNull();
    expect(await studyStudentIds(client, "b1", ownGroupScope([]))).toEqual([]);
    expect(
      await studyStudentIds(client, "b1", await resolveStudyScope(client, "b1", "u1", "teacher")),
    ).toEqual(["s1", "s2"]);
  });
});
