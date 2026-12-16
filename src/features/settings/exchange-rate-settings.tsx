"use client";

import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { InlineAlert } from "@/components/shared/form-fields";
import { MoneyInput } from "@/components/shared/money-input";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { ApiError, api } from "@/lib/api";

type Rate = { currency: string; rate: number | null; updatedAt: string | null; updatedBy: string };

/** Admin cấu hình tỷ giá chung (số VND cho 1 ngoại tệ). Nhân viên chỉ chọn loại tiền, hệ thống tự điền tỷ giá này. */
export function ExchangeRateSettings() {
  const [rates, setRates] = useState<Rate[]>([]);
  const [draft, setDraft] = useState<Record<string, number | null>>({});
  const [saving, setSaving] = useState<string>();
  const [message, setMessage] = useState<{ tone: "success" | "danger"; text: string }>();

  const load = () => api<{ rates: Rate[] }>("/api/exchange-rates")
    .then((body) => { setRates(body.rates); setDraft(Object.fromEntries(body.rates.map((row) => [row.currency, row.rate]))); })
    .catch((cause) => setMessage({ tone: "danger", text: cause instanceof ApiError ? cause.message : "Không tải được tỷ giá" }));
  useEffect(() => { void load(); }, []);

  async function save(row: Rate) {
    const rate = draft[row.currency];
    if (!rate || rate <= 0) { setMessage({ tone: "danger", text: `Nhập tỷ giá ${row.currency} lớn hơn 0` }); return; }
    setSaving(row.currency);
    setMessage(undefined);
    try {
      await api(`/api/exchange-rates/${row.currency}`, { method: "PUT", body: JSON.stringify({ rate }) });
      setMessage({ tone: "success", text: `Đã cập nhật tỷ giá ${row.currency}. Báo giá và hợp đồng mới dùng tỷ giá này; báo giá đã lưu giữ nguyên tỷ giá cũ.` });
      await load();
    } catch (cause) {
      setMessage({ tone: "danger", text: cause instanceof ApiError ? cause.message : "Không lưu được tỷ giá" });
    } finally {
      setSaving(undefined);
    }
  }

  return (
    <SectionCard title="Cấu hình tỷ giá" description="Admin nhập hằng ngày tỷ giá (số VND cho 1 đơn vị ngoại tệ); tỷ giá này dùng chung cho cả hệ thống đến khi Admin cập nhật lại. Loại tiền nào chưa nhập thì nhân viên được nhập tạm.">
      {message && <InlineAlert tone={message.tone} className="mb-4">{message.text}</InlineAlert>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-muted-foreground">
            <th className="py-2 pr-3 font-medium">Loại tiền</th>
            <th className="py-2 pr-3 font-medium">Tỷ giá (VND)</th>
            <th className="py-2 pr-3 font-medium">Cập nhật gần nhất</th>
            <th className="py-2 font-medium">Thao tác</th>
          </tr></thead>
          <tbody>{rates.map((row) => <tr key={row.currency} className="border-b last:border-0">
            <td className="py-2 pr-3 font-medium">1 {row.currency} =</td>
            <td className="py-2 pr-3"><MoneyInput aria-label={`Tỷ giá ${row.currency}`} className="h-9 w-40" fractionDigits={4} value={draft[row.currency] ?? null} disabled={saving !== undefined}
              onValueChange={(value) => setDraft((current) => ({ ...current, [row.currency]: value }))} /></td>
            <td className="py-2 pr-3 text-xs text-muted-foreground">{row.updatedAt ? `${new Date(row.updatedAt).toLocaleString("vi-VN")} · ${row.updatedBy}` : <span className="text-warning">Chưa cấu hình</span>}</td>
            <td className="py-2"><Button size="sm" disabled={saving !== undefined || draft[row.currency] === row.rate} onClick={() => void save(row)}><Save aria-hidden /> {saving === row.currency ? "Đang lưu…" : "Lưu"}</Button></td>
          </tr>)}</tbody>
        </table>
      </div>
    </SectionCard>
  );
}
