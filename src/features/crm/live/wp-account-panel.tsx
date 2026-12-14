"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown } from "lucide-react";
import { Field } from "@/components/shared/form-fields";
import { api } from "@/lib/api";

type SyncState = {status:string;phone:string|null;wpUserId:string|null;created:boolean;attempts:number;error:string|null;configured:boolean;linked?:boolean;potentialId?:string|null;potentialLane?:"vn"|"global"|null;matchedByPhone?:boolean};
type Potential = {id:string;lane:"vn"|"global";name:string;phone:string};
const labels:Record<string,string> = {not_requested:"Chưa có tài khoản",pending:"Chờ cấp tài khoản",queued:"Cần thử lại",processing:"Đang cấp tài khoản",synced:"Đã có tài khoản",error:"Cấp tài khoản lỗi",conflict:"Cần kiểm tra số điện thoại"};

export function WpAccountPanel({contractId,canManage}:{contractId:string;canManage:boolean}) {
  const [data,setData] = useState<SyncState>();
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [success,setSuccess] = useState("");
  const [search,setSearch] = useState("");
  const [options,setOptions] = useState<Potential[]>([]);
  const [loadingOptions,setLoadingOptions] = useState(false);
  const [optionError,setOptionError] = useState("");
  const [selected,setSelected] = useState("");
  const load = useCallback(async () => {
    try {setData(await api<SyncState>(`/api/wp-accounts/${contractId}`));setError("");}
    catch(e) {setError(e instanceof Error ? e.message : "Không tải được tài khoản Speegocorp");}
  },[contractId]);
  useEffect(() => {const timer=setTimeout(() => void load(),0);return () => clearTimeout(timer);},[load]);
  useEffect(() => {
    if (data?.status !== "processing") return;
    const timer = setInterval(() => void load(),5000);
    return () => clearInterval(timer);
  },[data?.status,load]);
  const needsAccount = !!data && data.status !== "synced" && !data.wpUserId;
  useEffect(() => {
    if (!needsAccount || !canManage) return;
    let active = true;
    const timer = setTimeout(() => {
      setLoadingOptions(true); setOptionError("");
      api<Potential[]>(`/api/wp-accounts/${contractId}/potentials?search=${encodeURIComponent(search)}`)
        .then(rows => {if(active)setOptions(rows);})
        .catch(e => {if(active){setOptions([]);setOptionError(e instanceof Error ? e.message : "Không tải được khách hàng");}})
        .finally(() => {if(active)setLoadingOptions(false);});
    },250);
    return () => {active=false;clearTimeout(timer);};
  },[needsAccount,canManage,contractId,search]);
  const save = async () => {
    const customer = options.find(row => `${row.lane}:${row.id}` === selected);
    if (!customer || busy) return;
    setBusy(true);setError("");setSuccess("");
    try {
      const result = await api<SyncState>(`/api/wp-accounts/${contractId}/create`, {method:"POST",body:JSON.stringify({potentialId:customer.id,lane:customer.lane})});
      setData(result);
      if (result.status === "synced" && result.wpUserId && result.linked) {
        setSuccess(result.created ? "Tạo tài khoản và liên kết hợp đồng thành công." : "Khách hàng đã có tài khoản Speegocorp. Đã liên kết thành công, mật khẩu không thay đổi.");
      } else if (result.status === "processing" || result.status === "pending" || result.status === "queued") {
        setError("Yêu cầu đang xử lý, chưa xác nhận tạo tài khoản thành công. Vui lòng làm mới để kiểm tra.");
      } else {
        setError(result.error || "Tạo tài khoản thất bại. Vui lòng thử lại.");
      }
    }
    catch(e){setError(e instanceof Error ? e.message : "Không tạo được tài khoản");}
    finally{setBusy(false);}
  };
  return <section className="space-y-4 rounded-xl border p-4" aria-busy={busy}>
    <div className="flex items-center justify-between gap-3">
      <div><h3 className="font-semibold">Tài khoản Speegocorp</h3><p className="text-sm text-muted-foreground">{data ? labels[data.status] ?? data.status : "Đang tải…"}</p></div>
      <Button variant="outline" disabled={busy} onClick={() => void load()}>Làm mới</Button>
    </div>
    {data?.matchedByPhone && <p role="status" className="text-sm text-muted-foreground">Khách hàng của hợp đồng đã có tài khoản trùng số điện thoại. Không cần tạo thêm tài khoản.</p>}
    {data?.linked && <p className="text-sm text-muted-foreground">Hợp đồng đã liên kết với tài khoản này để tra cứu đơn hàng.</p>}
    {data?.status === "synced" && <dl className="space-y-2 text-sm">
      <div><dt className="text-muted-foreground">Tài khoản</dt><dd className="select-all font-medium">{data.phone || "Chưa có thông tin"}</dd></div>
      <div><dt className="text-muted-foreground">Mật khẩu ban đầu</dt><dd className="select-all font-medium">{data.created ? data.phone : "Không thể đọc mật khẩu tài khoản đã có"}</dd></div>
      <p className="text-muted-foreground">Nếu khách đã đổi mật khẩu, mật khẩu ban đầu không còn dùng được. Hệ thống không đọc hoặc lưu mật khẩu hiện tại.</p>
    </dl>}
    {needsAccount && canManage && <div className="space-y-3">
      <Field label="Khách hàng tiềm năng" htmlFor={`wp-customer-${contractId}`} hint="Tìm theo tên hoặc số điện thoại, gồm cả Việt Nam và Global." required>
        <Combobox.Root items={options} filter={null}
          value={options.find(row => `${row.lane}:${row.id}` === selected) ?? null}
          onValueChange={(row: Potential | null) => {setSelected(row ? `${row.lane}:${row.id}` : "");setSuccess("");}}
          itemToStringLabel={(row: Potential) => `${row.name} · ${row.phone} · ${row.lane === "global" ? "Global" : "Việt Nam"}`}
          itemToStringValue={(row: Potential) => `${row.lane}:${row.id}`}
          isItemEqualToValue={(a: Potential,b: Potential) => a.id === b.id && a.lane === b.lane}
          disabled={busy || data.status === "processing"}>
          <Combobox.Trigger id={`wp-customer-${contractId}`} className="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg border bg-background px-3 py-2 text-left text-sm disabled:opacity-50">
            <span className="truncate">{(() => {const row=options.find(row => `${row.lane}:${row.id}` === selected);return row ? `${row.name} · ${row.phone} · ${row.lane === "global" ? "Global" : "Việt Nam"}` : "Chọn khách hàng tiềm năng…";})()}</span>
            <ChevronDown className="size-4 shrink-0" aria-hidden />
          </Combobox.Trigger>
          <Combobox.Portal>
            <Combobox.Positioner sideOffset={4} className="z-[70]">
              <Combobox.Popup className="w-[var(--anchor-width)] min-w-56 rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md">
                <Combobox.Input maxLength={100} value={search} onChange={e => {setSearch(e.target.value);setSelected("");setLoadingOptions(true);}}
                  placeholder="Tìm tên hoặc số điện thoại…" aria-label="Tìm khách hàng tiềm năng"
                  className="mb-1 h-10 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
                {loadingOptions ? <p role="status" className="px-3 py-2 text-muted-foreground">Đang tìm khách hàng…</p> : <Combobox.Empty className="px-3 py-2 text-muted-foreground">Không tìm thấy khách hàng phù hợp.</Combobox.Empty>}
                <Combobox.List className="max-h-60 overflow-y-auto overscroll-contain">
                  {(row: Potential) => <Combobox.Item key={`${row.lane}:${row.id}`} value={row} disabled={loadingOptions}
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-2 outline-none data-highlighted:bg-muted data-disabled:opacity-50">
                    <span className="w-4 shrink-0"><Combobox.ItemIndicator><Check className="size-4" aria-hidden /></Combobox.ItemIndicator></span>
                    <span className="min-w-0 break-words">{row.name} · {row.phone} · {row.lane === "global" ? "Global" : "Việt Nam"}</span>
                  </Combobox.Item>}
                </Combobox.List>
              </Combobox.Popup>
            </Combobox.Positioner>
          </Combobox.Portal>
        </Combobox.Root>
      </Field>
      <p className="text-sm text-muted-foreground">Tạo tài khoản theo số điện thoại đã chọn. Tài khoản có sẵn được giữ nguyên mật khẩu.</p>
      {!data.configured && <p className="text-sm text-muted-foreground">Chưa cấu hình kết nối cấp tài khoản Speegocorp.</p>}
      <Button disabled={busy || loadingOptions || !selected || !data.configured || data.status === "processing"} onClick={() => void save()}>{busy ? "Đang tạo tài khoản…" : "Tạo tài khoản"}</Button>
    </div>}
    {success && <p role="status" className="rounded-lg border border-green-600/30 bg-green-50 p-3 text-sm text-green-900 dark:bg-green-950 dark:text-green-100">{success}</p>}
    {(error || optionError || data?.error) && <p role="alert" className="text-sm text-destructive">{error || optionError || data?.error}</p>}
  </section>;
}
