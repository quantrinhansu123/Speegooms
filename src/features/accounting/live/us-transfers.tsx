"use client";

import { useState, type FormEvent } from "react";
import { Plus, UserPlus } from "lucide-react";
import { confirmUsTransferSchema, createPaymentRecipientSchema, createUsTransferSchema, quoteCurrencies, type PaymentRecipient, type UsTransferRecord } from "@speego/shared";
import { Field, InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { MoneyInput } from "@/components/shared/money-input";
import { SectionCard } from "@/components/shared/section-card";
import { ServerPagination } from "@/components/shared/server-pagination";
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

const endpoint = "/api/ke-toan/us";
const kindLabels = {
  DOI_TAC_VAN_CHUYEN: "Cho đối tác",
  NHA_CUNG_CAP: "Cho xưởng",
} satisfies Record<PaymentRecipient["kind"], string>;
const emptyBank = { name: "", accountNumber: "", bankName: "", routingNumber: "", country: "" };
const vnd = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 2 });
const transferMoney = (value: number, currency: string) => currency === "VND" ? vnd.format(value) : formatMoney(value, currency);

function TransferDialog({
  mode, editing, recipients, recipientsLoading, recipientsError, onClose, onSaved,
}: {
  mode: "transfer" | "recipient";
  editing?: UsTransferRecord;
  recipients: PaymentRecipient[];
  recipientsLoading: boolean;
  recipientsError?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const transfer = mode === "transfer";
  const [kind, setKind] = useState<PaymentRecipient["kind"]>(editing?.kind ?? "DOI_TAC_VAN_CHUYEN");
  const [recipientCode, setRecipientCode] = useState("");
  const [bank, setBank] = useState(editing ? { name: editing.name, accountNumber: editing.accountNumber, bankName: editing.bankName, routingNumber: editing.routingNumber, country: editing.country } : emptyBank);
  const [amount, setAmount] = useState<number | null>(editing?.amount ?? null);
  const [currency, setCurrency] = useState<UsTransferRecord["currency"]>(editing?.currency ?? "USD");
  const [content, setContent] = useState(editing?.content ?? "");
  const [fee, setFee] = useState<number | null>(editing?.transferFee ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const options = recipients.filter((recipient) => recipient.kind === kind);

  function updateBank(key: keyof typeof emptyBank, value: string) {
    setRecipientCode("");
    setBank((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const parsed = transfer
      ? createUsTransferSchema.safeParse({ kind, ...bank, amount: amount ?? 0, currency, content, transferFee: fee ?? 0 })
      : createPaymentRecipientSchema.safeParse({ kind, ...bank });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ");
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      await api(editing ? `${endpoint}/transfers/${editing.id}` : `${endpoint}/${transfer ? "transfers" : "recipients"}`, { method: editing ? "PATCH" : "POST", body: JSON.stringify(parsed.data) });
      onSaved();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Không lưu được. Vui lòng thử lại.");
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{editing ? `Sửa đề nghị ${editing.code}` : transfer ? "Tạo đề nghị chuyển tiền" : "Tạo người nhận"}</DialogTitle>
          <DialogDescription>{transfer ? "Ghi nhận đề nghị chuyển tiền cho đối tác hoặc xưởng." : "Lưu thông tin ngân hàng để dùng cho các đề nghị sau."}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <fieldset disabled={saving} className="grid min-w-0 gap-4 sm:grid-cols-2">
            <Field label="Đối tượng nhận" htmlFor="us-kind" required>
              <NativeSelect id="us-kind" value={kind} onChange={(event) => {
                setKind(event.target.value as PaymentRecipient["kind"]);
                setRecipientCode("");
                setBank(emptyBank);
              }}>
                {Object.entries(kindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </NativeSelect>
            </Field>
            {transfer && (
              <Field label="Người nhận đã lưu" htmlFor="us-recipient" hint={recipientsError}>
                <NativeSelect id="us-recipient" value={recipientCode} disabled={recipientsLoading || options.length === 0} onChange={(event) => {
                  const recipient = options.find((option) => option.code === event.target.value);
                  setRecipientCode(recipient?.code ?? "");
                  setBank(recipient ? { name: recipient.name, accountNumber: recipient.accountNumber, bankName: recipient.bankName, routingNumber: recipient.routingNumber, country: recipient.country } : emptyBank);
                }}>
                  <option value="">{recipientsLoading ? "Đang tải…" : options.length ? "Nhập thủ công hoặc chọn người nhận" : "Chưa có người nhận đã lưu"}</option>
                  {options.map((recipient) => <option key={recipient.code} value={recipient.code}>{recipient.name} · {recipient.bankName} · {recipient.accountNumber}</option>)}
                </NativeSelect>
              </Field>
            )}
            <Field label="Tên người nhận" htmlFor="us-name" required className="sm:col-span-2">
              <Input id="us-name" value={bank.name} maxLength={200} onChange={(event) => updateBank("name", event.target.value)} />
            </Field>
            <Field label="Số tài khoản" htmlFor="us-account" required>
              <Input id="us-account" value={bank.accountNumber} maxLength={64} onChange={(event) => updateBank("accountNumber", event.target.value)} />
            </Field>
            <Field label="Tên ngân hàng" htmlFor="us-bank" required>
              <Input id="us-bank" value={bank.bankName} maxLength={200} onChange={(event) => updateBank("bankName", event.target.value)} />
            </Field>
            <Field label="Số định tuyến" htmlFor="us-routing">
              <Input id="us-routing" value={bank.routingNumber} maxLength={64} onChange={(event) => updateBank("routingNumber", event.target.value)} />
            </Field>
            <Field label="Quốc gia" htmlFor="us-country">
              <Input id="us-country" value={bank.country} maxLength={100} onChange={(event) => updateBank("country", event.target.value)} />
            </Field>
            {transfer && (
              <>
                <Field label="Loại tiền" htmlFor="us-currency">
                  <NativeSelect id="us-currency" value={currency} onChange={(event) => setCurrency(event.target.value as UsTransferRecord["currency"])}>
                    {quoteCurrencies.map((code) => <option key={code} value={code}>{code}</option>)}
                  </NativeSelect>
                </Field>
                <Field label="Số tiền" htmlFor="us-amount" required>
                  <MoneyInput id="us-amount" value={amount} onValueChange={setAmount} fractionDigits={2} />
                </Field>
                <Field label="Phí chuyển tiền" htmlFor="us-fee">
                  <MoneyInput id="us-fee" value={fee} onValueChange={setFee} fractionDigits={2} />
                </Field>
                <Field label="Nội dung" htmlFor="us-content" required className="sm:col-span-2">
                  <Textarea id="us-content" value={content} rows={3} maxLength={500} onChange={(event) => setContent(event.target.value)} />
                </Field>
              </>
            )}
          </fieldset>
          {error && <InlineAlert>{error}</InlineAlert>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Hủy</Button>
            <Button type="submit" disabled={saving}>{saving ? "Đang lưu…" : transfer ? "Lưu đề nghị" : "Lưu người nhận"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmTransferDialog({ row, onClose, onSaved }: { row: UsTransferRecord; onClose: () => void; onSaved: () => void }) {
  const bill = useBillImages();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const busy = saving || bill.uploading;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const parsed = confirmUsTransferSchema.safeParse({ billImages: bill.images });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Dữ liệu không hợp lệ");
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      await api(`${endpoint}/transfers/${row.id}/confirm`, { method: "POST", body: JSON.stringify(parsed.data) });
      onSaved();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Không xác nhận được chuyển tiền");
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg" onPaste={saving ? undefined : bill.paste}>
        <DialogHeader>
          <DialogTitle>Xác nhận chuyển tiền</DialogTitle>
          <DialogDescription>{row.code} · {row.name} · {transferMoney(row.amount, row.currency)}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <BillPicker label="Bill chuyển tiền (nếu có)" bill={bill} pasteEnabled disabled={saving} />
          {error && <InlineAlert>{error}</InlineAlert>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Hủy</Button>
            <Button type="submit" disabled={busy}>{saving ? "Đang lưu…" : "Xác nhận đã chuyển"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function UsTransfers() {
  const { role } = useSession();
  const canWrite = canPerform(role, "pay.create");
  const [mode, setMode] = useState<"transfer" | "recipient" | null>(null);
  const [confirming, setConfirming] = useState<UsTransferRecord | null>(null);
  const [editing, setEditing] = useState<UsTransferRecord | null>(null);
  const [deleting, setDeleting] = useState<UsTransferRecord | null>(null);
  const [notice, setNotice] = useState<string>();
  const { rows, error, loading, paging, reload } = useListData<UsTransferRecord>(`${endpoint}/transfers`, "transfers", {}, "Không tải được đề nghị chuyển tiền", true);
  const recipients = useListData<PaymentRecipient>(`${endpoint}/recipients`, "recipients", {}, "Không tải được danh bạ người nhận", false, mode === "transfer");

  return (
    <SectionCard title="Đề nghị chuyển tiền" description="Ghi nhận đề nghị chuyển tiền cho đối tác hoặc xưởng." bodyClassName="min-w-0 space-y-3">
      {canWrite && (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => { setNotice(undefined); setMode("recipient"); }}><UserPlus aria-hidden /> Tạo người nhận</Button>
          <Button onClick={() => { setNotice(undefined); setMode("transfer"); }}><Plus aria-hidden /> Tạo đề nghị</Button>
        </div>
      )}
      {notice && <InlineAlert tone="success">{notice}</InlineAlert>}
      {error && <InlineAlert>{error}</InlineAlert>}
      <TableHScroll>
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead className="border-b bg-muted/50 text-muted-foreground">
            <tr>{["Đề nghị", "Đối tượng", "Người nhận", "Tài khoản ngân hàng", "Số tiền", "Phí chuyển tiền", "Nội dung", "Trạng thái xác nhận", "Thao tác"].map((label) => <th key={label} scope="col" className="px-3 py-2">{label}</th>)}</tr>
          </thead>
          <tbody>
            {!rows.length && !error && <tr><td colSpan={9} className="p-6 text-center text-muted-foreground">{loading ? "Đang tải…" : "Chưa có đề nghị chuyển tiền."}</td></tr>}
            {rows.map((row) => (
              <tr key={row.id} className="border-b align-top last:border-0">
                <td className="px-3 py-3"><span className="whitespace-nowrap font-mono text-xs">{row.code}</span><div className="text-xs text-muted-foreground">{row.createdBy} · {new Date(row.createdAt).toLocaleDateString("vi-VN")}</div></td>
                <td className="whitespace-nowrap px-3 py-3">{kindLabels[row.kind]}</td>
                <td className="max-w-44 px-3 py-3 break-words">{row.name}</td>
                <td className="max-w-44 px-3 py-3 break-words">{row.bankName}{row.country && ` · ${row.country}`}<div className="font-mono text-xs text-muted-foreground">{row.accountNumber}</div>{row.routingNumber && <div className="font-mono text-xs text-muted-foreground">Định tuyến: {row.routingNumber}</div>}</td>
                <td className="whitespace-nowrap px-3 py-3 tabular-nums">{transferMoney(row.amount, row.currency)}</td>
                <td className="whitespace-nowrap px-3 py-3 tabular-nums">{transferMoney(row.transferFee, row.currency)}</td>
                <td className="max-w-56 whitespace-pre-wrap px-3 py-3 break-words">{row.content}</td>
                <td className="space-y-1 px-3 py-3">
                  <StatusBadge tone={row.confirmedAt ? "success" : "warning"}>{row.confirmedAt ? "Đã xác nhận" : "Chờ xác nhận"}</StatusBadge>
                  {row.confirmedAt && (
                    <>
                      <div className="text-xs text-muted-foreground">{row.confirmedBy} · {new Date(row.confirmedAt).toLocaleDateString("vi-VN")}</div>
                      <BillThumbnails images={row.confirmBillImages} />
                    </>
                  )}
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-2">
                    {canWrite && !row.confirmedAt && <Button size="sm" variant="outline" onClick={() => { setNotice(undefined); setConfirming(row); }}>Xác nhận chuyển tiền</Button>}
                    {canWrite && <Button size="sm" variant="outline" onClick={() => { setNotice(undefined); setEditing(row); }}>Sửa</Button>}
                    {canWrite && <Button size="sm" variant="destructive" onClick={() => setDeleting(row)}>Xóa</Button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableHScroll>
      <ServerPagination paging={paging} loading={loading} />
      {confirming && <ConfirmTransferDialog row={confirming} onClose={() => setConfirming(null)} onSaved={() => {
        setConfirming(null);
        setNotice("Đã xác nhận chuyển tiền.");
        reload();
      }} />}
      {editing && <TransferDialog mode="transfer" editing={editing} recipients={[]} recipientsLoading={false}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setNotice("Đã cập nhật đề nghị chuyển tiền."); reload(); }} />}
      <ConfirmDialog open={Boolean(deleting)} onOpenChange={(open) => { if (!open) setDeleting(null); }} destructive title={`Xóa đề nghị ${deleting?.code ?? ""}?`}
        description="Đề nghị chuyển tiền sẽ bị xóa vĩnh viễn, kể cả bill xác nhận đã đính kèm. Không thể hoàn tác." confirmLabel="Xóa đề nghị"
        onConfirm={() => { if (!deleting) return; const row = deleting; setDeleting(null); void api(`${endpoint}/transfers/${row.id}`, { method: "DELETE" }).then(() => { setNotice(`Đã xóa đề nghị ${row.code}.`); reload(); }).catch((cause) => setNotice(cause instanceof ApiError ? cause.message : "Không xóa được đề nghị.")); }} />
      {mode && (
        <TransferDialog mode={mode} recipients={recipients.rows} recipientsLoading={recipients.loading} recipientsError={recipients.error}
          onClose={() => setMode(null)} onSaved={() => {
            if (mode === "transfer") { paging.setPage(1); reload(); }
            else recipients.reload();
            setNotice(mode === "transfer" ? "Đã lưu đề nghị chuyển tiền." : "Đã lưu người nhận.");
            setMode(null);
          }} />
      )}
    </SectionCard>
  );
}
