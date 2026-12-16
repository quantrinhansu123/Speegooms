import type { Metadata } from "next";
import { ExchangeRateSettings } from "@/features/settings/exchange-rate-settings";

export const metadata: Metadata = { title: "Tỷ giá" };

export const instant = false;

export default function Page() {
  return <div className="space-y-4"><ExchangeRateSettings /></div>;
}
