"use client";

import { ServerPagination } from "@/components/shared/server-pagination";

import { useEffect, useRef, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { Banknote, ChevronDown, Plus, Save, Users, X } from "lucide-react";
import { createPayrollSchema, updatePayrollSchema, payrollNet } from "@speego/shared";
import { Field, InlineAlert } from "@/components/shared/form-fields";
import { MoneyInput } from "@/components/shared/money-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { departmentLabels, departmentOptions } from "@/config/departments";
import { canPerform } from "@/config/permissions";
import { useSession } from "@/features/auth/session-provider";
import { FilterSelect, ListSearchBar, useAppliedSearch } from "@/features/crm/live/list-search-bar";
import { TableHScroll } from "@/features/crm/live/table-h-scroll";
import { ApiError, api } from "@/lib/api";
import { formatNumber, formatVnd, formatVndCompact } from "@/lib/format";
import { matchesQuery } from "@/lib/text";
import { useListData } from "./list-query";
import { InternalLedgerSection } from "./internal-ledger-section";

type PayrollRecord = {
  id: string;
  code: string;
  period: string;
  employeeCode: string;
  fullName: string;
  department: string;
  position: string | null;
  baseSalary: number;
  allowance: number;
  insuranceDeduction: number;
  netPay: number;
};

type EmployeeOption = { code: string; name: string; department: string; position: string };
const employeeLabel = (employee: EmployeeOption) => `${employee.code} · ${employee.name}`;

const departmentFilter = departmentOptions.map((option) => [option.value, option.label] as const);
const departmentName = (value: string) => (departmentLabels as Record<string, string>)[value] ?? value;
const currentMonth = () => new Date().toISOString().slice(0, 7);
/** Ô chọn nhân viên có tìm kiếm theo mã hoặc tên; hai ô (Nhân viên, Mã nhân sự) dùng chung một lựa chọn. */
function EmployeePicker({ id, placeholder, employees, employee, onSelect, disabled, status }: {
  id: string; placeholder: string; employees: EmployeeOption[]; employee: EmployeeOption | null;
  onSelect: (employee: EmployeeOption | null) => void; disabled: boolean; status?: string;
}) {
  const [input, setInput] = useState("");
  const lastLabel = useRef("");
  useEffect(() => {
    // Ô kia chọn hoặc bỏ chọn thì ô này theo: có người thì hiện "MÃ · Tên", bỏ chọn thì xóa chữ đang hiện nhãn cũ.
    if (employee) { lastLabel.current = employeeLabel(employee); setInput(lastLabel.current); }
    else setInput((current) => (current === lastLabel.current ? "" : current));
  }, [employee]);
  return (
    <Combobox.Root items={employees} value={employee} inputValue={input} disabled={disabled}
      itemToStringLabel={employeeLabel} isItemEqualToValue={(a, b) => a.code === b.code}
      filter={(item, query) => matchesQuery(query, item.name, item.code)}
      onValueChange={onSelect}
      onInputValueChange={(value, details) => {
        setInput(value);
        if (details.reason === "input-change") onSelect(null);
      }}>
      <Combobox.InputGroup className="relative">
        <Combobox.Input id={id} aria-required="true" render={<Input className="pr-16" />} placeholder={status ?? placeholder} />
        <div className="absolute inset-y-0 right-1 flex items-center">
          <Combobox.Clear aria-label="Bỏ chọn nhân viên" className="rounded p-1.5 hover:bg-muted"><X className="size-4" aria-hidden /></Combobox.Clear>
          <Combobox.Trigger aria-label="Mở danh sách nhân viên" className="rounded p-1.5 hover:bg-muted"><ChevronDown className="size-4" aria-hidden /></Combobox.Trigger>
        </div>
      </Combobox.InputGroup>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="z-[60]">
          <Combobox.Popup className="w-[max(var(--anchor-width),20rem)] rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md">
            <Combobox.Empty className="px-3 py-2 text-muted-foreground">Không có nhân viên phù hợp.</Combobox.Empty>
            <Combobox.List className="max-h-60 overflow-y-auto overscroll-contain">
              {(item: EmployeeOption) => <Combobox.Item key={item.code} value={item} className="cursor-default break-words rounded px-3 py-2 outline-none data-highlighted:bg-muted data-selected:font-semibold">
                {employeeLabel(item)}
              </Combobox.Item>}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

function CreatePayrollDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (row: PayrollRecord) => void }) {
  const [period, setPeriod] = useState(currentMonth());
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loadingEmployees, setLoadingEmployees] = useState(true);
  const [employeeError, setEmployeeError] = useState<string>();
  const [employee, setEmployee] = useState<EmployeeOption | null>(null);
  const [baseSalary, setBaseSalary] = useState<number | null>(null);
  const [allowance, setAllowance] = useState<number | null>(0);
  const [insurance, setInsurance] = useState<number | null>(0);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const net = payrollNet({ baseSalary: baseSalary ?? 0, allowance: allowance ?? 0, insuranceDeduction: insurance ?? 0 });

  useEffect(() => {
    let cancelled = false;
    api<{ employees: EmployeeOption[] }>("/api/ke-toan/payroll-employees")
      .then((body) => { if (!cancelled) setEmployees(body.employees); })
      .catch((cause) => { if (!cancelled) setEmployeeError(cause instanceof ApiError ? cause.message : "Không tải được danh sách nhân viên"); })
      .finally(() => { if (!cancelled) setLoadingEmployees(false); });
    return () => { cancelled = true; };
  }, []);

  const submit = async () => {
    if (!employee) {
      setError("Vui lòng chọn nhân viên");
      return;
    }
    if (baseSalary == null) {
      setError("Nhập lương cơ bản");
      return;
    }
    const parsed = createPayrollSchema.safeParse({
      period,
      employeeCode: employee.code,
      fullName: employee.name,
      department: employee.department,
      position: employee.position,
      baseSalary,
      allowance: allowance ?? 0,
      insuranceDeduction: insurance ?? 0,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ");
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      const body = await api<{ payroll: PayrollRecord }>("/api/ke-toan/payroll", { method: "POST", body: JSON.stringify(parsed.data) });
      onCreated(body.payroll);
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 409 ? "Nhân sự này đã có dòng lương trong kỳ" : cause instanceof ApiError ? cause.message : "Không lưu được dòng lương");
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nhập dòng lương</DialogTitle>
          <DialogDescription>Một dòng lương của một nhân sự trong một kỳ. Thực nhận = lương cơ bản + phụ cấp − khấu trừ bảo hiểm.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nhân viên" htmlFor="pr-employee" required className="sm:col-span-2">
            <EmployeePicker id="pr-employee" placeholder="Tìm tên hoặc mã nhân viên…" employees={employees} employee={employee} onSelect={(item) => { setEmployee(item); setError(undefined); }}
              disabled={loadingEmployees || saving || employees.length === 0} status={loadingEmployees ? "Đang tải nhân viên…" : employeeError ? "Không tải được danh sách nhân viên" : employees.length === 0 ? "Chưa có nhân viên" : undefined} />
          </Field>
          <Field label="Kỳ lương" htmlFor="pr-period" required>
            <Input id="pr-period" type="month" value={period} onChange={(event) => setPeriod(event.target.value)} />
          </Field>
          <Field label="Mã nhân sự" htmlFor="pr-code" required>
            <EmployeePicker id="pr-code" placeholder="Tìm mã hoặc tên…" employees={employees} employee={employee} onSelect={(item) => { setEmployee(item); setError(undefined); }}
              disabled={loadingEmployees || saving || employees.length === 0} status={loadingEmployees ? "Đang tải nhân viên…" : employeeError ? "Không tải được danh sách nhân viên" : employees.length === 0 ? "Chưa có nhân viên" : undefined} />
          </Field>
          <Field label="Họ tên" htmlFor="pr-name" required>
            <Input id="pr-name" value={employee?.name ?? ""} readOnly />
          </Field>
          <Field label="Phòng ban" htmlFor="pr-dept" required>
            <Input id="pr-dept" value={departmentName(employee?.department ?? "")} readOnly />
          </Field>
          <Field label="Vị trí" htmlFor="pr-position" className="sm:col-span-2">
            <Input id="pr-position" value={employee?.position ?? ""} readOnly />
          </Field>
          <Field label="Lương cơ bản (VND)" htmlFor="pr-base" required>
            <MoneyInput id="pr-base" value={baseSalary} onValueChange={setBaseSalary} fractionDigits={0} />
          </Field>
          <Field label="Phụ cấp (VND)" htmlFor="pr-allowance">
            <MoneyInput id="pr-allowance" value={allowance} onValueChange={setAllowance} fractionDigits={0} />
          </Field>
          <Field label="Khấu trừ bảo hiểm (VND)" htmlFor="pr-insurance">
            <MoneyInput id="pr-insurance" value={insurance} onValueChange={setInsurance} fractionDigits={0} />
          </Field>
          <p className="self-end text-sm">Thực nhận: <strong>{formatVnd(net)}</strong></p>
        </div>
        {employeeError && <InlineAlert>{employeeError}</InlineAlert>}
        {error && <InlineAlert>{error}</InlineAlert>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}><X /> Hủy</Button>
          <Button onClick={submit} disabled={saving || loadingEmployees || !employee}><Save aria-hidden /> {saving ? "Đang lưu…" : "Lưu dòng lương"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditPayrollDialog({ row, onClose, onSaved }: { row: PayrollRecord; onClose: () => void; onSaved: (row: PayrollRecord) => void }) {
  const [baseSalary, setBaseSalary] = useState<number | null>(row.baseSalary);
  const [allowance, setAllowance] = useState<number | null>(row.allowance);
  const [insurance, setInsurance] = useState<number | null>(row.insuranceDeduction);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const net = payrollNet({ baseSalary: baseSalary ?? 0, allowance: allowance ?? 0, insuranceDeduction: insurance ?? 0 });
  const submit = async () => {
    const parsed = updatePayrollSchema.safeParse({ baseSalary: baseSalary ?? 0, allowance: allowance ?? 0, insuranceDeduction: insurance ?? 0 });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ"); return; }
    setSaving(true); setError(undefined);
    try {
      const body = await api<{ payroll: PayrollRecord }>(`/api/ke-toan/payroll/${row.id}`, { method: "PATCH", body: JSON.stringify(parsed.data) });
      onSaved(body.payroll);
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Không lưu được dòng lương"); setSaving(false); }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Sửa dòng lương {row.code}</DialogTitle>
          <DialogDescription>{row.fullName} · kỳ {row.period.split("-").reverse().join("/")}. Thực nhận = lương cơ bản + phụ cấp − khấu trừ bảo hiểm.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Lương cơ bản (VND)" htmlFor="pr-edit-base" required><MoneyInput id="pr-edit-base" value={baseSalary} onValueChange={setBaseSalary} fractionDigits={0} /></Field>
          <Field label="Phụ cấp (VND)" htmlFor="pr-edit-allowance"><MoneyInput id="pr-edit-allowance" value={allowance} onValueChange={setAllowance} fractionDigits={0} /></Field>
          <Field label="Khấu trừ bảo hiểm (VND)" htmlFor="pr-edit-insurance"><MoneyInput id="pr-edit-insurance" value={insurance} onValueChange={setInsurance} fractionDigits={0} /></Field>
          <p className="self-end text-sm">Thực nhận: <strong>{formatVnd(net)}</strong></p>
        </div>
        {error && <InlineAlert>{error}</InlineAlert>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}><X /> Hủy</Button>
          <Button onClick={submit} disabled={saving}><Save aria-hidden /> {saving ? "Đang lưu…" : "Lưu thay đổi"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PayrollSection({ canWrite }: { canWrite: boolean }) {
  const filters = useAppliedSearch({ q: "", from: "", to: "", department: "" });
  const { rows, loading, error, reload, paging } = useListData<PayrollRecord>("/api/ke-toan/payroll", "payroll", filters.applied, "Không tải được bảng lương", true);
  const [notice, setNotice] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<PayrollRecord | null>(null);

  const totalNet = Number(paging.summary.totalNet ?? 0);

  return (
    <>
      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        <StatCard label="Quỹ lương thực nhận" value={formatVndCompact(totalNet)} icon={Banknote} caption="Theo bộ lọc hiện tại" />
        <StatCard label="Dòng lương" value={formatNumber(paging.total)} icon={Users} caption="Mỗi nhân sự một dòng mỗi kỳ" />
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Chưa tính thuế TNCN và chưa kết nối hệ thống chi trả.</p>
        {canWrite && <Button onClick={() => setCreating(true)}><Plus aria-hidden /> Nhập mới</Button>}
      </div>
      {notice && <InlineAlert tone="success" className="mb-4">{notice}</InlineAlert>}
      {error && <InlineAlert className="mb-4">{error}</InlineAlert>}
      <ListSearchBar
        q={filters.draft.q}
        from={filters.draft.from}
        to={filters.draft.to}
        onQ={(value) => filters.set("q", value)}
        onFrom={(value) => filters.set("from", value)}
        onTo={(value) => filters.set("to", value)}
        onSearch={filters.search}
        onReset={filters.reset} activeCount={filters.activeCount}
        dateLabel="Từ kỳ (ngày đầu kỳ)"
        searchPlaceholder="Mã, tên nhân sự, phòng ban, vị trí…"
      >
        <FilterSelect id="pr-filter-dept" label="Phòng ban" value={filters.draft.department} onChange={(value) => filters.set("department", value)} options={departmentFilter} />
      </ListSearchBar>
      <TableHScroll className="-mx-1 overscroll-x-contain">
        <table className="w-max min-w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="px-3 py-2 font-medium">Mã</th>
              <th className="px-3 py-2 font-medium">Kỳ</th>
              <th className="px-3 py-2 font-medium">Nhân sự</th>
              <th className="px-3 py-2 font-medium">Phòng ban</th>
              <th className="px-3 py-2 font-medium">Vị trí</th>
              <th className="px-3 py-2 text-right font-medium">Lương cơ bản</th>
              <th className="px-3 py-2 text-right font-medium">Phụ cấp</th>
              <th className="px-3 py-2 text-right font-medium">Khấu trừ BH</th>
              <th className="px-3 py-2 text-right font-medium">Thực nhận</th>
              {canWrite && <th className="px-3 py-2 font-medium">Thao tác</th>}
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 && <tr><td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">Đang tải…</td></tr>}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={9} className="px-3 py-8 text-center text-muted-foreground">{filters.active ? "Không có kết quả." : "Chưa có dòng lương."}</td></tr>
            )}
            {rows.map((row) => (
              <tr key={row.id} className="border-b last:border-0">
                <td className="px-3 py-3 font-mono text-xs whitespace-nowrap">{row.code}</td>
                <td className="px-3 py-3 whitespace-nowrap">{row.period.split("-").reverse().join("/")}</td>
                <td className="px-3 py-3 whitespace-nowrap"><span className="font-medium">{row.fullName}</span><p className="text-xs text-muted-foreground">{row.employeeCode}</p></td>
                <td className="px-3 py-3 whitespace-nowrap">{departmentName(row.department)}</td>
                <td className="px-3 py-3 whitespace-nowrap">{row.position || "—"}</td>
                <td className="px-3 py-3 text-right whitespace-nowrap">{formatVnd(row.baseSalary)}</td>
                <td className="px-3 py-3 text-right whitespace-nowrap">{formatVnd(row.allowance)}</td>
                <td className="px-3 py-3 text-right whitespace-nowrap">−{formatVnd(row.insuranceDeduction)}</td>
                <td className="px-3 py-3 text-right font-semibold whitespace-nowrap">{formatVnd(row.netPay)}</td>
                {canWrite && <td className="px-3 py-3"><Button variant="ghost" size="sm" onClick={() => setEditing(row)}>Sửa</Button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </TableHScroll>
      <ServerPagination paging={paging} loading={loading} />
      {editing && <EditPayrollDialog row={editing} onClose={() => setEditing(null)} onSaved={(row) => { setEditing(null); setNotice(`Đã cập nhật dòng lương ${row.code}.`); reload(); }} />}
      {creating && (
        <CreatePayrollDialog
          onClose={() => setCreating(false)}
          onCreated={(row) => {
            setCreating(false);
            setNotice(`Đã nhập dòng lương ${row.code} cho ${row.fullName}.`);
            reload();
          }}
        />
      )}
    </>
  );
}

export function PayrollLiveView() {
  const user = useSession();
  return (
    <>
      <PageHeader title="Lương & chi phí nội bộ" description="Bảng lương nhân sự, thu chi nội bộ US và VN, thu chi ngân hàng." />
      <Tabs defaultValue="payroll">
        <TabsList aria-label="Các mục lương và chi phí nội bộ" className="mb-4 h-auto max-w-full flex-wrap justify-start">
          <TabsTrigger value="payroll">Bảng lương nhân sự</TabsTrigger>
          <TabsTrigger value="internal-ledger-us">Thu chi nội bộ US</TabsTrigger>
          <TabsTrigger value="internal-ledger">Thu chi nội bộ VN</TabsTrigger>
          <TabsTrigger value="bank">Thu chi ngân hàng</TabsTrigger>
        </TabsList>
        <TabsContent value="payroll"><PayrollSection canWrite={canPerform(user.role, "payroll.write")} /></TabsContent>
        <TabsContent value="internal-ledger-us"><InternalLedgerSection us canWrite={canPerform(user.role, "ledger.write")} /></TabsContent>
        <TabsContent value="internal-ledger"><InternalLedgerSection canWrite={canPerform(user.role, "ledger.write")} /></TabsContent>
        <TabsContent value="bank"><InternalLedgerSection bank canWrite={canPerform(user.role, "ledger.write")} /></TabsContent>
      </Tabs>
    </>
  );
}
