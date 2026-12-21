"use client";

import { DataTable, type Column } from "@/components/shared/data-table";
import { useRef, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { marketingTeamRoles, mktServiceOptions } from "@speego/shared";
import { Field, InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { PageHeader } from "@/components/shared/page-header";
import { ServerPagination } from "@/components/shared/server-pagination";
import { useListData } from "@/features/accounting/live/list-query";
import { MarketingWorkspaceNav } from "@/features/marketing/workspace-nav";
import { useSession } from "@/features/auth/session-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

type ReportRow = {
  id: string;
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
  const [open, setOpen] = useState(false);
  const [memberInput, setMemberInput] = useState<string>();
  const members = useListData<{ id: string; name: string; email: string }>(
    "/api/marketing/mkt-report/members", "rows", {}, "Không tải được nhân sự Marketing",
    false, open && marketingTeamRoles.includes(role),
  );
  const suggestions = useListData<{ field: "san_pham" | "thi_truong"; value: string }>(
    "/api/marketing/mkt-report/suggestions", "rows", {}, "Không tải được gợi ý",
    false, open && marketingTeamRoles.includes(role),
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const submitting = useRef(false);
  const currentMember = members.rows.find((member) => member.id === id);

  async function createReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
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
      await api("/api/marketing/mkt-report", {
        method: "POST",
        body: JSON.stringify({
          mkt: matches[0].id,
          team: form.get("team"),
          dich_vu: form.get("dich_vu"),
          san_pham: form.get("san_pham"),
          thi_truong: form.get("thi_truong"),
          cpqc,
          so_mess: Number(form.get("so_mess")),
        }),
      });
      setOpen(false);
      setNotice("Đã thêm báo cáo MKT.");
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
        <Button onClick={() => { setSaveError(""); setNotice(""); setMemberInput(undefined); setOpen(true); }}><Plus /> Thêm mới</Button>
      )} />
      <MarketingWorkspaceNav page="mkt" />
      {notice && <p role="status" className="mb-3 text-sm">{notice}</p>}
      {error && <InlineAlert>{error}</InlineAlert>}
      <DataTable rows={rows} loading={loading} getRowId={(row) => row.id} columns={columns} />
      <ServerPagination paging={paging} loading={loading} />
      <Dialog open={open} onOpenChange={(next) => { if (!submitting.current) setOpen(next); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader><DialogTitle>Thêm báo cáo MKT</DialogTitle></DialogHeader>
          <form onSubmit={createReport} className="space-y-4">
            <div className="grid grid-cols-1 gap-4">
              <Field label="MKT" htmlFor="mkt-report-mkt" required>
                <Input id="mkt-report-mkt" name="mkt" list="mkt-report-members" autoComplete="off" required
                  value={memberInput ?? (currentMember ? memberLabel(currentMember) : "")}
                  onChange={(event) => setMemberInput(event.target.value)}
                  placeholder={members.loading ? "Đang tải nhân sự…" : "Gõ tên hoặc email"} disabled={saving || members.loading} />
                <datalist id="mkt-report-members">
                  {members.rows.map((member) => (
                    <option key={member.id} value={memberLabel(member)} />
                  ))}
                </datalist>
              </Field>
              <Field label="Team" htmlFor="mkt-report-team" required>
                <Input id="mkt-report-team" name="team" defaultValue="MKTSpeego" required maxLength={200} disabled={saving} />
              </Field>
              <Field label="Dịch vụ" htmlFor="mkt-report-dich-vu" required>
                <NativeSelect id="mkt-report-dich-vu" name="dich_vu" defaultValue="" required disabled={saving}>
                  <option value="" disabled>Chọn dịch vụ</option>
                  {mktServiceOptions.map((service) => <option key={service} value={service}>{service}</option>)}
                </NativeSelect>
              </Field>
              {columns.filter(({ key }) => key === "san_pham" || key === "thi_truong").map(({ key, header }) => (
                <Field key={key} label={header} htmlFor={`mkt-report-${key}`} required>
                  <Input id={`mkt-report-${key}`} name={key} list={`mkt-report-options-${key}`}
                    required maxLength={200} disabled={saving} />
                  <datalist id={`mkt-report-options-${key}`}>
                    {suggestions.rows.filter(({ field }) => field === key).map(({ value }) => (
                      <option key={value} value={value} />
                    ))}
                  </datalist>
                </Field>
              ))}
              <Field label="CPQC" htmlFor="mkt-report-cpqc" required>
                <Input id="mkt-report-cpqc" name="cpqc" inputMode="decimal" placeholder="0" disabled={saving}
                  onChange={(event) => { event.currentTarget.value = formatCost(event.currentTarget.value); }} />
              </Field>
              <Field label="Số mess" htmlFor="mkt-report-so-mess" required>
                <Input id="mkt-report-so-mess" name="so_mess" inputMode="numeric" pattern="[0-9]+" placeholder="0" disabled={saving}
                  onChange={(event) => { event.currentTarget.value = event.currentTarget.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 10); }} />
              </Field>
            </div>
            {saveError && <InlineAlert>{saveError}</InlineAlert>}
            {members.error && <InlineAlert>{members.error}</InlineAlert>}
            {suggestions.error && <InlineAlert>{suggestions.error}</InlineAlert>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>Hủy</Button>
              <Button type="submit" disabled={saving || members.loading || !members.rows.length}>{saving ? "Đang lưu…" : "Lưu"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
