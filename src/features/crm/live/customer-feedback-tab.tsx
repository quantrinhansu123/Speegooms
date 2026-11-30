"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Field, NativeSelect } from "@/components/shared/form-fields";

type Feedback = { id:string; message:string; status:string; reply:string; createdAt:string; repliedAt:string|null };
const statuses = { moi:"Mới", "dang-xu-ly":"Đang xử lý", "da-xu-ly":"Đã xử lý" };
export function CustomerFeedbackTab({contractId,canReply}:{contractId:string;canReply:boolean}) {
  const [items,setItems]=useState<Feedback[]>([]);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try { const data=await api<{feedback:Feedback[]}>(`/api/customer-feedback/contracts/${contractId}/feedback`);setItems(data.feedback); }
    catch(e){setError(e instanceof Error?e.message:"Không tải được phản hồi");}
    finally{setLoading(false);}
  },[contractId]);
  useEffect(()=>{void load();},[load]);
  return <section className="space-y-4 p-1">
    <div className="flex items-center justify-between gap-3"><div><h3 className="font-semibold">Phản hồi khách hàng</h3><p className="text-sm text-muted-foreground">Phản hồi từ khách trên trang theo dõi đơn hàng. Câu trả lời sẽ hiển thị cho khách.</p></div><Button variant="outline" onClick={()=>void load()} disabled={loading}>Làm mới</Button></div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {loading?<p role="status">Đang tải phản hồi…</p>:!error&&!items.length?<p className="py-6 text-sm text-muted-foreground">Chưa có phản hồi cho hợp đồng này.</p>:null}
    {items.map(item=><FeedbackItem key={item.id} item={item} contractId={contractId} canReply={canReply} onSaved={load}/>)}
  </section>;
}
function FeedbackItem({item,contractId,canReply,onSaved}:{item:Feedback;contractId:string;canReply:boolean;onSaved:()=>Promise<void>}) {
  const [reply,setReply]=useState(item.reply);
  const [status,setStatus]=useState(item.status);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{setReply(item.reply);setStatus(item.status);},[item.reply,item.status]);
  const save=async()=>{
    setPending(true);setError("");
    try{await api(`/api/customer-feedback/contracts/${contractId}/feedback/${item.id}`,{method:"PATCH",body:JSON.stringify({reply,status})});await onSaved();}
    catch(e){setError(e instanceof Error?e.message:"Không lưu được phản hồi");}
    finally{setPending(false);}
  };
  return <article className="space-y-3 rounded-lg border p-4">
    <div className="flex flex-wrap justify-between gap-2 text-sm"><time>{new Date(item.createdAt).toLocaleString("vi-VN")}</time><span>{statuses[item.status as keyof typeof statuses]??item.status}</span></div>
    <p className="whitespace-pre-wrap break-words text-sm">{item.message}</p>
    <Field label="Trả lời khách hàng" htmlFor={`reply-${item.id}`}><Textarea id={`reply-${item.id}`} rows={3} maxLength={2000} value={reply} disabled={!canReply||pending} onChange={e=>setReply(e.target.value)}/></Field>
    <Field label="Trạng thái xử lý" htmlFor={`status-${item.id}`}><NativeSelect id={`status-${item.id}`} value={status} disabled={!canReply||pending} onChange={e=>setStatus(e.target.value)}>{Object.entries(statuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}</NativeSelect></Field>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {canReply&&<Button disabled={pending} onClick={()=>void save()}>{pending?"Đang lưu…":"Lưu phản hồi"}</Button>}
  </article>;
}
