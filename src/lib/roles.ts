// Browser-safe role model for business members. Mirrors the app_role enum in Postgres.
export type MemberRole = "owner" | "admin" | "manager" | "receptionist" | "cashier" | "teacher";

export const MEMBER_ROLES: MemberRole[] = ["owner", "admin", "manager", "receptionist", "cashier", "teacher"];

/** Assignable through the team UI — owner is granted only by founding or transfer. */
export const ASSIGNABLE_ROLES: MemberRole[] = ["admin", "manager", "receptionist", "cashier", "teacher"];

export const ROLE_LABELS: Record<MemberRole, string> = {
  owner: "Ega",
  admin: "Admin",
  manager: "Menejer",
  receptionist: "Qabul",
  cashier: "Kassir",
  teacher: "O‘qituvchi",
};

export type Permission =
  | "members.manage"
  | "settings.manage"
  | "finance.view"
  | "customers.delete"
  | "catalog.manage"
  | "sales.manage"
  | "appointments.manage"
  | "attendance.manage"
  | "reports.export"
  | "medical.view";

const OWNER_ADMIN: Permission[] = [
  "members.manage",
  "settings.manage",
  "finance.view",
  "customers.delete",
  "catalog.manage",
  "sales.manage",
  "appointments.manage",
  "attendance.manage",
  "reports.export",
  "medical.view",
];

const PERMISSIONS: Record<MemberRole, Permission[]> = {
  owner: OWNER_ADMIN,
  admin: OWNER_ADMIN,
  manager: [
    "finance.view",
    "customers.delete",
    "catalog.manage",
    "sales.manage",
    "appointments.manage",
    "attendance.manage",
    "reports.export",
    "medical.view",
  ],
  receptionist: ["appointments.manage", "sales.manage", "attendance.manage"],
  cashier: ["sales.manage"],
  // O‘qituvchi — faqat o‘z guruhlarida davomat belgilaydi; maosh, mijoz bazasi,
  // sozlama va eksportga chiqishi yo‘q. Guruh chegarasi server tomonida qo‘yiladi.
  teacher: ["attendance.manage"],
};

export function can(role: MemberRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return PERMISSIONS[role]?.includes(permission) ?? false;
}

export function isAdminRole(role: MemberRole | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

/**
 * Faqat biznes egasi — administrator ham emas. Buzib bo'lmaydigan yoki mijoz
 * ma'lumotini butunlay o'chiradigan amallar shu rolga qoldiriladi.
 */
export function isOwnerRole(role: MemberRole | null | undefined): boolean {
  return role === "owner";
}

/** A role change that would remove management access from the last owner/admin is forbidden. */
export function isDemotionBelow(current: MemberRole, next: MemberRole): boolean {
  return isAdminRole(current) && !isAdminRole(next);
}
