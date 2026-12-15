import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

let sharedRates: Record<string, number> | undefined;
let sharedRatesAt = 0;
let sharedRatesLoading: Promise<void> | undefined;

/** Tỷ giá chung Admin cấu hình (số VND cho 1 ngoại tệ). Rỗng khi chưa tải được hoặc chưa cấu hình. */
export function useGlobalRates(): Record<string, number> {
  const [rates, setRates] = useState<Record<string, number>>(sharedRates ?? {});
  useEffect(() => {
    let active = true;
    // Làm mới sau 1 phút để Admin vừa đổi tỷ giá thì hộp báo giá mở sau đó dùng tỷ giá mới.
    if (!sharedRates || Date.now() - sharedRatesAt > 60_000) sharedRatesLoading ??= api<{ rates: { currency: string; rate: number | null }[] }>("/api/exchange-rates")
      .then((body) => { sharedRates = Object.fromEntries(body.rates.filter((row) => row.rate).map((row) => [row.currency, row.rate as number])); sharedRatesAt = Date.now(); })
      .catch(() => undefined)
      .finally(() => { sharedRatesLoading = undefined; });
    void (sharedRatesLoading ?? Promise.resolve()).then(() => { if (active && sharedRates) setRates(sharedRates); });
    return () => { active = false; };
  }, []);
  return rates;
}

/** Số VND cho 1 đơn vị loại tiền theo tỷ giá tham khảo hôm nay (VND = 1). Null khi không lấy được: người dùng tự nhập. */
export async function fetchVndPerUnit(code: string): Promise<number | null> {
  if (code === "VND") return 1;
  try {
    const body = await api<{ rate: number }>(`/api/crm/exchange-rate?currency=${encodeURIComponent(code)}`);
    return Number.isFinite(body.rate) && body.rate > 0 ? body.rate : null;
  } catch {
    return null;
  }
}

/**
 * Điền sẵn tỷ giá VND tham khảo khi đã chọn ngoại tệ mà ô còn trống (chạy khi đổi loại tiền hoặc mở form sửa được).
 * Chỉ điền một lần cho mỗi loại tiền, không ghi đè khi người dùng xóa ô.
 */
export function useAutofillRate(code: string, rate: number | null | undefined, enabled: boolean, onRate: (rate: number) => void) {
  const latest = useRef(onRate);
  latest.current = onRate;
  const rateRef = useRef(rate);
  rateRef.current = rate;
  useEffect(() => {
    if (!enabled || code === "VND" || rateRef.current != null) return;
    let cancelled = false;
    void fetchVndPerUnit(code).then((value) => {
      if (!cancelled && value != null && rateRef.current == null) latest.current(value);
    });
    return () => { cancelled = true; };
  }, [code, enabled]);
}

/**
 * Tỷ giá của một lần thanh toán theo tiền hợp đồng `main` và loại tiền nhận `currency`:
 * "1 main = ? currency" (hợp đồng VND thì "1 currency = ? VND").
 */
export async function fetchPaymentRate(main: string, currency: string): Promise<number | null> {
  if (currency === main) return null;
  const [mainVnd, otherVnd] = await Promise.all([fetchVndPerUnit(main), fetchVndPerUnit(currency)]);
  if (mainVnd == null || otherVnd == null) return null;
  const rate = main === "VND" ? otherVnd : mainVnd / otherVnd;
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}
