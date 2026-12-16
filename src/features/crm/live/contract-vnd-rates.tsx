"use client";

import { useEffect } from "react";
import { Field } from "@/components/shared/form-fields";
import { Input } from "@/components/ui/input";
import { fetchVndPerUnit, useGlobalRates } from "@/lib/exchange-rate";
import { formatMoneyGrouped, formatMoneyInput, parseMoneyInput } from "@/lib/format";

/** Tỷ giá VND đang nhập theo từng loại tiền (mã tiền → chữ trong ô). */
export type VndRateDrafts = Record<string, string>;

export function rateText(value: number | null | undefined): string {
  return value == null ? "" : String(value);
}

/** Đọc ô tỷ giá: số dương hoặc null. */
export function rateValue(value: string): number | null {
  const parsed = parseMoneyInput(value);
  return parsed != null && parsed > 0 ? parsed : null;
}

/** Các tỷ giá đã nhập hợp lệ, dạng gửi lên server. */
export function ratesFrom(drafts: VndRateDrafts): Record<string, number> {
  return Object.fromEntries(Object.entries(drafts).flatMap(([code, text]) => {
    const rate = rateValue(text);
    return rate == null ? [] : [[code, rate] as const];
  }));
}

/** Điền sẵn tỷ giá chung của Admin cho các loại tiền còn trống. */
export function useAutofillVndRates(
  codes: string[],
  values: VndRateDrafts,
  setValues: (update: (current: VndRateDrafts) => VndRateDrafts) => void,
  enabled: boolean,
) {
  const key = codes.join(",");
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    for (const code of codes) {
      if (values[code]) continue;
      void fetchVndPerUnit(code).then((rate) => {
        if (cancelled || rate == null) return;
        setValues((current) => (current[code] ? current : { ...current, [code]: formatMoneyGrouped(rate, 4) }));
      });
    }
    return () => { cancelled = true; };
    // Chỉ chạy lại khi đổi tập loại tiền; không ghi đè chữ đang gõ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
}

/** Ô nhập "1 USD = ? VND" cho từng loại tiền ngoại tệ của hợp đồng. Dùng ở tab Thanh toán, tab Kế toán và khi tạo hợp đồng. */
export function ContractVndRates({
  codes,
  values,
  onChange,
  disabled,
  hint,
}: {
  codes: string[];
  values: VndRateDrafts;
  onChange: (code: string, text: string) => void;
  disabled?: boolean;
  hint?: string;
}) {
  const globalRates = useGlobalRates();
  if (codes.length === 0) return null;
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h3 className="font-medium">Tỷ giá quy đổi VND của hợp đồng</h3>
      <p className="text-xs text-muted-foreground">
        {hint ?? "Dùng để quy tổng giá trị và số đã thu về VND. Lấy theo báo giá hoặc tỷ giá chung do Admin cấu hình, Admin chưa cấu hình loại tiền nào thì nhân viên nhập tạm."}
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {codes.map((code) => (
          <Field key={code} label={`1 ${code} = ? VND`} htmlFor={`contract-vnd-${code}`} required>
            <Input
              id={`contract-vnd-${code}`}
              inputMode="decimal"
              disabled={disabled}
              readOnly={Boolean(globalRates[code])}
              value={values[code] ?? ""}
              onChange={(event) => onChange(code, formatMoneyInput(event.target.value, 4))}
            />
          </Field>
        ))}
      </div>
    </section>
  );
}
