"use client";
import { useCallback,useEffect,useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

type SyncState={status:string;phone:string|null;wpUserId:string|null;created:boolean;attempts:number;error:string|null;configured:boolean};
const labels:Record<string,string>={not_requested:"Chưa yêu cầu",pending:"Chờ đồng bộ",queued:"Cần thử lại đồng bộ",processing:"Đang gọi WP",synced:"Đã có tài khoản WP",error:"Đồng bộ lỗi",conflict:"Cần kiểm tra số điện thoại"};
export function WpAccountPanel({contractId,canManage}:{contractId:string;canManage:boolean}){
  const [data,setData]=useState<SyncState>();const [error,setError]=useState("");const [busy,setBusy]=useState(false);
  const load=useCallback(async()=>{try{setData(await api<SyncState>(`/api/wp-accounts/${contractId}`));setError("");}catch{setError("Chưa tải được trạng thái tài khoản WP. Kiểm tra cấu hình và migration đồng bộ.");}},[contractId]);
  useEffect(()=>{void load();const timer=setInterval(()=>void load(),15000);return()=>clearInterval(timer);},[load]);
  const sync=async()=>{setBusy(true);setError("");try{setData(await api<SyncState>(`/api/wp-accounts/${contractId}/retry`,{method:"POST",body:"{}"}));}catch(e){setError(e instanceof Error?e.message:"Không đồng bộ được tài khoản");}finally{setBusy(false);}};
  return <section className="space-y-3 rounded-xl border p-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Tài khoản theo dõi trên WP</h3><p className="text-sm text-muted-foreground">{data?labels[data.status]??data.status:"Đang tải…"}{data?.phone?` · ${data.phone}`:""}</p></div><Button variant="outline" disabled={busy} onClick={()=>void load()}>Làm mới</Button></div>
    {data&&!data.configured&&<p className="text-sm text-muted-foreground">Chưa cấu hình kết nối cấp tài khoản WP.</p>}
    {data?.status==="synced"&&<p className="text-sm">{data.created?"Đã tạo tài khoản WP mới. Mật khẩu ban đầu là số điện thoại; khách cần đổi ở lần đăng nhập đầu tiên.":"Sử dụng tài khoản WP đã có, không thay đổi mật khẩu."}</p>}
    {(error||data?.error)&&<p role="alert" className="text-sm text-destructive">{error||data?.error}</p>}
    {canManage&&data?.configured&&!['synced','processing'].includes(data.status)&&<Button disabled={busy} onClick={()=>void sync()}>{busy?"Đang gọi WP…":data.status==="error"||data.status==="conflict"||data.status==="queued"?"Gọi WP thử lại":"Kiểm tra / tạo tài khoản WP"}</Button>}
  </section>;
}
