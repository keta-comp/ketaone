/**
 * Ish ekrani uchun «qayta kelishi kutilayotgan bemorlar» ro'yxati.
 *
 * Tibbiy CRM yozuvidagi «Qayta ko'rik sanasi» maydoni o'qiladi — shu yozuvlar
 * `recall.server.ts` skaneriga ham manba. Tibbiy ma'lumot bo'lgani uchun
 * `medical.view` bo'lmagan xodim bo'sh ro'yxat oladi.
 */
import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { type CrmConfigData } from "./crm-config";
import { asData, localDateKey } from "./reminders";
import { RECALL_LOOKBACK_DAYS, dayDiff, recallOf } from "./recall";
import { isMedicalPreset, readStoredConfig, resolvePresetId } from "./presets";
import { can, type MemberRole } from "./roles";
import { requireBusinessId } from "./tenant.server";

export interface RecallListItem {
  record_id: string;
  patient_id: string | null;
  patient_name: string;
  recall_date: string;
  module_label: string;
  /** Necha kun kechikkan (0 — bugun kelishi kerak). */
  late_days: number;
  /** Eslatma qachon ketgan; yo'q bo'lsa — hali ketmagan. */
  reminded_at: string | null;
}

export const listUpcomingRecalls = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(
  async ({ context }): Promise<RecallListItem[]> => {
    const businessId = await requireBusinessId(context.supabase);
    const { data: cfgRow } = await context.supabase
      .from("crm_configs")
      .select("industry, config")
      .eq("business_id", businessId)
      .maybeSingle();
    if (!cfgRow) return [];
    const config = readStoredConfig(cfgRow.industry, cfgRow.config as unknown as CrmConfigData);
    const presetId = resolvePresetId(null, config.presetId);
    if (!isMedicalPreset(presetId)) return [];
    const { data: role } = await context.supabase.rpc("business_role", { _business_id: businessId });
    if (!can(role as MemberRole | null, "medical.view")) return [];

    const { data: rows, error } = await context.supabase
      .from("crm_records")
      .select("id, module_key, data")
      .eq("business_id", businessId)
      .not("data->>qayta_korik", "is", null)
      .limit(1000);
    if (error) return [];

    const todayKey = localDateKey(new Date());
    const labels = new Map(config.modules.map((module) => [module.key, module.label]));
    const items: RecallListItem[] = [];
    for (const row of (rows ?? []) as unknown as { id: string; module_key: string; data: unknown }[]) {
      const info = recallOf(row.data);
      if (!info.date) continue;
      const late = dayDiff(info.date, todayKey);
      if (!Number.isFinite(late) || late < 0 || late > RECALL_LOOKBACK_DAYS) continue;
      const sentAt = asData(row.data)["recall_sent_at"];
      items.push({
        record_id: row.id,
        patient_id: info.patientId,
        patient_name: info.patientName || "Bemor",
        recall_date: info.date,
        module_label: labels.get(row.module_key) ?? row.module_key,
        late_days: late,
        reminded_at: typeof sentAt === "string" ? sentAt : null,
      });
    }
    // Eng kech qolgan bemor birinchi bo'lib ko'rinsa, qabulxona nimadan boshlashni biladi.
    return items.sort((a, b) => b.late_days - a.late_days).slice(0, 30);
  },
);
