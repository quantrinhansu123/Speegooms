"use client";

import { ServerPagination } from "@/components/shared/server-pagination";

import { useEffect, useState } from "react";
import { Plus, Save, X } from "lucide-react";
import {
  createPaymentRequestSchema,
  createPaymentRecipientSchema,
  type PaymentRecipient,
  paymentPayeeKindLabels,
  paymentPayeeKinds,
  paymentPurposeLabels,
  paymentPurposes,
  paymentStatusLabels,
  paymentStatuses,
} from "@speego/shared";
import { Field, InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { MoneyInput } from "@/components/shared/money-input";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { canPerform } from "@/config/permissions";
import { useSession } from "@/features/auth/session-provider";
import { FilterSelect, ListSearchBar, useAppliedSearch } from "@/features/crm/live/list-search-bar";
import { TableHScroll } from "@/features/crm/live/table-h-scroll";
import { ApiError, api } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { StatusTone } from "@/types/status";
import { useListData } from "./list-query";

export type PaymentRecord = {
  id: string;
  code: string;
  orderCode: string;
  customerName: string | null;
  payeeKind: keyof typeof paymentPayeeKindLabels;
  purpose: keyof typeof paymentPurposeLabels;
  payeeCode: string | null;
  payeeName: string | null;
  refCode: string | null;
  references: { source: string; code: string }[];
  content: string;
  amount: number;
  currency: string;
  accountNumber: string | null;
  bankName: string | null;
  transferFee: number;
  note: string | null;
  status: keyof typeof paymentStatusLabels;
  enteredBy: string | null;
  enteredAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  paidBy: string | null;
  paidAt: string | null;
};

type OrderOption = { code: string; customerName: string; accountingStatus: string };
type EmployeeOption = { code: string; name: string };

const statusTone: Record<PaymentRecord["status"], StatusTone> = {
  NHAP: "neutral",
  CHO_DUYET: "warning",
  DA_DUYET: "info",
  DA_CHI: "success",
  TU_CHOI: "danger",
  HUY: "neutral",
};

const kindOptions = paymentPayeeKinds.map((value) => [value, paymentPayeeKindLabels[value]] as const);
const purposeOptions = paymentPurposes.map((value) => [value, paymentPurposeLabels[value]] as const);
const statusOptions = paymentStatuses.map((value) => [value, paymentStatusLabels[value]] as const);

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("vi-VN") : "—");

function CreatePaymentDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (payment: PaymentRecord) => void }) {
  const [orders, setOrders] = useState<OrderOption[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [orderCode, setOrderCode] = useState("");
  const [payeeKind, setPayeeKind] = useState<PaymentRecord["payeeKind"]>("NHA_CUNG_CAP");
  const [purpose, setPurpose] = useState<PaymentRecord["purpose"]>("DAT_COC_XUONG");
  const [payeeName, setPayeeName] = useState("");
  const [payeeCode, setPayeeCode] = useState("");
  const [references, setReferences] = useState([{ source: "", code: "" }]);
  const [content, setContent] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [bankName, setBankName] = useState("");
  const [transferFee, setTransferFee] = useState<number | null>(0);
  const [recipients, setRecipients] = useState<PaymentRecipient[]>([]);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const bankKind = payeeKind === "NHA_CUNG_CAP" || payeeKind === "DOI_TAC_VAN_CHUYEN" ? payeeKind : null;

  useEffect(() => {
    if (!bankKind) return;
    let cancelled = false;
    api<{ recipients: PaymentRecipient[] }>(`/api/ke-toan/payment-recipients?kind=${bankKind}`)
      .then((body) => { if (!cancelled) setRecipients(body.recipients); })
      .catch(() => { if (!cancelled) setRecipients([]); });
    return () => { cancelled = true; };
  }, [bankKind]);

  /** Tạo người nhận mới trong danh bạ để chọn lại cho các đề nghị sau. */
  const saveRecipient = async () => {
    if (!bankKind) return;
    const parsed = createPaymentRecipientSchema.safeParse({ kind: bankKind, name: payeeName, accountNumber, bankName });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ"); return; }
    setError(undefined);
    try {
      const body = await api<{ recipient: PaymentRecipient }>("/api/ke-toan/payment-recipients", { method: "POST", body: JSON.stringify(parsed.data) });
      setRecipients((current) => [...current.filter((item) => item.code !== body.recipient.code), body.recipient]);
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Không tạo được người nhận"); }
  };

  useEffect(() => {
    let cancelled = false;
    api<{ orders: OrderOption[] }>("/api/ke-toan/payment-orders")
      .then((body) => { if (!cancelled) setOrders(body.orders); })
      .catch((cause) => { if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Không tải được danh sách đơn hàng"); })
      .finally(() => { if (!cancelled) setLoadingOrders(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    api<{ employees: EmployeeOption[] }>("/api/ke-toan/payment-employees")
      .then((body) => { if (!cancelled) setEmployees(body.employees); })
      .catch((cause) => { if (!cancelled) setError(cause instanceof ApiError ? cause.message : "Không tải được danh sách nhân viên"); });
    return () => { cancelled = true; };
  }, []);

  const submit = async () => {
    const parsed = createPaymentRequestSchema.safeParse({
      orderCode,
      payeeKind,
      purpose,
      payeeName,
      payeeCode,
      references: references.filter((reference) => reference.source.trim() || reference.code.trim()),
      content,
      amount: amount ?? 0,
      currency: "VND",
      note,
      accountNumber: bankKind ? accountNumber : undefined,
      bankName: bankKind ? bankName : undefined,
      transferFee: transferFee ?? 0,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ");
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      const body = await api<{ payment: PaymentRecord }>("/api/ke-toan/payments", { method: "POST", body: JSON.stringify(parsed.data) });
      onCreated(body.payment);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Không tạo được đề nghị");
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nhập đề nghị thanh toán</DialogTitle>
          <DialogDescription>Bước 1/3 (Nhập). Sau đó gửi duyệt, rồi Kế toán ghi nhận chi. Chỉ ghi nhận trạng thái, không chuyển tiền thật.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Đơn hàng" htmlFor="pay-order" required className="sm:col-span-2" hint="Chỉ lập đề nghị chi cho đơn đã có xác nhận Đã cọc của Kế toán.">
            <NativeSelect id="pay-order" value={orderCode} onChange={(event) => setOrderCode(event.target.value)} disabled={loadingOrders}>
              <option value="">{loadingOrders ? "Đang tải…" : orders.length === 0 ? "Chưa có đơn đã cọc" : "Chọn đơn hàng"}</option>
              {orders.map((order) => (
                <option key={order.code} value={order.code}>{order.code} · {order.customerName}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Đối tượng nhận" htmlFor="pay-kind" required>
            <NativeSelect id="pay-kind" value={payeeKind} onChange={(event) => {
              const next = event.target.value as PaymentRecord["payeeKind"];
              setPayeeKind(next);
              setPurpose(next === "NHA_CUNG_CAP" ? "DAT_COC_XUONG" : next === "NHAN_VIEN" ? "KHAC" : "CUOC_VAN_CHUYEN");
              setPayeeCode("");
              setPayeeName("");
              setAccountNumber("");
              setBankName("");
            }}>
              {kindOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </NativeSelect>
          </Field>
          <Field label="Mục đích" htmlFor="pay-purpose" required>
            <NativeSelect id="pay-purpose" value={purpose} onChange={(event) => setPurpose(event.target.value as PaymentRecord["purpose"])}>
              {purposeOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </NativeSelect>
          </Field>
          {bankKind && (
            <Field label="Người nhận đã lưu" htmlFor="pay-recipient" className="sm:col-span-2">
              <NativeSelect id="pay-recipient" value="" onChange={(event) => {
                const recipient = recipients.find((item) => item.code === event.target.value);
                if (!recipient) return;
                setPayeeName(recipient.name); setAccountNumber(recipient.accountNumber); setBankName(recipient.bankName);
              }}>
                <option value="">{recipients.length === 0 ? "Chưa có người nhận đã lưu" : "Chọn để điền tự động"}</option>
                {recipients.map((item) => <option key={item.code} value={item.code}>{item.name} · {item.bankName} · {item.accountNumber}</option>)}
              </NativeSelect>
            </Field>
          )}
          <Field label="Người nhận" htmlFor="pay-payee" required>
            {payeeKind === "NHAN_VIEN" ? (
              <NativeSelect id="pay-payee" value={payeeCode} onChange={(event) => {
                const employee = employees.find((item) => item.code === event.target.value);
                setPayeeCode(employee?.code ?? "");
                setPayeeName(employee?.name ?? "");
              }}>
                <option value="">Chọn nhân viên</option>
                {employees.map((employee) => <option key={employee.code} value={employee.code}>{employee.name} · {employee.code}</option>)}
              </NativeSelect>
            ) : <Input id="pay-payee" value={payeeName} maxLength={200} onChange={(event) => setPayeeName(event.target.value)} placeholder={payeeKind === "NHA_CUNG_CAP" ? "Tên nhà cung cấp" : "Tên đối tác vận chuyển"} />}
          </Field>
          <Field label="Mã người nhận" htmlFor="pay-payee-code">
            <Input id="pay-payee-code" value={payeeKind === "NHAN_VIEN" ? payeeCode : "Tự động tạo khi lưu"} readOnly disabled />
          </Field>
          {bankKind && <>
            <Field label="Số tài khoản" htmlFor="pay-account" required>
              <Input id="pay-account" value={accountNumber} maxLength={64} inputMode="numeric" onChange={(event) => setAccountNumber(event.target.value)} />
            </Field>
            <Field label="Tên ngân hàng" htmlFor="pay-bank" required>
              <Input id="pay-bank" value={bankName} maxLength={200} onChange={(event) => setBankName(event.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <Button type="button" variant="outline" size="sm" onClick={() => void saveRecipient()}><Plus aria-hidden /> Tạo người nhận (lưu vào danh bạ)</Button>
            </div>
          </>}
          <div className="space-y-2 sm:col-span-2">
            <p className="text-sm font-medium">Mã tham chiếu theo nguồn</p>
            {references.map((reference, index) => (
              <div key={index} className="flex gap-2">
                <Input aria-label={`Nguồn tham chiếu ${index + 1}`} placeholder="Nguồn, ví dụ Shopee" maxLength={100} value={reference.source} onChange={(event) => setReferences((current) => current.map((item, i) => i === index ? { ...item, source: event.target.value } : item))} />
                <Input aria-label={`Mã tham chiếu ${index + 1}`} placeholder="Mã từ nguồn" maxLength={100} value={reference.code} onChange={(event) => setReferences((current) => current.map((item, i) => i === index ? { ...item, code: event.target.value } : item))} />
                {references.length > 1 && <Button type="button" variant="outline" size="icon" aria-label={`Xóa mã tham chiếu ${index + 1}`} onClick={() => setReferences((current) => current.filter((_, i) => i !== index))}><X aria-hidden /></Button>}
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" disabled={references.length >= 20} onClick={() => setReferences((current) => [...current, { source: "", code: "" }])}><Plus aria-hidden /> Thêm mã</Button>
          </div>
          <Field label="Nội dung thanh toán" htmlFor="pay-content" required className="sm:col-span-2">
            <Textarea id="pay-content" value={content} maxLength={500} rows={3} onChange={(event) => setContent(event.target.value)} placeholder="Ví dụ: Đặt cọc đợt 1 cho xưởng, đơn HD-0001" />
          </Field>
          <Field label="Số tiền (VND)" htmlFor="pay-amount" required>
            <MoneyInput id="pay-amount" value={amount} onValueChange={setAmount} fractionDigits={0} />
          </Field>
          <Field label="Phí chuyển tiền (VND)" htmlFor="pay-fee">
            <MoneyInput id="pay-fee" value={transferFee} onValueChange={setTransferFee} fractionDigits={0} />
          </Field>
          <Field label="Ghi chú" htmlFor="pay-note">
            <Input id="pay-note" value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} />
          </Field>
        </div>
        {error && <InlineAlert>{error}</InlineAlert>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}><X /> Hủy</Button>
          <Button onClick={submit} disabled={saving || !orderCode}><Save aria-hidden /> {saving ? "Đang lưu…" : "Tạo mới"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="grid grid-cols-[9rem_1fr] gap-2 border-b py-2 text-sm last:border-0"><dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 break-words font-medium">{children}</dd></div>;
}

/** Chi tiết một đề nghị thanh toán: người nhận, số tài khoản, ngân hàng, số tiền, phí và các bước duyệt. */
function PaymentDetailDialog({ row, onClose }: { row: PaymentRecord; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Đề nghị {row.code}</DialogTitle>
          <DialogDescription>{paymentStatusLabels[row.status]} · đơn hàng {row.orderCode}{row.customerName ? ` · ${row.customerName}` : ""}</DialogDescription>
        </DialogHeader>
        <dl>
          <DetailRow label="Đối tượng nhận">{paymentPayeeKindLabels[row.payeeKind]}</DetailRow>
          <DetailRow label="Mục đích">{paymentPurposeLabels[row.purpose]}</DetailRow>
          <DetailRow label="Tên người nhận">{row.payeeName || "—"}{row.payeeCode ? ` (${row.payeeCode})` : ""}</DetailRow>
          <DetailRow label="Số tài khoản">{row.accountNumber || "—"}</DetailRow>
          <DetailRow label="Tên ngân hàng">{row.bankName || "—"}</DetailRow>
          <DetailRow label="Số tiền">{formatMoney(row.amount, row.currency)}</DetailRow>
          <DetailRow label="Phí chuyển tiền">{row.transferFee > 0 ? formatMoney(row.transferFee, row.currency) : "—"}</DetailRow>
          <DetailRow label="Nội dung">{row.content}</DetailRow>
          {row.references?.length > 0 && <DetailRow label="Mã tham chiếu">{row.references.map((reference) => `${reference.source}: ${reference.code}`).join(", ")}</DetailRow>}
          {row.note && <DetailRow label="Ghi chú">{row.note}</DetailRow>}
          <DetailRow label="Nhập">{row.enteredBy ?? "—"} · {day(row.enteredAt)}</DetailRow>
          <DetailRow label="Duyệt">{row.approvedBy ? `${row.approvedBy} · ${day(row.approvedAt)}` : "—"}</DetailRow>
          <DetailRow label="Chi">{row.paidBy ? `${row.paidBy} · ${day(row.paidAt)}` : "—"}</DetailRow>
        </dl>
        <DialogFooter><Button variant="outline" onClick={onClose}><X /> Đóng</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Đề nghị thanh toán lấy từ API: tìm theo mã, đơn, người nhận, tham chiếu, khách, nội dung thanh toán. */
export function PaymentsLiveView() {
  const user = useSession();
  const canCreate = canPerform(user.role, "pay.create");
  const filters = useAppliedSearch({ q: "", from: "", to: "", status: "", payeeKind: "", purpose: "" });
  const { rows, loading, error, reload, paging } = useListData<PaymentRecord>("/api/ke-toan/payments", "payments", filters.applied, "Không tải được đề nghị thanh toán", true);
  const [notice, setNotice] = useState<string>();
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<PaymentRecord | null>(null);

  return (
    <>
      <PageHeader
        title="Đề nghị thanh toán"
        description="Nhà cung cấp, đối tác vận chuyển và nhân viên công ty. Ba bước: nhập, duyệt, ghi nhận chi."
        actions={canCreate && <Button size="lg" onClick={() => setCreating(true)}><Plus aria-hidden /> Tạo mới</Button>}
      />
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
        dateLabel="Từ ngày nhập"
        searchPlaceholder="Mã đề nghị, đơn hàng, người nhận, tham chiếu, khách, nội dung thanh toán…"
      >
        <FilterSelect id="pay-filter-status" label="Trạng thái" value={filters.draft.status} onChange={(value) => filters.set("status", value)} options={statusOptions} />
        <FilterSelect id="pay-filter-kind" label="Đối tượng nhận" value={filters.draft.payeeKind} onChange={(value) => filters.set("payeeKind", value)} options={kindOptions} />
        <FilterSelect id="pay-filter-purpose" label="Mục đích" value={filters.draft.purpose} onChange={(value) => filters.set("purpose", value)} options={purposeOptions} />
      </ListSearchBar>
      <TableHScroll className="-mx-1 overscroll-x-contain">
        <table className="w-max min-w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="px-3 py-2 font-medium">Đề nghị</th>
              <th className="px-3 py-2 font-medium">Đơn hàng</th>
              <th className="px-3 py-2 font-medium">Người nhận</th>
              <th className="px-3 py-2 font-medium">Tài khoản nhận</th>
              <th className="min-w-56 px-3 py-2 font-medium">Nội dung thanh toán</th>
              <th className="px-3 py-2 text-right font-medium">Số tiền</th>
              <th className="px-3 py-2 font-medium">Trạng thái</th>
              <th className="px-3 py-2 font-medium">Nhập</th>
              <th className="px-3 py-2 font-medium">Duyệt</th>
              <th className="px-3 py-2 font-medium">Chi</th>
              <th className="px-3 py-2 font-medium">Chi tiết</th>
            </tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 && (
              <tr><td colSpan={11} className="px-3 py-8 text-center text-muted-foreground">Đang tải…</td></tr>
            )}
            {!loading && rows.length === 0 && (
              <tr><td colSpan={11} className="px-3 py-8 text-center text-muted-foreground">{filters.active ? "Không có kết quả." : "Chưa có đề nghị thanh toán."}</td></tr>
            )}
            {rows.map((row) => (
              <tr key={row.id} className="border-b align-top last:border-0">
                <td className="px-3 py-3 font-mono text-xs font-medium whitespace-nowrap">{row.code}</td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <span className="font-mono text-xs">{row.orderCode}</span>
                  {row.customerName && <p className="max-w-40 truncate text-xs text-muted-foreground" title={row.customerName}>{row.customerName}</p>}
                </td>
                <td className="px-3 py-3">
                  <p className="max-w-52 truncate font-medium" title={row.payeeName ?? undefined}>{row.payeeName || "—"}</p>
                  <p className="text-xs text-muted-foreground">{paymentPayeeKindLabels[row.payeeKind]} · {paymentPurposeLabels[row.purpose]}</p>
                  {row.accountNumber && <p className="text-xs text-muted-foreground">{row.bankName} · STK {row.accountNumber}</p>}
                  {row.references?.map((reference, index) => <p key={index} className="font-mono text-xs text-muted-foreground">{reference.source}: {reference.code}</p>)}
                </td>
                <td className="px-3 py-3 text-xs">
                  {row.accountNumber ? <><p className="font-mono text-sm font-medium">{row.accountNumber}</p><p className="text-muted-foreground">{row.bankName}</p></> : "—"}
                </td>
                <td className="min-w-56 max-w-80 px-3 py-3 whitespace-pre-line" title={row.content}>{row.content}</td>
                <td className="px-3 py-3 text-right whitespace-nowrap">{formatMoney(row.amount, row.currency)}{row.transferFee > 0 && <p className="text-xs text-muted-foreground">Phí CK: {formatMoney(row.transferFee, row.currency)}</p>}</td>
                <td className="px-3 py-3 whitespace-nowrap"><StatusBadge tone={statusTone[row.status]}>{paymentStatusLabels[row.status]}</StatusBadge></td>
                <td className="px-3 py-3 text-xs whitespace-nowrap">{row.enteredBy ?? "—"}<br /><span className="text-muted-foreground">{day(row.enteredAt)}</span></td>
                <td className="px-3 py-3 text-xs whitespace-nowrap">{row.approvedBy ? <>{row.approvedBy}<br /><span className="text-muted-foreground">{day(row.approvedAt)}</span></> : "—"}</td>
                <td className="px-3 py-3 text-xs whitespace-nowrap">{row.paidBy ? <>{row.paidBy}<br /><span className="text-muted-foreground">{day(row.paidAt)}</span></> : "—"}</td>
                <td className="px-3 py-3"><Button type="button" variant="outline" size="sm" onClick={() => setDetail(row)}>Xem chi tiết</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableHScroll>
      <ServerPagination paging={paging} loading={loading} />
      {detail && <PaymentDetailDialog row={detail} onClose={() => setDetail(null)} />}
      {creating && (
        <CreatePaymentDialog
          onClose={() => setCreating(false)}
          onCreated={(payment) => {
            setCreating(false);
            setNotice(`Đã tạo đề nghị ${payment.code}.`);
            reload();
          }}
        />
      )}
    </>
  );
}
