"use client";

import { useId, useState } from "react";
import { quoteCurrencies } from "@speego/shared";
import { NativeSelect } from "@/components/shared/form-fields";
import { formatMoney } from "@/lib/format";

const foreignCurrencies = quoteCurrencies.filter((code) => code !== "VND");

export function ForeignCurrencyTotal({ label, amounts }: { label: string; amounts: unknown }) {
  const id = useId();
  const [currency, setCurrency] = useState("USD");
  const amount = (amounts as Record<string, number> | undefined)?.[currency] ?? 0;

  return <div className="rounded-lg border p-4">
    <label htmlFor={id} className="block text-sm text-muted-foreground">{label}</label>
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <p className="text-xl font-semibold" aria-live="polite">{formatMoney(amount, currency)}</p>
      <NativeSelect id={id} className="h-7 w-20 px-2" value={currency} onChange={(event) => setCurrency(event.target.value)}>
        {foreignCurrencies.map((code) => <option key={code} value={code}>{code}</option>)}
      </NativeSelect>
    </div>
  </div>;
}
