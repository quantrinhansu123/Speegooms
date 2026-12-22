"use client";

import { DataTable, type Column } from "@/components/shared/data-table";
import { useRef, useState, type FormEvent } from "react";
import { Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { marketingTeamRoles, mktServiceOptions } from "@speego/shared";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Field, InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { PageHeader } from "@/components/shared/page-header";
import { ServerPagination } from "@/components/shared/server-pagination";
import { useListData } from "@/features/accounting/live/list-query";
import { MarketingWorkspaceNav } from "@/features/marketing/workspace-nav";
import { RowMenu } from "@/features/crm/live/row-menu";
import { useSession } from "@/features/auth/session-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

type ReportRow = {
  id: string;
  ngay_bao_cao: string | null;
  mkt_id: string;
  mkt: string;
  team: string;
  dich_vu: string | null;
  san_pham: string;
  thi_truong: string;
  cpqc: string;
  so_mess: number;
  gia_mess: string | null;
};

const numberFormat = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
const memberLabel = ({ name, email }: { name: string; email: string }) => `${name} · ${email}`;

function formatCost(value: string) {
  const [whole, ...fraction] = value.split(",");
  const digits = whole.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 16);
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return fraction.length ? `${grouped || "0"},${fraction.join("").replace(/\D/g, "").slice(0, 2)}` : grouped;
}
const columns: Column<ReportRow>[] = [
  { key: "mkt", header: "MKT", cell: (row) => row.mkt },
  { key: "ngay_bao_cao", header: "Ngày báo cáo", cell: (row) => row.ngay_bao_cao?.split("-").reverse().join("/") ?? "—" },
  { key: "team", header: "Team", cell: (row) => row.team },
  { key: "dich_vu", header: "Dịch vụ", cell: (row) => row.dich_vu ?? "—" },
  { key: "san_pham", header: "Sản phẩm", cell: (row) => row.san_pham },
  { key: "thi_truong", header: "Thị trường", cell: (row) => row.thi_truong },
  { key: "cpqc", header: "CPQC", cell: (row) => numberFormat.format(Number(row.cpqc)) },
  { key: "so_mess", header: "Số mess", cell: (row) => numberFormat.format(row.so_mess) },
  { key: "gia_mess", header: "Giá mess", cell: (row) => row.gia_mess == null ? "—" : numberFormat.format(Number(row.gia_mess)) },
];

export default function Page() {
  const { role, id } = useSession();
  const { rows, loading, error, paging, reload } = useListData<ReportRow>(
    "/api/marketing/mkt-report", "rows", {}, "Không tải được báo cáo MKT", true,
  );
  const [dialog, setDialog] = useState<{ mode: "create" | "view" | "edit"; row?: ReportRow } | null>(null);
  const [removing, setRemoving] = useState<ReportRow | null>(null);
  const open = dialog !== null;
  const editing = dialog?.row;
  const readOnly = dialog?.mode === "view";
  const canWrite = marketingTeamRoles.includes(role);
  const [memberInput, setMemberInput] = useState<string>();
  const members = useListData<{ id: string; name: string; email: string }>(
    "/api/marketing/mkt-report/members", "rows", {}, "Không tải được nhân sự Marketing",
    false, open && !readOnly && canWrite,
  );
  const suggestions = useListData<{ field: "san_pham" | "thi_truong"; value: string }>(
    "/api/marketing/mkt-report/suggestions", "rows", {}, "Không tải được gợi ý",
    false, open && !readOnly && canWrite,
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const submitting = useRef(false);
  const currentMember = members.rows.find((member) => member.id === (editing ? editing.mkt_id : id));

  function openDialog(mode: "create" | "view" | "edit", row?: ReportRow) {
    setSaveError("");
    setNotice("");
    setMemberInput(undefined);
    setDialog({ mode, row });
  }

  async function removeReport(row: ReportRow) {
    setRemoving(null);
    setSaveError("");
    try {
      await api(`/api/marketing/mkt-report/${row.id}`, { method: "DELETE" });
      setNotice("Đã xóa báo cáo MKT.");
      reload();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "Không xóa được báo cáo MKT");
    }
  }

  const tableColumns: Column<ReportRow>[] = [...columns, { key: "actions", header: "Thao tác", cell: (row) => (
    <RowMenu label={`Thao tác báo cáo của ${row.mkt}`} items={[
      { key: "view", label: "Xem", icon: <Eye />, onClick: () => openDialog("view", row) },
      ...(canWrite ? [
        { key: "edit", label: "Sửa", icon: <Pencil />, onClick: () => openDialog("edit", row) },
        { key: "delete", label: "Xóa", icon: <Trash2 />, destructive: true, onClick: () => setRemoving(row) },
      ] : []),
    ]} />
  ) }];

  async function saveReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || readOnly) return;
    const form = new FormData(event.currentTarget);
    const cpqc = String(form.get("cpqc") ?? "").replace(/\./g, "").replace(/,$/, "").replace(",", ".") || "0";
    const memberQuery = String(form.get("mkt") ?? "").trim().toLocaleLowerCase("vi-VN");
    const matches = members.rows.filter((member) =>
      [memberLabel(member), member.name, member.email].some((value) => value.toLocaleLowerCase("vi-VN") === memberQuery),
    );
    if (matches.length !== 1) {
      setSaveError("Vui lòng chọn một nhân sự Marketing từ gợi ý.");
      return;
    }
    if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(cpqc)) {
      setSaveError("Nhập CPQC không âm, tối đa 16 chữ số nguyên và 2 chữ số thập phân.");
      return;
    }
    submitting.current = true;
    setSaving(true);
    setSaveError("");
    try {
      await api(editing ? `/api/marketing/mkt-report/${editing.id}` : "/api/marketing/mkt-report", {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify({
          ngay_bao_cao: form.get("ngay_bao_cao"),
          mkt: matches[0].id,
          team: form.get("team"),
          dich_vu: form.get("dich_vu"),
          san_pham: form.get("san_pham"),
          thi_truong: form.get("thi_truong"),
          cpqc,
          so_mess: Number(form.get("so_mess")),
        }),
      });
      setDialog(null);
      setNotice(editing ? "Đã cập nhật báo cáo MKT." : "Đã thêm báo cáo MKT.");
      reload();
      suggestions.reload();
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : "Không lưu được báo cáo MKT");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="Báo cáo MKT" actions={marketingTeamRoles.includes(role) && (
        <Button onClick={() => openDialog("create")}><Plus /> Thêm mới</Button>
      )} />
      <MarketingWorkspaceNav page="mkt" />
      {notice && <p role="status" className="mb-3 text-sm">{notice}</p>}
      {error && <InlineAlert>{error}</InlineAlert>}
      <DataTable rows={rows} loading={loading} getRowId={(row) => row.id} columns={tableColumns} />
      <ServerPagination paging={paging} loading={loading} />
      <Dialog open={open} onOpenChange={(next) => { if (!next && !submitting.current) setDialog(null); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-4xl">
          <DialogHeader><DialogTitle>{dialog?.mode === "view" ? "Xem báo cáo MKT" : dialog?.mode === "edit" ? "Sửa báo cáo MKT" : "Thêm báo cáo MKT"}</DialogTitle></DialogHeader>
          <form key={editing?.id ?? "new"} onSubmit={saveReport} className="space-y-4">
            <fieldset disabled={readOnly} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Ngày báo cáo" htmlFor="mkt-report-ngay" required>
                <Input id="mkt-report-ngay" name="ngay_bao_cao" type="date" required disabled={saving}
                  defaultValue={editing ? editing.ngay_bao_cao ?? "" : new Date().toLocaleDateString("en-CA")} />
              </Field>
              <Field label="MKT" htmlFor="mkt-report-mkt" required>
                <Input id="mkt-report-mkt" name="mkt" list="mkt-report-members" autoComplete="off" required
                  value={memberInput ?? (readOnly ? editing?.mkt ?? "" : currentMember ? memberLabel(currentMember) : "")}
                  onChange={(event) => setMemberInput(event.target.value)}
                  placeholder={members.loading ? "Đang tải nhân sự…" : "Gõ tên hoặc email"} disabled={saving || members.loading} />
                <datalist id="mkt-report-members">
                  {members.rows.map((member) => (
                    <option key={member.id} value={memberLabel(member)} />
                  ))}
                </datalist>
              </Field>
              <Field label="Team" htmlFor="mkt-report-team" required>
                <Input id="mkt-report-team" name="team" defaultValue={editing?.team ?? "MKTSpeego"} required maxLength={200} disabled={saving} />
              </Field>
              <Field label="Dịch vụ" htmlFor="mkt-report-dich-vu" required>
                <NativeSelect id="mkt-report-dich-vu" name="dich_vu" defaultValue={editing?.dich_vu ?? ""} required disabled={saving}>
                  <option value="" disabled>Chọn dịch vụ</option>
                  {mktServiceOptions.map((service) => <option key={service} value={service}>{service}</option>)}
                </NativeSelect>
              </Field>
              {columns.filter(({ key }) => key === "san_pham" || key === "thi_truong").map(({ key, header }) => (
                <Field key={key} label={header} htmlFor={`mkt-report-${key}`} required>
                  <Input id={`mkt-report-${key}`} name={key} list={`mkt-report-options-${key}`}
                    required maxLength={200} disabled={saving} defaultValue={editing?.[key as "san_pham" | "thi_truong"] ?? ""} />
                  <datalist id={`mkt-report-options-${key}`}>
                    {suggestions.rows.filter(({ field }) => field === key).map(({ value }) => (
                      <option key={value} value={value} />
                    ))}
                  </datalist>
                </Field>
              ))}
              <Field label="CPQC" htmlFor="mkt-report-cpqc" required>
                <Input id="mkt-report-cpqc" name="cpqc" inputMode="decimal" placeholder="0" disabled={saving}
                  defaultValue={editing ? numberFormat.format(Number(editing.cpqc)) : ""}
                  onChange={(event) => { event.currentTarget.value = formatCost(event.currentTarget.value); }} />
              </Field>
              <Field label="Số mess" htmlFor="mkt-report-so-mess" required>
                <Input id="mkt-report-so-mess" name="so_mess" inputMode="numeric" pattern="[0-9]+" placeholder="0" disabled={saving} defaultValue={editing?.so_mess ?? ""}
                  onChange={(event) => { event.currentTarget.value = event.currentTarget.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 10); }} />
              </Field>
            </fieldset>
            {saveError && <InlineAlert>{saveError}</InlineAlert>}
            {members.error && <InlineAlert>{members.error}</InlineAlert>}
            {suggestions.error && <InlineAlert>{suggestions.error}</InlineAlert>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={saving} onClick={() => setDialog(null)}>{readOnly ? "Đóng" : "Hủy"}</Button>
              {!readOnly && <Button type="submit" disabled={saving || members.loading || !members.rows.length}>{saving ? "Đang lưu…" : "Lưu"}</Button>}
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => { if (!next) setRemoving(null); }}
        destructive
        title="Xóa báo cáo MKT?"
        description={removing ? `Báo cáo "${removing.san_pham}" của ${removing.mkt} sẽ bị xóa hẳn, không khôi phục được.` : ""}
        confirmLabel="Xóa"
        onConfirm={() => { if (removing) void removeReport(removing); }}
      />
    </>
  );
}
