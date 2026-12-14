"use client";

import { useState } from "react";
import { Plus, Save, X } from "lucide-react";
import { confirmReceiptSchema, createReceiptRequestSchema, quoteCurrencies, type ReceiptRequestRecord } from "@speego/shared";
import { ConfirmDialog as ConfirmDeleteDialog } from "@/components/shared/confirm-dialog";
import { Field, InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { MoneyInput } from "@/components/shared/money-input";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { canPerform } from "@/config/permissions";
import { useSession } from "@/features/auth/session-provider";
import { TableHScroll } from "@/features/crm/live/table-h-scroll";
import { ApiError, api } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { BillPicker, BillThumbnails, useBillImages } from "./bill-picker";
import { useListData } from "./list-query";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("vi-VN") : "—");

function RequestDialog({ editing, onClose, onSaved }: { editing?: ReceiptRequestRecord; onClose: () => void; onSaved: () => void }) {
  const [customerName, setCustomerName] = useState(editing?.customerName ?? "");
  const [product, setProduct] = useState(editing?.product ?? "");
  const [amount, setAmount] = useState<number | null>(editing?.amount ?? null);
  const [currency, setCurrency] = useState(editing?.currency ?? "USD");
  const bill = useBillImages(editing?.billImages);
  const { images: billImages, uploading } = bill;
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    const parsed = createReceiptRequestSchema.safeParse({ customerName, product, amount: amount ?? 0, currency, billImages });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ"); return; }
    setSaving(true); setError(undefined);
    try { await api(editing ? `/api/ke-toan/receipts/${editing.id}` : "/api/ke-toan/receipts", { method: editing ? "PATCH" : "POST", body: JSON.stringify(parsed.data) }); onSaved(); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Không gửi được đề nghị"); setSaving(false); }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !saving && !uploading && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg" onPaste={saving ? undefined : bill.paste}>
        <DialogHeader>
          <DialogTitle>{editing ? `Sửa đề nghị ${editing.code}` : "Đề nghị xác nhận tiền về"}</DialogTitle>
          <DialogDescription>Đầu VN gửi thông tin để Kế toán US xác nhận đã nhận tiền.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tên khách hàng" htmlFor="rc-customer" required><Input id="rc-customer" value={customerName} maxLength={200} onChange={(event) => setCustomerName(event.target.value)} /></Field>
          <Field label="Tên hàng hóa" htmlFor="rc-product" required><Input id="rc-product" value={product} maxLength={300} onChange={(event) => setProduct(event.target.value)} /></Field>
          <Field label="Số tiền" htmlFor="rc-amount" required><MoneyInput id="rc-amount" value={amount} onValueChange={setAmount} fractionDigits={2} /></Field>
          <Field label="Loại tiền" htmlFor="rc-currency">
            <NativeSelect id="rc-currency" value={currency} onChange={(event) => setCurrency(event.target.value)}>{quoteCurrencies.map((code) => <option key={code} value={code}>{code}</option>)}</NativeSelect>
          </Field>
          <BillPicker label="Bill chuyển tiền của khách" bill={bill} pasteEnabled disabled={saving} />
        </div>
        {error && <InlineAlert>{error}</InlineAlert>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving || uploading}><X /> Hủy</Button>
          <Button onClick={submit} disabled={saving || uploading}><Save aria-hidden /> {saving ? "Đang lưu…" : editing ? "Lưu thay đổi" : "Gửi đề nghị"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmDialog({ row, onClose, onSaved }: { row: ReceiptRequestRecord; onClose: () => void; onSaved: () => void }) {
  const bill = useBillImages();
  const { images: billImages, uploading } = bill;
  const [receivedAmount, setReceivedAmount] = useState<number | null>(row.amount);
  const [transferFee, setTransferFee] = useState<number | null>(0);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    const parsed = confirmReceiptSchema.safeParse({ billImages, receivedAmount: receivedAmount ?? 0, transferFee: transferFee ?? 0, feedback });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ"); return; }
    setSaving(true); setError(undefined);
    try { await api(`/api/ke-toan/receipts/${row.id}/confirm`, { method: "POST", body: JSON.stringify(parsed.data) }); onSaved(); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Không xác nhận được"); setSaving(false); }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !saving && !uploading && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg" onPaste={saving ? undefined : bill.paste}>
        <DialogHeader>
          <DialogTitle>Xác nhận tiền về {row.code}</DialogTitle>
          <DialogDescription>{row.customerName} · {row.product} · khách báo {formatMoney(row.amount, row.currency)}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <BillPicker label="Chụp bill xác nhận" bill={bill} pasteEnabled disabled={saving} />
          <Field label={`Số tiền thực nhận (${row.currency})`} htmlFor="rc-received" required><MoneyInput id="rc-received" value={receivedAmount} onValueChange={setReceivedAmount} fractionDigits={2} /></Field>
          <Field label={`Tiền phí chuyển tiền (${row.currency}, nếu có)`} htmlFor="rc-fee"><MoneyInput id="rc-fee" value={transferFee} onValueChange={setTransferFee} fractionDigits={2} /></Field>
          <Field label="Các phản hồi khác" htmlFor="rc-feedback" className="sm:col-span-2"><Textarea id="rc-feedback" rows={3} maxLength={1000} value={feedback} onChange={(event) => setFeedback(event.target.value)} /></Field>
        </div>
        {error && <InlineAlert>{error}</InlineAlert>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving || uploading}><X /> Hủy</Button>
          <Button onClick={submit} disabled={saving || uploading}><Save aria-hidden /> {saving ? "Đang lưu…" : "Xác nhận đã nhận"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Đề nghị xác nhận tiền về: Kế toán VN gửi, Kế toán US xác nhận. */
export function ReceiptConfirmations() {
  const user = useSession();
  const canWrite = canPerform(user.role, "pay.create");
  const { rows, loading, error, reload } = useListData<ReceiptRequestRecord>("/api/ke-toan/receipts", "receipts", {}, "Không tải được đề nghị xác nhận tiền về", false);
  const [creating, setCreating] = useState(false);
  const [confirming, setConfirming] = useState<ReceiptRequestRecord | null>(null);
  const [editing, setEditing] = useState<ReceiptRequestRecord | null>(null);
  const [deleting, setDeleting] = useState<ReceiptRequestRecord | null>(null);
  const [actionError, setActionError] = useState<string>();
  return (
    <SectionCard title="Đề nghị xác nhận tiền về" bodyClassName="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Đầu VN gửi bill, tên khách, hàng hóa, số tiền. Đầu US xác nhận bill, số tiền thực nhận, phí chuyển tiền.</p>
        {canWrite && <Button onClick={() => setCreating(true)}><Plus aria-hidden /> Gửi đề nghị</Button>}
      </div>
      {error && <InlineAlert>{error}</InlineAlert>}
      {actionError && <InlineAlert>{actionError}</InlineAlert>}
      <TableHScroll>
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b bg-muted/50 text-muted-foreground"><tr>
            {["Mã", "Khách hàng", "Hàng hóa", "Số tiền", "Bill khách", "Trạng thái xác nhận", "Xác nhận từ US", "Thao tác"].map((label) => <th key={label} scope="col" className="px-3 py-2">{label}</th>)}
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-muted-foreground">{loading ? "Đang tải…" : "Chưa có đề nghị xác nhận tiền về."}</td></tr>}
            {rows.map((row) => <tr key={row.id} className="border-b align-top last:border-0">
              <td className="px-3 py-3 font-mono text-xs">{row.code}<br /><span className="text-muted-foreground">{day(row.sentAt)}</span></td>
              <td className="px-3 py-3">{row.customerName}</td>
              <td className="px-3 py-3">{row.product}</td>
              <td className="whitespace-nowrap px-3 py-3">{formatMoney(row.amount, row.currency)}</td>
              <td className="px-3 py-3"><BillThumbnails images={row.billImages} /></td>
              <td className="px-3 py-3"><StatusBadge tone={row.status === "DA_XAC_NHAN" ? "success" : "warning"}>{row.status === "DA_XAC_NHAN" ? "Đã xác nhận" : "Chờ xác nhận"}</StatusBadge></td>
              <td className="px-3 py-3 text-xs">{row.status === "DA_XAC_NHAN" ? <>
                Thực nhận: <strong>{formatMoney(row.receivedAmount ?? 0, row.currency)}</strong>
                {row.transferFee > 0 && <><br />Phí: {formatMoney(row.transferFee, row.currency)}</>}
                {row.feedback && <><br />{row.feedback}</>}
                <BillThumbnails images={row.confirmBillImages} />
                <span className="text-muted-foreground">{row.confirmedBy} · {day(row.confirmedAt)}</span>
              </> : "—"}</td>
              <td className="px-3 py-3"><div className="flex flex-wrap gap-2">
                {canWrite && row.status === "CHO_XAC_NHAN" && <Button size="sm" variant="outline" onClick={() => setConfirming(row)}>Xác nhận</Button>}
                {canWrite && <Button size="sm" variant="outline" onClick={() => { setActionError(undefined); setEditing(row); }}>Sửa</Button>}
                {canWrite && <Button size="sm" variant="destructive" onClick={() => setDeleting(row)}>Xóa</Button>}
              </div></td>
            </tr>)}
          </tbody>
        </table>
      </TableHScroll>
      {creating && <RequestDialog onClose={() => setCreating(false)} onSaved={() => { setCreating(false); reload(); }} />}
      {editing && <RequestDialog editing={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      <ConfirmDeleteDialog open={Boolean(deleting)} onOpenChange={(open) => { if (!open) setDeleting(null); }} destructive title={`Xóa đề nghị ${deleting?.code ?? ""}?`}
        description="Đề nghị xác nhận tiền về sẽ bị xóa vĩnh viễn, kể cả bill và thông tin Kế toán US đã xác nhận. Không thể hoàn tác." confirmLabel="Xóa đề nghị"
        onConfirm={() => { if (!deleting) return; const row = deleting; setDeleting(null); setActionError(undefined); void api(`/api/ke-toan/receipts/${row.id}`, { method: "DELETE" }).then(reload).catch((cause) => setActionError(cause instanceof ApiError ? cause.message : "Không xóa được đề nghị.")); }} />
      {confirming && <ConfirmDialog row={confirming} onClose={() => setConfirming(null)} onSaved={() => { setConfirming(null); reload(); }} />}
    </SectionCard>
  );
}
