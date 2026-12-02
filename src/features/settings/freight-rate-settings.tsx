"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { freightRateSettingsSchema, freightRouteIsEffective, type FreightRateRoute, type FreightRateSettings, type FreightRateSettingsRecord } from "@speego/shared";
import { Field, InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

const today = () => new Date().toISOString().slice(0, 10);
const routeName = (route: FreightRateRoute) => `${route.origin === "cn" ? "Trung Quốc" : "Việt Nam"} → ${route.destination === "us" ? "Mỹ" : "Úc"} · ${route.mode === "sea" ? "Đường biển" : "Hàng không"}`;
const errorText = (error: unknown) => error instanceof Error ? error.message : "Không tải được bảng giá";
const blankRoute = (origin: "cn" | "vn", destination: "us" | "au", mode: "sea" | "air"): FreightRateRoute => ({
  id: crypto.randomUUID(), origin, destination, mode, currency: origin === "cn" ? "USD" : "VND", enabled: false,
  effectiveFrom: today(), effectiveTo: null, volumetricDivisor: 6000, salesFromWeightKg: null,
  tiers: [], zones: [],
});

export function FreightRateSettingsView() {
  const [record, setRecord] = useState<FreightRateSettingsRecord | null>(null);
  const [routes, setRoutes] = useState<FreightRateRoute[]>([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [routeChoice, setRouteChoice] = useState("cn-us-sea");

  async function load() {
    setLoading(true); setError(""); setNotice("");
    try {
      const data = await api<FreightRateSettingsRecord>("/api/pricing/settings");
      setRecord(data); setRoutes(data.routes); setSelected(current => data.routes.some(route => route.id === current) ? current : data.routes[0]?.id ?? "");
    } catch (err) { setError(errorText(err)); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    let cancelled = false;
    api<FreightRateSettingsRecord>("/api/pricing/settings")
      .then(data => {
        if (cancelled) return;
        setRecord(data); setRoutes(data.routes); setSelected(data.routes[0]?.id ?? "");
      })
      .catch((err: unknown) => { if (!cancelled) setError(errorText(err)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const active = routes.find(route => route.id === selected) ?? null;
  const choices = useMemo(() => ["cn-us-sea", "cn-us-air", "cn-au-sea", "cn-au-air", "vn-us-sea", "vn-us-air", "vn-au-sea", "vn-au-air"].filter(key => !routes.some(route => `${route.origin}-${route.destination}-${route.mode}` === key)), [routes]);
  function changeRoute(id: string, patch: Partial<FreightRateRoute>) {
    setRoutes(rows => rows.map(route => route.id === id ? { ...route, ...patch } : route)); setNotice("");
  }
  function addRoute() {
    const [origin, destination, mode] = routeChoice.split("-") as ["cn" | "vn", "us" | "au", "sea" | "air"];
    const route = blankRoute(origin, destination, mode);
    setRoutes(rows => [...rows, route]); setSelected(route.id); setNotice("");
  }
  function addTier() {
    if (!active) return;
    const next = (active.tiers.at(-1)?.fromKg ?? 0) + 1;
    changeRoute(active.id, { tiers: [...active.tiers, { fromKg: next }], zones: active.zones.map(zone => ({ ...zone, rates: [...zone.rates, null] })) });
  }
  function removeTier(index: number) {
    if (!active || active.tiers.length <= 1) return;
    changeRoute(active.id, {
      tiers: active.tiers.filter((_tier, i) => i !== index),
      zones: active.zones.map(zone => ({ ...zone, rates: zone.rates.filter((_rate, i) => i !== index) })),
    });
  }
  function addZone() {
    if (!active) return;
    changeRoute(active.id, { zones: [...active.zones, { id: crypto.randomUUID(), name: "", postalRules: [], rates: active.tiers.map(() => null) }] });
  }
  async function save() {
    if (!record || saving) return;
    const payload: FreightRateSettings = { version: record.version, routes };
    const parsed = freightRateSettingsSchema.safeParse(payload);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Kiểm tra lại dữ liệu bảng giá"); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      const result = await api<FreightRateSettingsRecord>("/api/pricing/settings", { method: "PUT", body: JSON.stringify(parsed.data) });
      setRecord(result); setRoutes(result.routes); setNotice("Đã lưu bảng giá. WP sẽ nhận các tuyến đang áp dụng và còn hiệu lực.");
    } catch (err) { setError(errorText(err)); }
    finally { setSaving(false); }
  }

  return <SectionCard className="mt-6" title="Bảng giá vận chuyển" description="Cập nhật bảng giá theo tuyến và thời hạn áp dụng. Chỉ tuyến đã bật, đủ dữ liệu và còn hiệu lực mới được chia sẻ qua API cho Speegowp."
    action={<Button variant="outline" disabled={loading || saving} onClick={() => void load()}><RefreshCw /> Tải lại</Button>}>
    {error && <InlineAlert className="mb-4">{error}</InlineAlert>}
    {notice && <InlineAlert tone="success" className="mb-4">{notice}</InlineAlert>}
    {loading ? <p role="status" className="text-sm text-muted-foreground">Đang tải bảng giá…</p> : record && <>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Field label="Tuyến đang sửa" htmlFor="freight-route" className="min-w-64 flex-1">
          <NativeSelect id="freight-route" value={selected} onChange={event => setSelected(event.target.value)}>
            {routes.length === 0 && <option value="">Chưa có tuyến</option>}
            {routes.map(route => <option key={route.id} value={route.id}>{routeName(route)}</option>)}
          </NativeSelect>
        </Field>
        <Field label="Thêm tuyến" htmlFor="freight-new-route" className="min-w-64 flex-1">
          <NativeSelect id="freight-new-route" value={routeChoice} onChange={event => setRouteChoice(event.target.value)}>
            {choices.map(key => { const [origin, destination, mode] = key.split("-") as ["cn" | "vn", "us" | "au", "sea" | "air"]; return <option key={key} value={key}>{routeName({ ...blankRoute(origin, destination, mode), id: key })}</option>; })}
            {!choices.length && <option value="">Đã cấu hình đủ tuyến</option>}
          </NativeSelect>
        </Field>
        <Button variant="outline" disabled={!choices.length} onClick={addRoute}><Plus /> Tạo tuyến</Button>
      </div>
      {active ? <>
        <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Field label="Đơn vị tiền" htmlFor="freight-currency"><NativeSelect id="freight-currency" value={active.currency} onChange={event => changeRoute(active.id, { currency: event.target.value as "USD" | "VND" })}><option value="USD">USD</option><option value="VND">VND</option></NativeSelect></Field>
          <Field label="Bắt đầu áp dụng" htmlFor="freight-from"><Input id="freight-from" type="date" value={active.effectiveFrom ?? ""} onChange={event => changeRoute(active.id, { effectiveFrom: event.target.value || null })} /></Field>
          <Field label="Hết hiệu lực" htmlFor="freight-to" hint="Để trống nếu chưa xác định ngày hết hạn."><Input id="freight-to" type="date" value={active.effectiveTo ?? ""} onChange={event => changeRoute(active.id, { effectiveTo: event.target.value || null })} /></Field>
          <Field label="Chia cân thể tích (cm³/kg)" htmlFor="freight-divisor"><Input id="freight-divisor" type="number" min="1" value={active.volumetricDivisor} onChange={event => changeRoute(active.id, { volumetricDivisor: Number(event.target.value) })} /></Field>
          <Field label="Ngưỡng chuyển Sale (kg)" htmlFor="freight-sales" hint="Để trống nếu không có giới hạn Sale."><Input id="freight-sales" type="number" min="0.01" step="0.01" value={active.salesFromWeightKg ?? ""} onChange={event => changeRoute(active.id, { salesFromWeightKg: event.target.value ? Number(event.target.value) : null })} /></Field>
          <label className="flex items-center gap-2 self-end rounded-lg border px-3 py-2.5 text-sm"><input type="checkbox" checked={active.enabled} onChange={event => changeRoute(active.id, { enabled: event.target.checked })} /> Đang áp dụng</label>
          <div className="flex items-end text-xs text-muted-foreground sm:col-span-2">{freightRouteIsEffective(active, today()) ? "Tuyến đang được chia sẻ cho WP." : active.enabled ? "Tuyến chưa được chia sẻ: chưa tới ngày bắt đầu hoặc đã hết hiệu lực." : "Tuyến đang tắt; WP không nhận giá tuyến này."}</div>
        </div>
        <div className="mb-6 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={addTier}><Plus /> Thêm bậc cân</Button>
          <Button variant="outline" size="sm" onClick={addZone}><Plus /> Thêm vùng ZIP</Button>
        </div>
        <div className="mb-6 overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[760px] text-sm">
            <caption className="sr-only">Bảng giá theo vùng ZIP và cân nặng, đơn giá trên mỗi kg</caption>
            <thead><tr className="border-b bg-muted/40 text-left"><th className="px-3 py-3 font-medium">Vùng / ZIP</th>{active.tiers.map((tier, index) => <th key={index} className="min-w-28 px-3 py-2 font-medium"><label className="text-xs text-muted-foreground" htmlFor={`freight-tier-${active.id}-${index}`}>Từ kg {active.tiers.length > 1 && <button type="button" className="ml-2 text-danger underline" aria-label={`Xóa bậc ${tier.fromKg} kg`} onClick={() => removeTier(index)}>Xóa</button>}</label><Input id={`freight-tier-${active.id}-${index}`} type="number" min="0.01" step="0.01" value={tier.fromKg} onChange={event => changeRoute(active.id, { tiers: active.tiers.map((item, i) => i === index ? { fromKg: Number(event.target.value) } : item) })} className="mt-1 h-8" /></th>)}</tr></thead>
            <tbody>{active.zones.map((zone, zoneIndex) => <tr key={zone.id} className="border-b last:border-0">
              <th scope="row" className="min-w-64 px-3 py-3 text-left align-top font-normal"><div className="flex gap-2"><Input aria-label={`Tên vùng ${zoneIndex + 1}`} placeholder="Tên vùng ZIP" value={zone.name} onChange={event => changeRoute(active.id, { zones: active.zones.map((item, i) => i === zoneIndex ? { ...item, name: event.target.value } : item) })} /><Button type="button" size="icon" variant="ghost" aria-label={`Xóa vùng ${zone.name || zoneIndex + 1}`} onClick={() => changeRoute(active.id, { zones: active.zones.filter((_item, i) => i !== zoneIndex) })}><Trash2 /></Button></div><Input aria-label={`Quy tắc ZIP vùng ${zoneIndex + 1}`} placeholder="ZIP đầu, phân cách dấu phẩy (vd: 84-96)" value={zone.postalRules.join(", ")} onChange={event => changeRoute(active.id, { zones: active.zones.map((item, i) => i === zoneIndex ? { ...item, postalRules: event.target.value.split(",").map(rule => rule.trim()).filter(Boolean) } : item) })} className="mt-2" /></th>
              {active.tiers.map((_tier, tierIndex) => <td key={tierIndex} className="px-3 py-3 align-top"><Input aria-label={`Đơn giá ${zone.name || `vùng ${zoneIndex + 1}`}, bậc ${tierIndex + 1}`} type="number" min="0.01" step={active.currency === "USD" ? "0.01" : "1"} placeholder={`${active.currency}/kg`} value={zone.rates[tierIndex] ?? ""} onChange={event => changeRoute(active.id, { zones: active.zones.map((item, i) => i === zoneIndex ? { ...item, rates: item.rates.map((rate, j) => j === tierIndex ? (event.target.value ? Number(event.target.value) : null) : rate) } : item) })} /></td>)}
            </tr>)}</tbody>
          </table>
        </div>
        {!active.tiers.length && <InlineAlert tone="info" className="mb-4">Thêm bậc cân và vùng ZIP, sau đó nhập đơn giá/kg. Tuyến mới mặc định tắt để tránh công khai bảng giá chưa được duyệt.</InlineAlert>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <p className="text-xs text-muted-foreground">{record.updatedAt ? `Cập nhật lần cuối: ${new Date(record.updatedAt).toLocaleString("vi-VN")}${record.updatedByName ? ` · ${record.updatedByName}` : ""}` : "Chưa có lịch sử cập nhật"}</p>
          <div className="flex gap-2"><Button variant="outline" disabled={saving} onClick={() => setRoutes(record.routes)}><RefreshCw /> Hoàn tác</Button><Button disabled={saving} onClick={() => void save()}><Save /> {saving ? "Đang lưu…" : "Lưu bảng giá"}</Button></div>
        </div>
      </> : <p className="text-sm text-muted-foreground">Chọn hoặc tạo tuyến để cấu hình bảng giá.</p>}
    </>}
  </SectionCard>;
}
