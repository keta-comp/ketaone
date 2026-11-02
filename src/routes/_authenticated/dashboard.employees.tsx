import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CalendarX2, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/app/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { listBranches } from "@/lib/branches.functions";
import {
  addTimeOff,
  deleteEmployee,
  deleteTimeOff,
  deleteWorkSchedule,
  getEmployeeServices,
  getWorkSchedule,
  linkEmployeeAccount,
  listEmployees,
  listStaffAccounts,
  listTimeOff,
  saveEmployee,
  saveWorkSchedule,
  setEmployeeServices,
} from "@/lib/employees.functions";
import { listServices } from "@/lib/appointments.functions";
import { getTeam } from "@/lib/members.functions";
import { intlLocale, t } from "@/lib/i18n";
import { ROLE_LABELS } from "@/lib/roles";
import { isMedicalPreset } from "@/lib/presets";
import { useSectionTitle, useTerminology } from "@/lib/terminology";
import { friendlyError } from "@/lib/friendly-error";

export const Route = createFileRoute("/_authenticated/dashboard/employees")({
  head: () => ({
    meta: [
      { title: t("Xodimlar — KetaOne") },
      { name: "description", content: t("Xodimlar, ularning malakasi va ish jadvali.") },
      { property: "og:title", content: t("Xodimlar — KetaOne") },
      { property: "og:description", content: t("Xodimlar, ularning malakasi va ish jadvali.") },
    ],
  }),
  component: EmployeesPage,
});

const WEEKDAYS = [
  { value: 1, label: "Dushanba" },
  { value: 2, label: "Seshanba" },
  { value: 3, label: "Chorshanba" },
  { value: 4, label: "Payshanba" },
  { value: 5, label: "Juma" },
  { value: 6, label: "Shanba" },
  { value: 7, label: "Yakshanba" },
];

function ScheduleEditor({ employeeId }: { employeeId: string }) {
  const queryClient = useQueryClient();
  const fetchSchedule = useServerFn(getWorkSchedule);
  const save = useServerFn(saveWorkSchedule);
  const remove = useServerFn(deleteWorkSchedule);

  const schedule = useQuery({
    queryKey: ["work-schedule", employeeId],
    queryFn: () => fetchSchedule({ data: { employeeId } }),
  });

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ["work-schedule", employeeId] });

  const saveMutation = useMutation({
    mutationFn: (input: {
      id?: string;
      weekday: number;
      start_time: string;
      end_time: string;
      break_start: string | null;
      break_end: string | null;
    }) => save({ data: { employee_id: employeeId, ...input } }),
    onSuccess: () => {
      toast.success(t("Jadval saqlandi"));
      invalidate();
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Amalga oshmadi"))),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => invalidate(),
    onError: (error: unknown) => toast.error(friendlyError(error, t("Amalga oshmadi"))),
  });

  const rowsByWeekday = new Map((schedule.data ?? []).map((row) => [row.weekday, row]));

  return (
    <>
      <div className="grid gap-2 sm:hidden">
        {WEEKDAYS.map((day) => {
          const existing = rowsByWeekday.get(day.value);
          return (
            <div key={day.value} className="clay-panel p-4">
              <p className="font-medium">{t(day.label)}</p>
              <ScheduleCells
                layout="card"
                weekday={day.value}
                existing={existing}
                onSave={(input) => saveMutation.mutate(input)}
                onDelete={() => existing && removeMutation.mutate(existing.id)}
                pending={saveMutation.isPending || removeMutation.isPending}
              />
            </div>
          );
        })}
      </div>

      <div className="clay-panel hidden overflow-x-auto sm:block">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-4 py-3">{t("Kun")}</th>
              <th className="px-4 py-3">{t("Boshlanish")}</th>
              <th className="px-4 py-3">{t("Tugash")}</th>
              <th className="px-4 py-3">{t("Tanaffus")}</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {WEEKDAYS.map((day) => {
              const existing = rowsByWeekday.get(day.value);
              return (
                <tr key={day.value}>
                  <td className="px-4 py-3 font-medium">{t(day.label)}</td>
                  <ScheduleCells
                    weekday={day.value}
                    existing={existing}
                    onSave={(input) => saveMutation.mutate(input)}
                    onDelete={() => existing && removeMutation.mutate(existing.id)}
                    pending={saveMutation.isPending || removeMutation.isPending}
                  />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

type ScheduleRow = {
  id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  break_start: string | null;
  break_end: string | null;
};

function TimeField({
  layout,
  label,
  value,
  onChange,
  required,
}: {
  layout: "table" | "card";
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const input = (
    <Input
      type="time"
      className={layout === "card" ? "h-9 w-full" : "h-8 w-28"}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      required={required}
      aria-label={label}
    />
  );
  if (layout === "table") return input;
  return (
    <label className="grid gap-1 text-xs text-muted-foreground">
      {label}
      {input}
    </label>
  );
}

function ScheduleCells({
  weekday,
  existing,
  onSave,
  onDelete,
  pending,
  layout = "table",
}: {
  weekday: number;
  existing: ScheduleRow | undefined;
  onSave: (input: {
    id?: string;
    weekday: number;
    start_time: string;
    end_time: string;
    break_start: string | null;
    break_end: string | null;
  }) => void;
  onDelete: () => void;
  pending: boolean;
  layout?: "table" | "card";
}) {
  const [start, setStart] = useState(existing ? existing.start_time.slice(0, 5) : "09:00");
  const [end, setEnd] = useState(existing ? existing.end_time.slice(0, 5) : "18:00");
  const [breakStart, setBreakStart] = useState(existing?.break_start ? existing.break_start.slice(0, 5) : "");
  const [breakEnd, setBreakEnd] = useState(existing?.break_end ? existing.break_end.slice(0, 5) : "");

  const timeFields = (
    <>
      <TimeField layout={layout} label={t("Boshlanish")} value={start} onChange={setStart} required />
      <TimeField layout={layout} label={t("Tugash")} value={end} onChange={setEnd} required />
      <TimeField layout={layout} label={t("Tanaffus boshlanishi")} value={breakStart} onChange={setBreakStart} />
      <TimeField layout={layout} label={t("Tanaffus tugashi")} value={breakEnd} onChange={setBreakEnd} />
    </>
  );

  if (!existing) {
    const form = (
      <form
        className={layout === "card" ? "grid grid-cols-2 gap-2" : "flex items-center gap-2"}
        onSubmit={(event) => {
          event.preventDefault();
          onSave({
            weekday,
            start_time: start,
            end_time: end,
            break_start: breakStart || null,
            break_end: breakEnd || null,
          });
        }}
      >
        {timeFields}
        <Button type="submit" size="sm" disabled={pending} className={layout === "card" ? "col-span-2 w-full" : undefined}>
          {t("Qo'shish")}
        </Button>
      </form>
    );

    if (layout === "card") {
      return (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-muted-foreground">
            {t("Boshlanish")}: — · {t("Tugash")}: — · {t("Tanaffus")}: —
          </p>
          {form}
        </div>
      );
    }

    return (
      <>
        <td className="px-4 py-3 text-muted-foreground">—</td>
        <td className="px-4 py-3 text-muted-foreground">—</td>
        <td className="px-4 py-3 text-muted-foreground">—</td>
        <td className="px-4 py-3">{form}</td>
      </>
    );
  }

  const breakLabel =
    existing.break_start && existing.break_end
      ? `${existing.break_start.slice(0, 5)}–${existing.break_end.slice(0, 5)}`
      : "—";

  const form = (
    <form
      className={layout === "card" ? "grid grid-cols-2 gap-2" : "flex items-center gap-2"}
      onSubmit={(event) => {
        event.preventDefault();
        onSave({
          id: existing.id,
          weekday,
          start_time: start,
          end_time: end,
          break_start: breakStart || null,
          break_end: breakEnd || null,
        });
      }}
    >
      {timeFields}
      <Button
        type="submit"
        size="sm"
        variant="outline"
        disabled={pending}
        className={layout === "card" ? "col-span-2 w-full" : undefined}
      >
        {t("Saqlash")}
      </Button>
    </form>
  );

  const removeButton = (
    <Button variant="ghost" size="icon" aria-label={t("Jadvalni o'chirish")} onClick={onDelete} disabled={pending}>
      <Trash2 className="size-4 text-destructive" />
    </Button>
  );

  if (layout === "card") {
    return (
      <div className="mt-3 space-y-3">
        <div className="grid gap-1 text-xs text-muted-foreground">
          <p className="tabular-nums">
            {t("Boshlanish")}: <span className="text-foreground">{existing.start_time.slice(0, 5)}</span>
          </p>
          <p className="tabular-nums">
            {t("Tugash")}: <span className="text-foreground">{existing.end_time.slice(0, 5)}</span>
          </p>
          <p className="tabular-nums">
            {t("Tanaffus")}: <span className="text-foreground">{breakLabel}</span>
          </p>
        </div>
        {form}
        <div className="flex justify-end">{removeButton}</div>
      </div>
    );
  }

  return (
    <>
      <td className="px-4 py-3 tabular-nums">{existing.start_time.slice(0, 5)}</td>
      <td className="px-4 py-3 tabular-nums">{existing.end_time.slice(0, 5)}</td>
      <td className="px-4 py-3 tabular-nums">{breakLabel}</td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          {form}
          {removeButton}
        </div>
      </td>
    </>
  );
}

function ServicesEditor({ employeeId }: { employeeId: string }) {
  const queryClient = useQueryClient();
  const fetchServices = useServerFn(listServices);
  const fetchAssigned = useServerFn(getEmployeeServices);
  const assign = useServerFn(setEmployeeServices);

  const services = useQuery({ queryKey: ["services"], queryFn: () => fetchServices({ data: {} }) });
  const assigned = useQuery({
    queryKey: ["employee-services", employeeId],
    queryFn: () => fetchAssigned({ data: { employeeId } }),
  });

  const mutation = useMutation({
    mutationFn: (serviceIds: string[]) => assign({ data: { employeeId, serviceIds } }),
    onSuccess: () => {
      toast.success(t("Malaka saqlandi"));
      void queryClient.invalidateQueries({ queryKey: ["employee-services", employeeId] });
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Amalga oshmadi"))),
  });

  const current = new Set(assigned.data ?? []);
  const toggle = (serviceId: string) => {
    const next = new Set(current);
    if (next.has(serviceId)) next.delete(serviceId);
    else next.add(serviceId);
    mutation.mutate([...next]);
  };

  if (services.isPending || assigned.isPending) return <LoadingState />;

  return (
    <div className="clay-panel p-4">
      <p className="text-sm text-muted-foreground">{t("Xodim qaysi xizmatlarni bajara oladi?")}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {(services.data ?? []).map((service) => (
          <label key={service.id} className="flex items-center gap-2 text-sm">
            <Switch checked={current.has(service.id)} onCheckedChange={() => toggle(service.id)} />
            <span>{service.name}</span>
          </label>
        ))}
        {(services.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("Xizmatlar yo'q")}</p>
        ) : null}
      </div>
    </div>
  );
}

function AccountEditor({ employee }: { employee: { id: string; user_id: string | null; full_name: string } }) {
  const queryClient = useQueryClient();
  const fetchAccounts = useServerFn(listStaffAccounts);
  const link = useServerFn(linkEmployeeAccount);

  const [userId, setUserId] = useState(employee.user_id ?? "none");

  const accounts = useQuery({
    queryKey: ["staff-accounts"],
    queryFn: () => fetchAccounts({ data: {} }),
  });

  const mutate = useMutation({
    mutationFn: (value: string | null) => link({ data: { employeeId: employee.id, userId: value } }),
    onSuccess: () => {
      toast.success(t("Bog‘lanish saqlandi"));
      void queryClient.invalidateQueries({ queryKey: ["employees"] });
      void queryClient.invalidateQueries({ queryKey: ["staff-accounts"] });
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Amalga oshmadi"))),
  });

  const rows = accounts.data ?? [];
  const taken = new Set(
    rows
      .filter((row) => row.linked_employee_id && row.linked_employee_id !== employee.id)
      .map((row) => row.user_id),
  );
  const current = rows.find((row) => row.user_id === employee.user_id) ?? null;

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        {t("Xodim tizimga shu hisob bilan kiradi. Shifokor roli berganda u faqat o‘ziga yozilgan bemorlarni ko‘radi.")}
      </p>

      <div className="clay-panel grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <Label htmlFor="emp-account">{t("Kirish hisobi")}</Label>
          {accounts.isPending ? (
            <LoadingState label={t("Yuklanmoqda…")} />
          ) : accounts.error ? (
            <ErrorState error={accounts.error} onRetry={() => void accounts.refetch()} />
          ) : (
            <Select value={userId} onValueChange={setUserId}>
              <SelectTrigger id="emp-account">
                <SelectValue placeholder={t("Bog‘lanmagan")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("Bog‘lanmagan")}</SelectItem>
                {rows.map((row) => (
                  <SelectItem key={row.user_id} value={row.user_id} disabled={taken.has(row.user_id)}>
                    {row.full_name || row.email || t("A’zo")} — {t(ROLE_LABELS[row.role])}
                    {row.linked_to ? ` (${row.linked_to})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            disabled={mutate.isPending || userId === (employee.user_id ?? "none")}
            onClick={() => mutate.mutate(userId === "none" ? null : userId)}
          >
            {t("Saqlash")}
          </Button>
          {employee.user_id ? (
            <Button
              type="button"
              variant="outline"
              disabled={mutate.isPending}
              onClick={() => {
                setUserId("none");
                mutate.mutate(null);
              }}
            >
              {t("Bog‘lashni bekor qilish")}
            </Button>
          ) : null}
        </div>
      </div>

      {current ? (
        <p className="clay-inset rounded-2xl px-3 py-2 text-sm">
          {t("Hozir bog‘langan")}: {current.full_name || current.email} — {t(ROLE_LABELS[current.role])}
        </p>
      ) : employee.user_id ? (
        <p className="clay-inset rounded-2xl px-3 py-2 text-sm text-destructive">
          {t("Bog‘langan hisob jamoda qolmagan — avval uni Jamoadan qo‘shing.")}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{t("Bu xodim tizim hisobiga bog‘lanmagan.")}</p>
      )}
    </div>
  );
}

function TimeOffEditor({ employeeId }: { employeeId: string }) {
  const queryClient = useQueryClient();
  const fetchTimeOff = useServerFn(listTimeOff);
  const add = useServerFn(addTimeOff);
  const remove = useServerFn(deleteTimeOff);

  const [form, setForm] = useState({ starts_at: "", ends_at: "", reason: "" });

  const timeOff = useQuery({
    queryKey: ["time-off", employeeId],
    queryFn: () => fetchTimeOff({ data: { employeeId } }),
  });

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ["time-off", employeeId] });

  const addMutation = useMutation({
    mutationFn: () =>
      add({
        data: {
          employee_id: employeeId,
          starts_at: new Date(form.starts_at).toISOString(),
          ends_at: new Date(form.ends_at).toISOString(),
          reason: form.reason || undefined,
        },
      }),
    onSuccess: () => {
      toast.success(t("Ta'til qo'shildi"));
      setForm({ starts_at: "", ends_at: "", reason: "" });
      invalidate();
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Amalga oshmadi"))),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => invalidate(),
    onError: (error: unknown) => toast.error(friendlyError(error, t("Amalga oshmadi"))),
  });

  return (
    <div className="grid gap-3">
      <form
        className="clay-panel flex flex-wrap items-end gap-3 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          addMutation.mutate();
        }}
      >
        <div>
          <Label htmlFor="off-start">{t("Boshlanish")}</Label>
          <Input
            id="off-start"
            type="datetime-local"
            required
            value={form.starts_at}
            onChange={(event) => setForm({ ...form, starts_at: event.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="off-end">{t("Tugash")}</Label>
          <Input
            id="off-end"
            type="datetime-local"
            required
            value={form.ends_at}
            onChange={(event) => setForm({ ...form, ends_at: event.target.value })}
          />
        </div>
        <div className="min-w-40 flex-1">
          <Label htmlFor="off-reason">{t("Sabab")}</Label>
          <Input
            id="off-reason"
            value={form.reason}
            onChange={(event) => setForm({ ...form, reason: event.target.value })}
            placeholder={t("Ta'til, kasal, o'qish...")}
          />
        </div>
        <Button type="submit" disabled={addMutation.isPending}>
          {t("Ta'til qo'shish")}
        </Button>
      </form>

      {(timeOff.data ?? []).length > 0 ? (
        <>
          <div className="grid gap-2 sm:hidden">
            {(timeOff.data ?? []).map((off) => (
              <div key={off.id} className="clay-panel p-4">
                <p className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
                  <CalendarX2 className="size-4 shrink-0" />
                  <span>
                    {new Date(off.starts_at).toLocaleString(intlLocale())}
                    {" — "}
                    {new Date(off.ends_at).toLocaleString(intlLocale())}
                  </span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{off.reason || "—"}</p>
                <div className="mt-2 flex justify-end">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("Ta'tilni o'chirish")}
                    onClick={() => removeMutation.mutate(off.id)}
                    disabled={removeMutation.isPending}
                  >
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="clay-panel hidden overflow-x-auto sm:block">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-border">
              {(timeOff.data ?? []).map((off) => (
                <tr key={off.id}>
                  <td className="px-4 py-3">
                    <CalendarX2 className="mr-2 inline size-4 text-muted-foreground" />
                    <span className="tabular-nums">{new Date(off.starts_at).toLocaleString(intlLocale())}</span>
                    {" — "}
                    <span className="tabular-nums">{new Date(off.ends_at).toLocaleString(intlLocale())}</span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{off.reason || "—"}</td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("Ta'tilni o'chirish")}
                      onClick={() => removeMutation.mutate(off.id)}
                      disabled={removeMutation.isPending}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      ) : (
        <p className="px-1 text-sm text-muted-foreground">{t("Ta'tillar qayd etilmagan.")}</p>
      )}
    </div>
  );
}

function EmployeesPage() {
  const queryClient = useQueryClient();
  const { term, presetId } = useTerminology();
  const staff = term("employees");
  const fetchEmployees = useServerFn(listEmployees);
  const fetchBranches = useServerFn(listBranches);
  const fetchTeam = useServerFn(getTeam);
  const save = useServerFn(saveEmployee);
  const remove = useServerFn(deleteEmployee);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState({ full_name: "", position: "", phone: "", branch_id: "" });

  const employees = useQuery({
    queryKey: ["employees", "all"],
    queryFn: () => fetchEmployees({ data: { includeInactive: true } }),
  });
  const team = useQuery({ queryKey: ["team"], queryFn: () => fetchTeam() });
  const branches = useQuery({ queryKey: ["branches"], queryFn: () => fetchBranches({ data: {} }) });

  // Kirish hisobi — «har shifokor faqat o'z bemorlarini ko'radi» chegarasining
  // asosi: faqat tibbiy soha va faqat uni bog'lay oladigan egasi/admin ko'radi.
  const showAccounts = isMedicalPreset(presetId) && team.data?.isAdmin === true;
  useSectionTitle(staff.many);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["employees"] });
    void queryClient.invalidateQueries({ queryKey: ["appointments"] });
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          full_name: form.full_name,
          position: form.position || undefined,
          phone: form.phone || undefined,
          branch_id: form.branch_id ? form.branch_id : null,
        },
      }),
    onSuccess: () => {
      toast.success(t("{term} qo'shildi", { term: staff.one }));
      setForm({ full_name: "", position: "", phone: "", branch_id: "" });
      invalidate();
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Amalga oshmadi"))),
  });

  const toggleMutation = useMutation({
    mutationFn: (input: {
      id: string;
      full_name: string;
      position: string;
      phone: string;
      branch_id: string | null;
      is_active: boolean;
    }) => save({ data: input }),
    onSuccess: () => invalidate(),
    onError: (error: unknown) => toast.error(friendlyError(error, t("Amalga oshmadi"))),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: (_result, id) => {
      toast.success(t("{term} o'chirildi", { term: staff.one }));
      if (selectedId === id) setSelectedId(null);
      invalidate();
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Amalga oshmadi"))),
  });

  const selected = (employees.data ?? []).find((employee) => employee.id === selectedId) ?? null;

  return (
    <>
      <PageHeader
        title={staff.many}
        description={t("Ustalar, shifokorlar va qabul xodimlari — malaka, ish jadvali va ta'tillar.")}
      />

      <form
        className="clay-panel grid gap-3 p-4 sm:grid-cols-5"
        onSubmit={(event) => {
          event.preventDefault();
          saveMutation.mutate();
        }}
      >
        <div className="sm:col-span-2">
          <Label htmlFor="emp-name">{t("To'liq ism")}</Label>
          <Input
            id="emp-name"
            required
            value={form.full_name}
            onChange={(event) => setForm({ ...form, full_name: event.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="emp-position">{t("Lavozim")}</Label>
          <Input
            id="emp-position"
            value={form.position}
            onChange={(event) => setForm({ ...form, position: event.target.value })}
            placeholder={staff.one}
          />
        </div>
        <div>
          <Label htmlFor="emp-phone">{t("Telefon")}</Label>
          <Input
            id="emp-phone"
            value={form.phone}
            onChange={(event) => setForm({ ...form, phone: event.target.value })}
          />
        </div>
        <div className="flex flex-col gap-2 sm:col-span-5 sm:flex-row sm:items-end">
          {(branches.data ?? []).length > 0 ? (
            <div className="flex-1">
              <Label htmlFor="emp-branch">{t("Filial")}</Label>
              <Select
                value={form.branch_id}
                onValueChange={(value) => setForm({ ...form, branch_id: value === "none" ? "" : value })}
              >
                <SelectTrigger id="emp-branch">
                  <SelectValue placeholder={t("Filialsiz")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("Filialsiz")}</SelectItem>
                  {(branches.data ?? []).map((branch) => (
                    <SelectItem key={branch.id} value={branch.id}>
                      {branch.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <Button type="submit" disabled={saveMutation.isPending}>
            {t("Yangi {term}", { term: staff.one })}
          </Button>
        </div>
      </form>

      {employees.isPending ? (
        <LoadingState />
      ) : employees.error ? (
        <ErrorState error={employees.error} onRetry={() => void employees.refetch()} />
      ) : (employees.data ?? []).length === 0 ? (
        <EmptyState
          title={t("Hozircha {many} yo'q", { many: staff.many })}
          description={t("Bronlarni biriktirish uchun xodim qo'shing.")}
        />
      ) : (
        <>
          <div className="grid gap-2 sm:hidden">
            {(employees.data ?? []).map((employee) => {
              const branch = employee.branches as { name?: string } | null;
              return (
                <div
                  key={employee.id}
                  className={`clay-panel p-4${selectedId === employee.id ? " ring-2 ring-primary/40" : ""}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-medium">{employee.full_name}</p>
                      <p className="text-xs text-muted-foreground">{employee.phone || "—"}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">{t("Faol")}</span>
                      <Switch
                        checked={employee.is_active}
                        onCheckedChange={(checked) =>
                          toggleMutation.mutate({
                            id: employee.id,
                            full_name: employee.full_name,
                            position: employee.position,
                            phone: employee.phone,
                            branch_id: employee.branch_id,
                            is_active: checked,
                          })
                        }
                      />
                    </div>
                  </div>
                  <div className="mt-2 grid gap-1 text-xs text-muted-foreground">
                    <p>
                      {t("Lavozim")}: {employee.position || "—"}
                    </p>
                    <p>
                      {t("Filial")}: {branch?.name ?? "—"}
                    </p>
                  </div>
                  <div className="mt-2 flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("Jadval va malaka")}
                      onClick={() => setSelectedId(selectedId === employee.id ? null : employee.id)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t("Xodimni o'chirish")}
                      onClick={() => removeMutation.mutate(employee.id)}
                      disabled={removeMutation.isPending}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="clay-panel hidden overflow-x-auto sm:block">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3">{staff.one}</th>
                <th className="px-4 py-3">{t("Lavozim")}</th>
                <th className="px-4 py-3">{t("Filial")}</th>
                <th className="px-4 py-3">{t("Faol")}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(employees.data ?? []).map((employee) => {
                const branch = employee.branches as { name?: string } | null;
                return (
                  <tr key={employee.id} className={selectedId === employee.id ? "bg-primary/5" : undefined}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{employee.full_name}</p>
                      <p className="text-xs text-muted-foreground">{employee.phone || "—"}</p>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{employee.position || "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{branch?.name ?? "—"}</td>
                    <td className="px-4 py-3">
                      <Switch
                        checked={employee.is_active}
                        onCheckedChange={(checked) =>
                          toggleMutation.mutate({
                            id: employee.id,
                            full_name: employee.full_name,
                            position: employee.position,
                            phone: employee.phone,
                            branch_id: employee.branch_id,
                            is_active: checked,
                          })
                        }
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t("Jadval va malaka")}
                          onClick={() => setSelectedId(selectedId === employee.id ? null : employee.id)}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t("Xodimni o'chirish")}
                          onClick={() => removeMutation.mutate(employee.id)}
                          disabled={removeMutation.isPending}
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </>
      )}

      {selected ? (
        <div className="grid gap-4">
          <p className="text-sm font-medium">
            {t("Tanlangan xodim")}: {selected.full_name}
          </p>
          <Tabs defaultValue="schedule">
            <TabsList>
              <TabsTrigger value="schedule">{t("Ish jadvali")}</TabsTrigger>
              <TabsTrigger value="services">{t("Malaka")}</TabsTrigger>
              <TabsTrigger value="timeoff">{t("Ta'tillar")}</TabsTrigger>
              {showAccounts ? <TabsTrigger value="account">{t("Kirish hisobi")}</TabsTrigger> : null}
            </TabsList>
            <TabsContent value="schedule" className="mt-4">
              <ScheduleEditor employeeId={selected.id} />
            </TabsContent>
            <TabsContent value="services" className="mt-4">
              <ServicesEditor employeeId={selected.id} />
            </TabsContent>
            <TabsContent value="timeoff" className="mt-4">
              <TimeOffEditor employeeId={selected.id} />
            </TabsContent>
            {showAccounts ? (
              <TabsContent value="account" className="mt-4">
                <AccountEditor key={selected.id} employee={selected} />
              </TabsContent>
            ) : null}
          </Tabs>
        </div>
      ) : null}
    </>
  );
}
