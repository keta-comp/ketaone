import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Upload } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { friendlyError } from "@/lib/friendly-error";
import { t } from "@/lib/i18n";
import { studentImportTemplate } from "@/lib/student-import";
import { importStudents, previewStudentImport } from "@/lib/student-import.functions";
import { formatMoney } from "@/lib/types";

type Preview = Awaited<ReturnType<typeof previewStudentImport>>;
type ImportResult = Awaited<ReturnType<typeof importStudents>>;
type PreviewRow = Preview["students"][number];

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const SHOWN_ROWS = 100;
const NO_GROUP = "none";

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error(t("Fayl o‘qilmadi")));
    reader.readAsDataURL(file);
  });
}

function downloadTemplate() {
  const blob = new Blob([studentImportTemplate()], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "oquvchilar-namuna.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function rowStatus(row: PreviewRow): { label: string; variant: "default" | "secondary" | "destructive" | "outline" } {
  if (row.errors.length) return { label: t("Xato"), variant: "destructive" };
  if (row.duplicate_of) return { label: t("Mavjud o‘quvchi"), variant: "secondary" };
  if (row.repeatInFile) return { label: t("Faylda takror"), variant: "outline" };
  return { label: t("Yangi"), variant: "default" };
}

/**
 * O'quvchilarni fayldan ommaviy kiritish. Avval ko'rinish chiqadi — hech narsa
 * yozilmaydi — foydalanuvchi ro'yxatni tekshirib, keyin tasdiqlaydi.
 */
export function StudentImportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const runPreview = useServerFn(previewStudentImport);
  const runImport = useServerFn(importStudents);

  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [groupId, setGroupId] = useState(NO_GROUP);
  const [includeDuplicates, setIncludeDuplicates] = useState(false);

  const reset = () => {
    setFileName("");
    setPreview(null);
    setResult(null);
    setGroupId(NO_GROUP);
    setIncludeDuplicates(false);
  };

  const previewMutation = useMutation({
    mutationFn: async (file: File) => {
      const base64 = await readAsBase64(file);
      return runPreview({ data: { file: base64 } });
    },
    onSuccess: (data) => {
      setPreview(data);
      setResult(null);
      if (data.errors.length) toast.error(t(data.errors[0] ?? ""));
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Fayl o‘qilmadi"))),
  });

  const importMutation = useMutation({
    mutationFn: async () => {
      const rows = (preview?.students ?? [])
        .filter((row) => !row.errors.length)
        .map((row) => ({
          full_name: row.full_name,
          phone: row.phone,
          email: row.email,
          location: row.location,
          notes: row.notes,
          birth_date: row.birth_date,
          group_name: row.group_name,
          monthly_price: row.monthly_price,
        }));
      return runImport({
        data: {
          rows,
          ...(groupId !== NO_GROUP ? { groupId } : {}),
          includeDuplicates,
        },
      });
    },
    onSuccess: (data) => {
      setResult(data);
      for (const key of [
        "crm-customers",
        "customers",
        "study-groups",
        "study-group-members",
        "pickers",
        "activities",
        "kpis",
      ]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      toast.success(
        t("{created} ta o‘quvchi qo‘shildi, {assigned} tasi guruhga biriktirildi", {
          created: data.created,
          assigned: data.assigned,
        }),
      );
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Import qilib bo‘lmadi"))),
  });

  const handleOpenChange = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      toast.error(t("Fayl 2 MB dan katta — o‘quvchilarni bir nechta faylga bo‘lib yuklang."));
      return;
    }
    setFileName(file.name);
    setPreview(null);
    setResult(null);
    previewMutation.mutate(file);
  };

  const rows = preview?.students ?? [];
  const shown = rows.slice(0, SHOWN_ROWS);
  const importable = rows.filter((row) => !row.errors.length).length;
  const busy = previewMutation.isPending || importMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t("O‘quvchilarni import qilish")}</DialogTitle>
          <DialogDescription>
            {t("Excel yoki CSV fayldan ro‘yxatni yuklang — avval ko‘rib chiqasiz, keyin tasdiqlaysiz.")}
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="grid gap-3">
            <div className="clay-panel grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
              <Summary label={t("Yangi o‘quvchi")} value={result.created} />
              <Summary label={t("Mavjud edi")} value={result.existing} />
              <Summary label={t("Guruhga biriktirildi")} value={result.assigned} />
              <Summary label={t("O‘tmadi")} value={result.failed} />
            </div>
            {result.issues.length ? (
              <div className="clay-panel max-h-56 overflow-y-auto p-3">
                <p className="mb-2 text-sm font-medium">{t("E'tibor talab qiladigan qatorlar")}</p>
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {result.issues.map((issue, index) => (
                    <li key={`${issue.line}-${index}`}>
                      {issue.line ? `${t("Qator")} ${issue.line}: ` : ""}
                      {issue.full_name ? `${issue.full_name} — ` : ""}
                      {issue.message ? t(issue.message, issue.params) : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer">
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,text/csv"
                  className="sr-only"
                  disabled={busy}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    pickFile(file);
                  }}
                />
                <span className="inline-flex h-9 items-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent">
                  <Upload className="size-4" />
                  {preview ? t("Boshqa fayl") : t("Fayl tanlash")}
                </span>
              </label>
              <Button type="button" variant="outline" size="sm" className="gap-1" onClick={downloadTemplate}>
                <Download className="size-4" />
                {t("Namuna fayl")}
              </Button>
              {fileName ? (
                <span className="text-xs text-muted-foreground">{fileName}</span>
              ) : null}
            </div>

            {previewMutation.isPending ? (
              <p className="text-sm text-muted-foreground">{t("Fayl o‘qilmoqda…")}</p>
            ) : null}

            {preview?.errors.length ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
                {preview.errors.map((message) => (
                  <p key={message}>{t(message)}</p>
                ))}
              </div>
            ) : null}

            {preview && rows.length ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="default">{t("Yangi")}: {preview.totals.ready}</Badge>
                  <Badge variant="secondary">{t("Mavjud o‘quvchi")}: {preview.totals.existing}</Badge>
                  <Badge variant="destructive">{t("Xato")}: {preview.totals.invalid}</Badge>
                  {preview.totals.repeats ? (
                    <Badge variant="outline">{t("Faylda takror")}: {preview.totals.repeats}</Badge>
                  ) : null}
                </div>

                <div className="clay-panel max-h-72 overflow-auto p-2">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-12">{t("Qator")}</TableHead>
                        <TableHead>{t("Ism")}</TableHead>
                        <TableHead>{t("Telefon")}</TableHead>
                        <TableHead>{t("Guruh")}</TableHead>
                        <TableHead className="text-right">{t("Oylik")}</TableHead>
                        <TableHead>{t("Holat")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shown.map((row) => {
                        const status = rowStatus(row);
                        return (
                          <TableRow key={`${row.line}-${row.full_name}`}>
                            <TableCell className="text-xs text-muted-foreground">{row.line}</TableCell>
                            <TableCell className="font-medium">
                              {row.full_name || "—"}
                              {row.errors.length ? (
                                <span className="block text-xs text-destructive">
                                  {row.errors.map((message) => t(message)).join("; ")}
                                </span>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-xs">{row.phone || "—"}</TableCell>
                            <TableCell className="text-xs">
                              {row.group_name || "—"}
                              {row.group_missing ? (
                                <span className="block text-destructive">{t("Bunday guruh yo‘q")}</span>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {row.monthly_price === null ? "—" : formatMoney(row.monthly_price, "UZS")}
                            </TableCell>
                            <TableCell>
                              <Badge variant={status.variant}>{status.label}</Badge>
                              {row.duplicate_of ? (
                                <span className="mt-1 block text-xs text-muted-foreground">
                                  {row.duplicate_of}
                                </span>
                              ) : null}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                {rows.length > SHOWN_ROWS ? (
                  <p className="text-xs text-muted-foreground">
                    {t("Yana {count} qator bor — hammasi import qilinadi.", {
                      count: rows.length - SHOWN_ROWS,
                    })}
                  </p>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-sm">
                    <span className="text-xs text-muted-foreground">
                      {t("Guruh ko‘rsatilmagan qatorlar qaysi guruhga tushsin?")}
                    </span>
                    <Select value={groupId} onValueChange={setGroupId}>
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_GROUP}>{t("Biriktirilmasin")}</SelectItem>
                        {(preview.groups ?? []).map((group) => (
                          <SelectItem
                            key={group.id}
                            value={group.id}
                            disabled={group.seats_left !== null && group.seats_left <= 0}
                          >
                            {group.name}
                            {group.seats_left === null
                              ? ""
                              : ` · ${t("joy")}: ${group.seats_left}`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                  <label className="flex items-center justify-between gap-3 rounded-md border border-input p-3 text-sm">
                    <span>
                      {t("Bir xil raqamli o‘quvchini ham yangi yozuv qilish")}
                      <span className="block text-xs text-muted-foreground">
                        {t("O‘chirilgan bo‘lsa, mavjud o‘quvchi o‘zgartirilmaydi — faqat guruhga bog‘lanadi.")}
                      </span>
                    </span>
                    <Switch
                      checked={includeDuplicates}
                      onCheckedChange={setIncludeDuplicates}
                      aria-label={t("Bir xil raqamli o‘quvchini ham yangi yozuv qilish")}
                    />
                  </label>
                </div>
              </>
            ) : null}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            {result ? t("Yopish") : t("Bekor qilish")}
          </Button>
          {result ? null : (
            <Button
              type="button"
              disabled={!preview || importable === 0 || busy}
              onClick={() => importMutation.mutate()}
            >
              {importMutation.isPending
                ? t("Import qilinmoqda…")
                : t("Import qilish ({count})", { count: importable })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Summary({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}