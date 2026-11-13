/**
 * Guruhlar — o‘quv markazining ishchi obyekti.
 *
 * Guruh kursga (services) birinadi, o‘qituvchini, sig‘imni, dars kunlarini va
 * oylik narxni o‘zida saqlaydi. A'zolar ro'yxati shu yerda yuritiladi: o‘quvchi
 * qo'shilganda davomat ro'yxati va oylik to'lov shu guruh bo'yicha shakllanadi.
 */

import { Fragment, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Percent, Plus, Users, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/app/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { listEmployees } from "@/lib/employees.functions";
import { getTeam } from "@/lib/members.functions";
import { setTeacherPercent } from "@/lib/payroll.functions";
import { can } from "@/lib/roles";
import { listServices } from "@/lib/appointments.functions";
import { listCrmCustomers } from "@/lib/customers.functions";
import {
  GROUP_STATUS_LABELS,
  GROUP_STATUSES,
  WEEKDAY_LABELS,
  type GroupStatus,
  lessonDaysLabel,
  monthKey,
  monthLabel,
  parseLessonDays,
  seatsLeft,
  tuitionPrice,
} from "@/lib/groups";
import {
  addStudyGroupMembers,
  generateGroupTuition,
  getCourseDiscount,
  listStudyGroupMembers,
  listStudyGroups,
  payGroupTuition,
  removeStudyGroupMember,
  saveCourseDiscount,
  saveStudyGroup,
  setStudyGroupMemberPrice,
} from "@/lib/groups.functions";
import { crmLabel, PAYMENT_METHODS } from "@/lib/crm-core";
import { t } from "@/lib/i18n";
import { useSectionVisibility } from "@/lib/section-visibility";
import { useSectionTitle, useTerminology } from "@/lib/terminology";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/types";
import { friendlyError } from "@/lib/friendly-error";

/**
 * «Keyingi qadam» o‘quvchini shu yerda guruhga biriktirish uchun ochadi:
 * `?student=<id>&studentName=<ism>`. `?group=<id>` ish ekranidagi bugungi dars
 * kartasidan shu guruhning a’zolari va oylik qoldig‘ini ochadi.
 */
const groupsSearchSchema = z.object({
  student: z.string().max(60).optional(),
  studentName: z.string().max(200).optional(),
  group: z.string().max(60).optional(),
});

export const Route = createFileRoute("/_authenticated/dashboard/groups")({
  validateSearch: groupsSearchSchema,
  head: () => ({
    meta: [
      { title: t("Guruhlar — KetaOne") },
      {
        name: "description",
        content: t("Kurs, o‘qituvchi, sig‘im va oylik narx — bitta guruhda."),
      },
      { property: "og:title", content: t("Guruhlar — KetaOne") },
      {
        property: "og:description",
        content: t("Kurs, o‘qituvchi, sig‘im va oylik narx — bitta guruhda."),
      },
    ],
  }),
  component: GroupsPage,
});

type GroupRow = Awaited<ReturnType<typeof listStudyGroups>>[number];
type MemberRow = Awaited<ReturnType<typeof listStudyGroupMembers>>["members"][number];

const ANY_COURSE = "__any";
const ANY_TEACHER = "__any";
/** Radix `value` bo‘sh satrni yoqtirmaydi — tanlanmagan holat shu belgi bilan ifodalanadi. */
const NO_COURSE = "__none";

const STATUS_TONE: Record<GroupStatus, string> = {
  collecting: "border-warning/30 bg-warning/15 text-warning",
  active: "border-success/30 bg-success/15 text-success",
  finished: "border-border bg-muted text-muted-foreground",
  archived: "border-border bg-muted text-muted-foreground",
};

const EMPTY_FORM = {
  name: "",
  course_id: "",
  teacher_id: ANY_TEACHER,
  monthly_price: "",
  capacity: "12",
  lesson_days: [] as number[],
  starts_on: "",
  ends_on: "",
  status: "collecting" as GroupStatus,
  note: "",
};

function formFromGroup(group: GroupRow) {
  return {
    name: group.name,
    course_id: group.course_id,
    teacher_id: group.teacher_id ?? ANY_TEACHER,
    monthly_price: group.monthly_price ? String(group.monthly_price) : "",
    capacity: String(group.capacity ?? 0),
    lesson_days: parseLessonDays(group.lesson_days),
    starts_on: group.starts_on ?? "",
    ends_on: group.ends_on ?? "",
    status: group.status as GroupStatus,
    note: group.note ?? "",
  };
}

function GroupsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const prefill = Route.useSearch();
  const fetchGroups = useServerFn(listStudyGroups);
  const fetchCourses = useServerFn(listServices);
  const fetchTeachers = useServerFn(listEmployees);
  const fetchTeam = useServerFn(getTeam);
  const save = useServerFn(saveStudyGroup);

  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [courseFilter, setCourseFilter] = useState(ANY_COURSE);
  const [search, setSearch] = useState("");
  const [membersFor, setMembersFor] = useState<string | null>(prefill.group ?? null);
  const [period, setPeriod] = useState(monthKey());

  useSectionTitle(t("Guruhlar"));
  const { loading, offers } = useSectionVisibility();
  const { term } = useTerminology();
  const person = term("customers");

  const groups = useQuery({
    queryKey: ["study-groups", period],
    queryFn: () => fetchGroups({ data: { includeArchived: false, period } }),
  });
  const courses = useQuery({
    queryKey: ["services", "all"],
    queryFn: () => fetchCourses({ data: { includeInactive: true } }),
  });
  const teachers = useQuery({
    queryKey: ["employees"],
    queryFn: () => fetchTeachers({ data: { includeInactive: false } }),
  });
  const team = useQuery({ queryKey: ["team"], queryFn: () => fetchTeam() });
  // Foizni o'zgartirish maosh qoidasini yozadi — hisob-kitob bilan bir xil ruxsat.
  const mayEditPercent = can(team.data?.myRole, "finance.view");
  // Chegirma ham pul qoidasi — faqat egasi va admin yoqadi.
  const mayManageDiscount = can(team.data?.myRole, "settings.manage");

  const rows = useMemo(() => {
    const all = groups.data ?? [];
    const query = search.trim().toLowerCase();
    return all
      .filter((group) => courseFilter === ANY_COURSE || group.course_id === courseFilter)
      .filter(
        (group) =>
          !query ||
          `${group.name} ${group.course_name} ${group.teacher_name}`.toLowerCase().includes(query),
      );
  }, [groups.data, courseFilter, search]);

  // Ko'rsatilayotgan guruhlar bo'yicha jami. O'qituvchida daromad yashirin
  // (null) — faqat o'z ulushi yig'iladi.
  const totals = useMemo(() => {
    let collected = 0;
    let teacher = 0;
    let net = 0;
    let moneyVisible = false;
    for (const row of rows) {
      teacher += row.teacher_amount;
      if (row.collected_sum !== null) {
        collected += row.collected_sum;
        moneyVisible = true;
      }
      if (row.net_amount !== null) net += row.net_amount;
    }
    return { collected, teacher, net, moneyVisible };
  }, [rows]);

  const saveMutation = useMutation({
    mutationFn: (input: { id?: string } & typeof EMPTY_FORM) =>
      save({
        data: {
          ...(input.id ? { id: input.id } : {}),
          name: input.name,
          course_id: input.course_id,
          teacher_id: input.teacher_id === ANY_TEACHER ? null : input.teacher_id,
          monthly_price: Number(input.monthly_price || 0),
          capacity: Number(input.capacity || 0),
          lesson_days: [...input.lesson_days].sort((a, b) => a - b).join(","),
          starts_on: input.starts_on || null,
          ends_on: input.ends_on || null,
          status: input.status,
          note: input.note,
        },
      }),
    onSuccess: () => {
      toast.success(t("Guruh saqlandi"));
      setForm(EMPTY_FORM);
      setEditingId(null);
      setIsOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["study-groups"] });
    },
    onError: (error: unknown) =>
      toast.error(friendlyError(error, t("Amalga oshmadi"))),
  });

  const submit = () => {
    const name = form.name.trim();
    if (!name || !form.course_id) {
      toast.error(t("Guruh nomi va kursni tanlang."));
      return;
    }
    saveMutation.mutate({ ...(editingId ? { id: editingId } : {}), ...form, name });
  };

  const startEdit = (group: GroupRow) => {
    setEditingId(group.id);
    setForm(formFromGroup(group));
    setIsOpen(true);
  };

  // Guruhlar menyuda bo‘lmagan soha sahifasi — to‘g‘ridan-to‘g‘ri kirishda ham qaytaramiz.
  if (!loading && !offers("/dashboard/groups")) return <Navigate to="/dashboard" replace />;

  return (
    <>
      <PageHeader
        title={t("Guruhlar")}
        description={t(
          "{many} shu guruhga birinadi — davomat va oylik guruh bo‘yicha yuritiladi.",
          {
            many: person.many,
          },
        )}
        actions={
          <Button
            onClick={() => {
              setIsOpen((open) => !open);
              setEditingId(null);
              setForm(EMPTY_FORM);
            }}
          >
            <Plus className="size-4" />
            {isOpen ? t("Yopish") : t("Yangi guruh")}
          </Button>
        }
      />

      <CourseDiscountSettings mayManage={mayManageDiscount} />

      {prefill.student ? (
        <AssignStudent
          studentId={prefill.student}
          studentName={prefill.studentName ?? ""}
          groups={(groups.data ?? []).filter((group) => {
            const left = seatsLeft(group.capacity, group.member_count);
            return left === null || left > 0;
          })}
          onDone={() => void navigate({ to: "/dashboard/groups", search: {} })}
        />
      ) : null}

      {isOpen ? (
        <GroupForm
          form={form}
          setForm={setForm}
          courses={courses.data ?? []}
          teachers={teachers.data ?? []}
          editingId={editingId}
          pending={saveMutation.isPending}
          onSubmit={submit}
          onCancel={() => {
            setIsOpen(false);
            setEditingId(null);
            setForm(EMPTY_FORM);
          }}
        />
      ) : null}

      <div className="clay-panel flex flex-wrap items-center gap-2 p-3">
        <Select value={courseFilter} onValueChange={setCourseFilter}>
          <SelectTrigger className="w-56" aria-label={t("Kurs bo‘yicha filtr")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY_COURSE}>{t("Barchasi kurslar")}</SelectItem>
            {(courses.data ?? []).map((course) => (
              <SelectItem key={course.id} value={course.id}>
                {course.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          type="month"
          className="w-40"
          value={period}
          onChange={(event) => setPeriod(event.target.value || monthKey())}
          aria-label={t("Oylik davri")}
        />
        <Input
          className="h-9 w-full sm:ml-auto sm:w-60"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("Guruh, kurs yoki o‘qituvchi…")}
        />
        <TuitionButton period={period} />
      </div>

      {rows.length > 0 ? (
        <div className="clay-panel grid gap-3 p-4 sm:grid-cols-3">
          {totals.moneyVisible ? (
            <SummaryTile label={t("Yig‘ilgan oylik")} value={formatMoney(totals.collected)} />
          ) : null}
          <SummaryTile label={t("Ustozlarga")} value={formatMoney(totals.teacher)} />
          {totals.moneyVisible ? (
            <SummaryTile label={t("Sof daromad")} value={formatMoney(totals.net)} />
          ) : null}
          <p className="text-xs text-muted-foreground sm:col-span-3">
            {t("{period} — to‘langan oylikdan hisoblanadi. Sof daromad: yig‘ilgan oylik minus ustoz ulushi (ijara va reklama kirmaydi).", {
              period: monthLabel(period),
            })}
          </p>
        </div>
      ) : null}

      {groups.isLoading ? (
        <LoadingState label={t("Guruhlar yuklanmoqda…")} />
      ) : groups.error ? (
        <ErrorState error={groups.error} onRetry={() => void groups.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={t("Hozircha guruhlar yo‘q")}
          description={t(
            "Avval kurs yarating, keyin guruhni oching — o‘quvchilar shu guruhga birinadi.",
          )}
          action={
            <Button asChild variant="outline">
              <Link to="/dashboard/courses">{t("Kurslar")}</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map((group) => (
            <GroupCard
              key={group.id}
              group={group}
              selected={membersFor === group.id}
              mayEditPercent={mayEditPercent}
              onSelect={() => setMembersFor((current) => (current === group.id ? null : group.id))}
              onEdit={() => startEdit(group)}
              onPercentSaved={() => {
                void queryClient.invalidateQueries({ queryKey: ["study-groups"] });
                void queryClient.invalidateQueries({ queryKey: ["payroll-rules"] });
                void queryClient.invalidateQueries({ queryKey: ["payroll-tuition"] });
              }}
            />
          ))}
        </div>
      )}

      {membersFor ? (
        <MembersPanel
          groupId={membersFor}
          initialPeriod={period}
          onClose={() => setMembersFor(null)}
          onSaved={() => void queryClient.invalidateQueries({ queryKey: ["study-groups"] })}
        />
      ) : null}
    </>
  );
}

function GroupForm({
  form,
  setForm,
  courses,
  teachers,
  editingId,
  pending,
  onSubmit,
  onCancel,
}: {
  form: typeof EMPTY_FORM;
  setForm: (value: (prev: typeof EMPTY_FORM) => typeof EMPTY_FORM) => void;
  courses: { id: string; name: string; price: string | number }[];
  teachers: { id: string; full_name: string | null }[];
  editingId: string | null;
  pending: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const coursePrice = courses.find((course) => course.id === form.course_id)?.price;

  return (
    <form
      className="clay-panel grid gap-3 p-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div>
        <Label htmlFor="group-name">{t("Guruh nomi")}</Label>
        <Input
          id="group-name"
          required
          maxLength={80}
          placeholder={t("Masalan: A2 — 1-guruh")}
          value={form.name}
          onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
        />
      </div>
      <div>
        <Label htmlFor="group-course">{t("Kurs")}</Label>
        <Select
          value={form.course_id || NO_COURSE}
          onValueChange={(value) =>
            setForm((prev) => ({ ...prev, course_id: value === NO_COURSE ? "" : value }))
          }
        >
          <SelectTrigger id="group-course">
            <SelectValue placeholder={t("Kursni tanlang")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_COURSE}>{t("Kursni tanlang")}</SelectItem>
            {courses.map((course) => (
              <SelectItem key={course.id} value={course.id}>
                {course.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label htmlFor="group-teacher">{t("O‘qituvchi")}</Label>
        <Select
          value={form.teacher_id}
          onValueChange={(value) => setForm((prev) => ({ ...prev, teacher_id: value }))}
        >
          <SelectTrigger id="group-teacher">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY_TEACHER}>{t("Belgilanmagan")}</SelectItem>
            {teachers.map((teacher) => (
              <SelectItem key={teacher.id} value={teacher.id}>
                {teacher.full_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label htmlFor="group-status">{t("Holat")}</Label>
        <Select
          value={form.status}
          onValueChange={(value) => setForm((prev) => ({ ...prev, status: value as GroupStatus }))}
        >
          <SelectTrigger id="group-status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {GROUP_STATUSES.map((status) => (
              <SelectItem key={status} value={status}>
                {t(GROUP_STATUS_LABELS[status])}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label htmlFor="group-price">{t("Oylik narx")}</Label>
        <Input
          id="group-price"
          type="number"
          min="0"
          step="1000"
          placeholder={coursePrice ? formatMoney(Number(coursePrice)) : "0"}
          value={form.monthly_price}
          onChange={(event) => setForm((prev) => ({ ...prev, monthly_price: event.target.value }))}
        />
        <p className="mt-1 text-xs text-muted-foreground">
          {t("Bo‘sh qolsa kurs narxi ishlatiladi.")}
        </p>
      </div>
      <div>
        <Label htmlFor="group-capacity">{t("Sig‘im (0 = cheksiz)")}</Label>
        <Input
          id="group-capacity"
          type="number"
          min="0"
          max="10000"
          value={form.capacity}
          onChange={(event) => setForm((prev) => ({ ...prev, capacity: event.target.value }))}
        />
      </div>
      <div>
        <Label htmlFor="group-starts">{t("Boshlanish")}</Label>
        <Input
          id="group-starts"
          type="date"
          value={form.starts_on}
          onChange={(event) => setForm((prev) => ({ ...prev, starts_on: event.target.value }))}
        />
      </div>
      <div>
        <Label htmlFor="group-ends">{t("Tugash")}</Label>
        <Input
          id="group-ends"
          type="date"
          value={form.ends_on}
          onChange={(event) => setForm((prev) => ({ ...prev, ends_on: event.target.value }))}
        />
      </div>
      <div className="sm:col-span-2">
        <Label>{t("Dars kunlari")}</Label>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {WEEKDAY_LABELS.map((label, index) => {
            const day = index + 1;
            const on = form.lesson_days.includes(day);
            return (
              <button
                key={label}
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    lesson_days: on
                      ? prev.lesson_days.filter((entry) => entry !== day)
                      : [...prev.lesson_days, day],
                  }))
                }
                className={cn(
                  "rounded-xl border px-3 py-1.5 text-sm font-medium transition-colors",
                  on
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="group-note">{t("Izoh")}</Label>
        <Input
          id="group-note"
          maxLength={2000}
          value={form.note}
          onChange={(event) => setForm((prev) => ({ ...prev, note: event.target.value }))}
        />
      </div>
      <div className="flex items-center gap-2 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {editingId ? t("Saqlash") : t("Guruh ochish")}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t("Bekor qilish")}
        </Button>
      </div>
    </form>
  );
}

function GroupCard({
  group,
  selected,
  mayEditPercent,
  onSelect,
  onEdit,
  onPercentSaved,
}: {
  group: GroupRow;
  selected: boolean;
  mayEditPercent: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onPercentSaved: () => void;
}) {
  const left = seatsLeft(group.capacity, group.member_count);
  const days = lessonDaysLabel(group.lesson_days);

  return (
    <div className={cn("clay-panel flex flex-col gap-3 p-4", selected && "ring-2 ring-primary/40")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-foreground">{group.name}</p>
          <p className="truncate text-sm text-muted-foreground">
            {group.course_name || t("Kurs tanlanmagan")}
            {group.teacher_name ? ` · ${group.teacher_name}` : ""}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium",
            STATUS_TONE[group.status as GroupStatus] ?? STATUS_TONE.finished,
          )}
        >
          {t(GROUP_STATUS_LABELS[group.status as GroupStatus] ?? group.status)}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-2 text-sm">
        <Detail
          label={t("Oylik")}
          value={formatMoney(
            tuitionPrice({ groupPrice: group.monthly_price, coursePrice: group.course_price }),
          )}
        />
        <Detail
          label={t("O‘rin")}
          value={
            left === null
              ? `${group.member_count} ${t("kishi")}`
              : `${group.member_count}/${group.capacity}`
          }
        />
        <Detail label={t("Kunlar")} value={days || t("Belgilanmagan")} />
        <Detail label={t("Reja")} value={formatMoney(group.planned_sum)} />
        <Detail
          label={t("Ustozga ({percent}%)", { percent: group.teacher_percent })}
          value={formatMoney(group.teacher_amount)}
        />
        {group.net_amount !== null ? (
          <Detail label={t("Sof daromad")} value={formatMoney(group.net_amount)} />
        ) : null}
      </dl>

      {left !== null && left <= 0 ? (
        <p className="text-xs font-medium text-destructive">{t("Guruh to‘lgan")}</p>
      ) : null}

      {mayEditPercent && group.teacher_id ? (
        <TeacherPercent
          teacherId={group.teacher_id}
          percent={group.teacher_percent}
          overridden={group.percent_overridden}
          onSaved={onPercentSaved}
        />
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button variant={selected ? "default" : "outline"} size="sm" onClick={onSelect}>
          <Users className="size-4" />
          {t("A‘zolar ({count})", { count: group.member_count })}
        </Button>
        <Button variant="ghost" size="sm" onClick={onEdit}>
          {t("Tahrirlash")}
        </Button>
      </div>
    </div>
  );
}

function SummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs uppercase text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums text-foreground">{value}</p>
    </div>
  );
}

/**
 * Ustoz ulushi — maosh qoidasidagi foiz. O'zgartirish shu zahoti guruh
 * kartasidagi «Ustozga» summasini qayta hisoblaydi.
 */
function TeacherPercent({
  teacherId,
  percent,
  overridden,
  onSaved,
}: {
  teacherId: string;
  percent: number;
  overridden: boolean;
  onSaved: () => void;
}) {
  const savePercent = useServerFn(setTeacherPercent);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(String(percent));

  const mutation = useMutation({
    mutationFn: () => savePercent({ data: { employeeId: teacherId, percent: Number(draft) } }),
    onSuccess: () => {
      toast.success(t("Ustoz ulushi saqlandi"));
      setOpen(false);
      onSaved();
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Saqlanmadi"))),
  });

  const value = Number(draft);
  const valid = Number.isFinite(value) && value >= 0 && value <= 100;

  return (
    <div className="grid gap-2">
      <Button
        variant="outline"
        size="sm"
        className="w-fit"
        disabled={overridden || mutation.isPending}
        onClick={() => {
          setDraft(String(percent));
          setOpen((current) => !current);
        }}
      >
        <Percent className="size-4" />
        {t("Ustoz foizi")}
      </Button>
      {overridden ? (
        <p className="text-xs text-muted-foreground">
          {t("Bu kurs uchun foiz Xodimlar bo‘limida belgilangan — o‘sha yerdan o‘zgartiring.")}
        </p>
      ) : null}
      {open && !overridden ? (
        <div className="clay-inset flex flex-wrap items-end gap-2 rounded-2xl p-3">
          <div className="w-32">
            <Label htmlFor={`teacher-percent-${teacherId}`}>{t("Foiz (0–100)")}</Label>
            <Input
              id={`teacher-percent-${teacherId}`}
              type="number"
              min="0"
              max="100"
              step="1"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </div>
          <Button
            size="sm"
            disabled={!valid || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {t("Saqlash")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
            {t("Bekor qilish")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Ikkinchi kurs uchun chegirma — foizni egasi o‘zi kiritadi.
 *
 * Qator ikki holatda ko‘rsatilmaydi: ruxsat bo‘lmaganda (saqlab bo‘lmaydigan
 * tugma kerak emas) va ustunlar hali migratsiya qilinmagan bazada
 * (`ready: false`) — yarim sozlama egani adashtirmaydi. Chegirma faqat yangi
 * qo‘shilayotgan a'zoning narxiga yoziladi, avvalgi narxlar o‘zgarmaydi.
 */
function CourseDiscountSettings({ mayManage }: { mayManage: boolean }) {
  const queryClient = useQueryClient();
  const fetchDiscount = useServerFn(getCourseDiscount);
  const persistDiscount = useServerFn(saveCourseDiscount);
  const [draft, setDraft] = useState<{ enabled: boolean; percent: string } | null>(null);

  const settings = useQuery({
    queryKey: ["course-discount"],
    queryFn: () => fetchDiscount(),
    enabled: mayManage,
  });
  const stored = settings.data?.discount ?? { enabled: false, percent: 0 };
  const form = draft ?? { enabled: stored.enabled, percent: String(stored.percent) };
  const percent = Number(form.percent);
  const valid =
    Number.isFinite(percent) && percent >= 0 && percent <= 100 && (!form.enabled || percent > 0);

  const mutation = useMutation({
    mutationFn: () => persistDiscount({ data: { enabled: form.enabled, percent } }),
    onSuccess: () => {
      setDraft(null);
      toast.success(t("Chegirma saqlandi"));
      void queryClient.invalidateQueries({ queryKey: ["course-discount"] });
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Saqlanmadi"))),
  });

  if (!mayManage || !settings.data?.ready) return null;

  return (
    <div className="clay-panel flex flex-wrap items-center gap-3 p-3">
      <Switch
        id="multi-course-discount"
        checked={form.enabled}
        onCheckedChange={(checked) => setDraft({ ...form, enabled: checked })}
      />
      <Label htmlFor="multi-course-discount" className="text-sm">
        {t("Ikkinchi kursga chegirma")}
      </Label>
      <Input
        className="w-24"
        type="number"
        min="0"
        max="100"
        step="1"
        value={form.percent}
        onChange={(event) => setDraft({ ...form, percent: event.target.value })}
        aria-label={t("Chegirma foizi")}
      />
      <Button size="sm" disabled={!valid || mutation.isPending} onClick={() => mutation.mutate()}>
        {t("Saqlash")}
      </Button>
      <p className="basis-full text-xs text-muted-foreground">
        {t(
          "O‘quvchining boshqa faol kursi bo‘lsa, yangi qo‘shilayotgan guruhning oylik narxi shu foizga pasayadi. Avval yozilgan narxlar o‘zgarmaydi.",
        )}
      </p>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase text-muted-foreground">{label}</dt>
      <dd className="tabular-nums text-foreground">{value}</dd>
    </div>
  );
}

/**
 * Oylik hisob-kitob tugmasi. `groupId` berilmasa barcha faol guruhlar bo'yicha
 * ishlaydi — oy boshida bir bosish yetarli.
 */
function TuitionButton({ period, groupId }: { period: string; groupId?: string }) {
  const queryClient = useQueryClient();
  const generate = useServerFn(generateGroupTuition);

  const mutation = useMutation({
    mutationFn: () => generate({ data: groupId ? { period, groupId } : { period } }),
    onSuccess: (result) => {
      toast.success(
        result.created
          ? t("{period}: {count} ta oylik hisoblandi ({amount}).", {
              period,
              count: result.created,
              amount: formatMoney(result.total),
            })
          : t("{period}: yangi oylik yo‘q — {skipped} ta allaqachon hisoblangan.", {
              period,
              skipped: result.skipped,
            }),
      );
      void queryClient.invalidateQueries({ queryKey: ["study-groups"] });
      void queryClient.invalidateQueries({ queryKey: ["study-group-members"] });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
    },
    onError: (error: unknown) =>
      toast.error(friendlyError(error, t("Hisoblab bo‘lmadi"))),
  });

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={mutation.isPending}
      onClick={() => mutation.mutate()}
    >
      <Wallet className="size-4" />
      {groupId ? t("Oylikni hisoblash") : t("Barcha guruhlar oyligi")}
    </Button>
  );
}

function AssignStudent({
  studentId,
  studentName,
  groups,
  onDone,
}: {
  studentId: string;
  studentName: string;
  groups: GroupRow[];
  onDone: () => void;
}) {
  const add = useServerFn(addStudyGroupMembers);
  const queryClient = useQueryClient();
  const [groupId, setGroupId] = useState("");

  const mutation = useMutation({
    mutationFn: () => add({ data: { groupId, studentIds: [studentId] } }),
    onSuccess: () => {
      toast.success(t("Guruhga biriktirildi"));
      void queryClient.invalidateQueries({ queryKey: ["study-groups"] });
      void queryClient.invalidateQueries({ queryKey: ["study-group-members"] });
      onDone();
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Biriktirib bo‘lmadi"))),
  });

  if (groups.length === 0) {
    return (
      <section className="clay-panel grid gap-3 p-4">
        <p className="text-sm">{t("Biriktiradigan guruh yo‘q — avval guruh oching.")}</p>
        <Button variant="outline" className="w-fit" onClick={onDone}>
          {t("Yopish")}
        </Button>
      </section>
    );
  }

  return (
    <section className="clay-panel grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-end">
      <div className="space-y-2">
        <Label>
          {t("{name} — guruhga biriktirish", { name: studentName || "…" })}
        </Label>
        <Select value={groupId} onValueChange={setGroupId}>
          <SelectTrigger className="h-11 text-base md:h-9 md:text-sm">
            <SelectValue placeholder={t("Guruhni tanlang")} />
          </SelectTrigger>
          <SelectContent>
            {groups.map((group) => (
              <SelectItem key={group.id} value={group.id}>
                {group.name}
                {group.course_name ? ` · ${group.course_name}` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" className="h-11 md:h-9" onClick={onDone}>
          {t("Bekor qilish")}
        </Button>
        <Button className="h-11 md:h-9" disabled={!groupId || mutation.isPending} onClick={() => mutation.mutate()}>
          {t("Biriktirish")}
        </Button>
      </div>
    </section>
  );
}

function MembersPanel({
  groupId,
  initialPeriod,
  onClose,
  onSaved,
}: {
  groupId: string;
  initialPeriod: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const fetchMembers = useServerFn(listStudyGroupMembers);
  const fetchStudents = useServerFn(listCrmCustomers);
  const add = useServerFn(addStudyGroupMembers);
  const drop = useServerFn(removeStudyGroupMember);

  const [period, setPeriod] = useState(initialPeriod);
  const [search, setSearch] = useState("");

  const members = useQuery({
    queryKey: ["study-group-members", groupId, period],
    queryFn: () => fetchMembers({ data: { groupId, period } }),
  });
  const students = useQuery({
    queryKey: ["study-group-candidates", search],
    queryFn: () => fetchStudents({ data: { search, status: "active", sort: "name" } }),
  });

  const invalidate = () => {
    void members.refetch();
    onSaved();
  };

  const addMutation = useMutation({
    mutationFn: (studentId: string) => add({ data: { groupId, studentIds: [studentId] } }),
    onSuccess: () => {
      toast.success(t("O‘quvchi qo‘shildi"));
      setSearch("");
      invalidate();
    },
    onError: (error: unknown) =>
      toast.error(friendlyError(error, t("Qo‘shib bo‘lmadi"))),
  });

  const removeMutation = useMutation({
    mutationFn: (studentId: string) => drop({ data: { groupId, studentId } }),
    onSuccess: () => {
      toast.success(t("Guruhdan olib tashlandi"));
      invalidate();
    },
    onError: (error: unknown) =>
      toast.error(friendlyError(error, t("Amalga oshmadi"))),
  });

  const memberIds = new Set((members.data?.members ?? []).map((row) => row.student_id));
  const candidates = (students.data ?? [])
    .filter((student) => !memberIds.has(student.id))
    .slice(0, 8);
  const totalDue = (members.data?.members ?? []).reduce((sum, row) => sum + row.balance, 0);

  const pay = useServerFn(payGroupTuition);
  const changePrice = useServerFn(setStudyGroupMemberPrice);
  const [panel, setPanel] = useState<{ studentId: string; kind: "pay" | "price" } | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<string>("cash");
  const [priceDraft, setPriceDraft] = useState("");
  const activeRow =
    (members.data?.members ?? []).find((row) => row.student_id === panel?.studentId) ?? null;

  const payMutation = useMutation({
    mutationFn: () => {
      if (!activeRow) throw new Error(t("O‘quvchi topilmadi."));
      return pay({
        data: {
          groupId,
          studentId: activeRow.student_id,
          period,
          amount: Number(payAmount),
          method: payMethod,
        },
      });
    },
    onSuccess: (result) => {
      toast.success(
        t("{v1} uchun to‘lov yozildi — qoldiq {v0}", {
          v0: formatMoney(result.balance),
          v1: monthLabel(period),
        }),
      );
      setPanel(null);
      invalidate();
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("To‘lov yozilmadi"))),
  });

  const priceMutation = useMutation({
    mutationFn: (value: number | null) => {
      if (!activeRow) throw new Error(t("O‘quvchi topilmadi."));
      return changePrice({ data: { groupId, studentId: activeRow.student_id, monthlyPrice: value } });
    },
    onSuccess: () => {
      toast.success(t("Narx saqlandi"));
      setPanel(null);
      invalidate();
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Saqlanmadi"))),
  });

  const openPay = (row: MemberRow) => {
    setPayAmount(String(row.balance > 0 ? row.balance : row.monthly_price));
    setPayMethod("cash");
    setPanel({ studentId: row.student_id, kind: "pay" });
  };

  const openPrice = (row: MemberRow) => {
    setPriceDraft(String(row.monthly_price));
    setPanel({ studentId: row.student_id, kind: "price" });
  };

  const rowActions = (row: MemberRow) => (
    <div className="flex shrink-0 items-center justify-end gap-1">
      <Button
        variant="outline"
        size="sm"
        disabled={row.balance <= 0 || payMutation.isPending}
        onClick={() => openPay(row)}
      >
        <Wallet className="size-4" /> {t("To‘lov")}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => openPrice(row)}>
        {t("Narx")}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={removeMutation.isPending}
        onClick={() => removeMutation.mutate(row.student_id)}
      >
        {t("Chiqarish")}
      </Button>
    </div>
  );

  const panelForm = () =>
    panel && activeRow ? (
      panel.kind === "pay" ? (
        <div className="clay-inset flex flex-wrap items-end gap-2 rounded-2xl p-3">
          <div className="min-w-40 flex-1">
            <Label htmlFor="tuition-amount">
              {t("To‘lov summasi")} — {t("Qoldiq")}: {formatMoney(activeRow.balance)}
            </Label>
            <Input
              id="tuition-amount"
              type="number"
              min="0"
              step="1000"
              value={payAmount}
              onChange={(event) => setPayAmount(event.target.value)}
            />
          </div>
          <div className="w-40">
            <Label htmlFor="tuition-method">{t("To‘lov usuli")}</Label>
            <Select value={payMethod} onValueChange={setPayMethod}>
              <SelectTrigger id="tuition-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_METHODS.map((method) => (
                  <SelectItem key={method} value={method}>
                    {crmLabel(method)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            size="sm"
            disabled={payMutation.isPending || !(Number(payAmount) > 0)}
            onClick={() => payMutation.mutate()}
          >
            {t("Yozish")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPanel(null)}>
            {t("Bekor qilish")}
          </Button>
        </div>
      ) : (
        <div className="clay-inset flex flex-wrap items-end gap-2 rounded-2xl p-3">
          <div className="min-w-40 flex-1">
            <Label htmlFor="member-price">{t("Shaxsiy oylik narx")}</Label>
            <Input
              id="member-price"
              type="number"
              min="0"
              step="1000"
              value={priceDraft}
              onChange={(event) => setPriceDraft(event.target.value)}
            />
          </div>
          <Button
            size="sm"
            disabled={priceMutation.isPending || !(Number(priceDraft) >= 0)}
            onClick={() => priceMutation.mutate(Math.max(Number(priceDraft) || 0, 0))}
          >
            {t("Saqlash")}
          </Button>
          <Button size="sm" variant="outline" disabled={priceMutation.isPending} onClick={() => priceMutation.mutate(null)}>
            {t("Guruh narxiga qaytarish")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPanel(null)}>
            {t("Bekor qilish")}
          </Button>
        </div>
      )
    ) : null;

  return (
    <section className="clay-panel grid gap-3 p-4">
      <header className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-foreground">
            {members.data?.group?.name ?? t("A‘zolar")}
          </p>
          <p className="truncate text-sm text-muted-foreground">
            {members.data?.course_name ?? ""}
          </p>
        </div>
        <Input
          type="month"
          className="w-40"
          value={period}
          onChange={(event) => setPeriod(event.target.value || monthKey())}
          aria-label={t("Oylik davri")}
        />
        <TuitionButton period={period} groupId={groupId} />
        <Button variant="ghost" size="icon" aria-label={t("Yopish")} onClick={onClose}>
          <X className="size-4" />
        </Button>
      </header>

      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-52 flex-1">
          <Label htmlFor="member-search">{t("O‘quvchini qidirib qo‘shish")}</Label>
          <Input
            id="member-search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Ism yoki telefon…")}
          />
        </div>
      </div>

      {search.trim().length >= 2 ? (
        <div className="clay-inset flex flex-wrap gap-2 p-2">
          {candidates.length === 0 ? (
            <p className="px-2 py-1 text-sm text-muted-foreground">{t("O‘quvchi topilmadi")}</p>
          ) : (
            candidates.map((student) => (
              <Button
                key={student.id}
                variant="outline"
                size="sm"
                disabled={addMutation.isPending}
                onClick={() => addMutation.mutate(student.id)}
              >
                <Plus className="size-4" />
                {student.full_name || t("Ismsiz")}
              </Button>
            ))
          )}
        </div>
      ) : null}

      {members.isLoading ? (
        <LoadingState />
      ) : members.error ? (
        <ErrorState error={members.error} onRetry={() => void members.refetch()} />
      ) : (members.data?.members ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("Bu guruhda hozircha o‘quvchi yo‘q — yuqoridagi qidiruvdan qo‘shing.")}
        </p>
      ) : (
        <>
          {/* Telefonda oylik/to‘langan/qoldiq ustunlari sig'maydi — a'zo kartochkasi. */}
          <div className="grid gap-2 sm:hidden">
            {(members.data?.members ?? []).map((row: MemberRow) => (
              <div key={row.student_id} className="clay-inset space-y-2 rounded-2xl p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">
                      {row.full_name || t("Ismsiz")}
                    </p>
                    <p className="text-xs text-muted-foreground">{row.phone || "—"}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-muted-foreground">
                  <span>{t("Oylik")}: {formatMoney(row.monthly_price)}</span>
                  <span>{t("To‘langan")}: {formatMoney(row.paid_amount)}</span>
                  <span className={row.balance > 0 ? "font-medium text-destructive" : undefined}>
                    {t("Qoldiq")}: {formatMoney(row.balance)}
                  </span>
                </div>
                {rowActions(row)}
                {panel?.studentId === row.student_id ? panelForm() : null}
              </div>
            ))}
          </div>

          <div className="hidden overflow-x-auto sm:block">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-2 py-2">{t("O‘quvchi")}</th>
                <th className="px-2 py-2">{t("Oylik")}</th>
                <th className="px-2 py-2">{t("To‘langan")}</th>
                <th className="px-2 py-2">{t("Qoldiq")}</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(members.data?.members ?? []).map((row: MemberRow) => (
                <Fragment key={row.student_id}>
                  <tr>
                    <td className="px-2 py-2">
                      <p className="font-medium text-foreground">{row.full_name || t("Ismsiz")}</p>
                      <p className="text-xs text-muted-foreground">{row.phone || "—"}</p>
                    </td>
                    <td className="px-2 py-2 tabular-nums">{formatMoney(row.monthly_price)}</td>
                    <td className="px-2 py-2 tabular-nums">{formatMoney(row.paid_amount)}</td>
                    <td
                      className={cn(
                        "px-2 py-2 tabular-nums",
                        row.balance > 0 ? "font-medium text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {formatMoney(row.balance)}
                    </td>
                    <td className="px-2 py-2 text-right">{rowActions(row)}</td>
                  </tr>
                  {panel?.studentId === row.student_id ? (
                    <tr>
                      <td colSpan={5} className="px-2 pb-3">
                        {panelForm()}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("{period} uchun jami qoldiq: {amount}", {
              period,
              amount: formatMoney(totalDue),
            })}
          </p>
        </>
      )}
    </section>
  );
}
