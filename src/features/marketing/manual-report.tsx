"use client";

import { useRef, useState, type FormEvent } from "react";
import { Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { manualReports, marketingTeamRoles, type ManualReportKind } from "@speego/shared";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type Column } from "@/components/shared/data-table";
import { Field, InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { PageHeader } from "@/components/shared/page-header";
import { ServerPagination } from "@/components/shared/server-pagination";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useListData } from "@/features/accounting/live/list-query";
import { useSession } from "@/features/auth/session-provider";
import { RowMenu } from "@/features/crm/live/row-menu";
import { api } from "@/lib/api";
import { MarketingWorkspaceNav } from "./workspace-nav";

type Row = { id: string; ngay_bao_cao: string; mkt_id: string; mkt: string; data: Record<string, string | number> };
const numberFormat = new Intl.NumberFormat("vi-VN");

export function ManualReport({ kind }: { kind: ManualReportKind }) {
  const { title, fields } = manualReports[kind];
  const path = `/api/marketing/manual-reports/${kind}`;
  const { role, id } = useSession();
  const canWrite = marketingTeamRoles.includes(role);
  const { rows, loading, error, paging, reload } = useListData<Row>(path, "rows", {}, `Không tải được ${title}`, true);
  const [dialog, setDialog] = useState<{ mode: "create" | "view" | "edit"; row?: Row } | null>(null);
  const [removing, setRemoving] = useState<Row | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const submitting = useRef(false);
  const editing = dialog?.row;
  const readOnly = dialog?.mode === "view";
  const members = useListData<{ id: string; name: string }>(
    "/api/marketing/mkt-report/members", "rows", {}, "Không tải được nhân sự Marketing", false, dialog !== null && !readOnly && canWrite,
  );
  const memberOptions = editing && !members.rows.some((member) => member.id === editing.mkt_id)
    ? [{ id: editing.mkt_id, name: editing.mkt }, ...members.rows] : members.rows;

  function openDialog(mode: "create" | "view" | "edit", row?: Row) {
    setSaveError("");
    setNotice("");
    setDialog({ mode, row });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || readOnly) return;
    const form = new FormData(event.currentTarget);
    submitting.current = true;
    setSaving(true);
    setSaveError("");
    try {
      await api(editing ? `${path}/${editing.id}` : path, {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify({
          ngay_bao_cao: form.get("ngay_bao_cao"),
          mkt: form.get("mkt"),
          data: Object.fromEntries(fields.map(({ key, options }) => [key, options ? form.get(key) : Number(form.get(key))])),
        }),
      });
      setDialog(null);
      setNotice(editing ? `Đã cập nhật ${title}.` : `Đã thêm ${title}.`);
      reload();
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : `Không lưu được ${title}`);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  async function remove(row: Row) {
    setRemoving(null);
    try {
      await api(`${path}/${row.id}`, { method: "DELETE" });
      setNotice(`Đã xóa ${title}.`);
      reload();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : `Không xóa được ${title}`);
    }
  }

  const columns: Column<Row>[] = [
    { key: "mkt", header: "Tên nhân sự", cell: (row) => row.mkt },
    { key: "ngay_bao_cao", header: "Ngày báo cáo", cell: (row) => row.ngay_bao_cao.split("-").reverse().join("/") },
    ...fields.map(({ key, label, options }): Column<Row> => ({
      key, header: label,
      cell: (row) => row.data[key] == null ? "—" : options ? row.data[key] : numberFormat.format(Number(row.data[key])),
    })),
    { key: "actions", header: "Thao tác", cell: (row) => (
      <RowMenu label={`Thao tác báo cáo của ${row.mkt}`} items={[
        { key: "view", label: "Xem", icon: <Eye />, onClick: () => openDialog("view", row) },
        ...(canWrite ? [
          { key: "edit", label: "Sửa", icon: <Pencil />, onClick: () => openDialog("edit", row) },
          { key: "delete", label: "Xóa", icon: <Trash2 />, destructive: true, onClick: () => setRemoving(row) },
        ] : []),
      ]} />
    ) },
  ];

  return (
    <>
      <PageHeader title={title} actions={canWrite && <Button onClick={() => openDialog("create")}><Plus /> Thêm mới</Button>} />
      <MarketingWorkspaceNav page={kind} />
      {notice && <p role="status" className="mb-3 text-sm">{notice}</p>}
      {error && <InlineAlert>{error}</InlineAlert>}
      <DataTable rows={rows} loading={loading} getRowId={(row) => row.id} columns={columns} />
      <ServerPagination paging={paging} loading={loading} />
      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open && !submitting.current) setDialog(null); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-4xl">
          <DialogHeader><DialogTitle>{readOnly ? "Xem" : editing ? "Sửa" : "Thêm"} {title}</DialogTitle></DialogHeader>
          {/* Đợi danh sách nhân sự rồi mới dựng form, để ô chọn nhận đúng giá trị mặc định. */}
          {dialog && !readOnly && members.loading ? <p role="status" className="text-sm text-muted-foreground">Đang tải…</p> : dialog && (
            <form key={editing?.id ?? "new"} onSubmit={save} className="space-y-4">
              <fieldset disabled={readOnly || saving} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Field label="Tên nhân sự" htmlFor="manual-mkt" required>
                  <NativeSelect id="manual-mkt" name="mkt" required defaultValue={editing?.mkt_id ?? (members.rows.some((member) => member.id === id) ? id : "")}>
                    <option value="" disabled>Chọn nhân sự</option>
                    {memberOptions.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                  </NativeSelect>
                </Field>
                <Field label="Ngày báo cáo" htmlFor="manual-ngay" required>
                  <Input id="manual-ngay" name="ngay_bao_cao" type="date" required defaultValue={editing?.ngay_bao_cao ?? new Date().toLocaleDateString("en-CA")} />
                </Field>
                {fields.map(({ key, label, options }) => (
                  <Field key={key} label={label} htmlFor={`manual-${key}`} required>
                    {options ? (
                      <NativeSelect id={`manual-${key}`} name={key} required defaultValue={editing?.data[key] ?? ""}>
                        <option value="" disabled>Chọn</option>
                        {options.map((option) => <option key={option} value={option}>{option}</option>)}
                      </NativeSelect>
                    ) : (
                      <Input id={`manual-${key}`} name={key} type="number" min={0} max={1_000_000_000} step={1} required placeholder="0" defaultValue={editing?.data[key] ?? ""} />
                    )}
                  </Field>
                ))}
              </fieldset>
              {saveError && <InlineAlert>{saveError}</InlineAlert>}
              {members.error && <InlineAlert>{members.error}</InlineAlert>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" disabled={saving} onClick={() => setDialog(null)}>{readOnly ? "Đóng" : "Hủy"}</Button>
                {!readOnly && <Button type="submit" disabled={saving}>{saving ? "Đang lưu…" : "Lưu"}</Button>}
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => { if (!open) setRemoving(null); }}
        destructive
        title={`Xóa ${title}?`}
        description={removing ? `Báo cáo ngày ${removing.ngay_bao_cao.split("-").reverse().join("/")} của ${removing.mkt} sẽ bị xóa hẳn, không khôi phục được.` : ""}
        confirmLabel="Xóa"
        onConfirm={() => { if (removing) void remove(removing); }}
      />
    </>
  );
}
