"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Eye, FileText, Image as ImageIcon, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InlineAlert } from "@/components/shared/form-fields";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { CrmLane } from "@speego/shared";
import { crmPath } from "./lane";

type ContractDocument = {
  id: string; name: string; mimeType: string; size: number; url: string; publicId: string;
  resourceType: "image" | "raw"; creatorId: string | null; creatorGroup: "sale" | "ops"; kind?: "tai_lieu" | "ho_so"; createdAt: string;
};
type UploadedDocument = { url: string; publicId: string; size: number; mimeType: string; name: string; resourceType: "image" | "raw" };
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPTED = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp";

function sizeLabel(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("vi-VN");
}

export function ContractDocumentsPanel({ contractId, lane, creatorGroup, canAdd, kind = "tai_lieu" }: {
  contractId: string; lane: CrmLane; creatorGroup: "sale" | "ops"; canAdd: boolean; kind?: "tai_lieu" | "ho_so";
}) {
  const [documents, setDocuments] = useState<ContractDocument[]>([]);
  const [selected, setSelected] = useState<ContractDocument | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const basePath = crmPath(`/api/crm/contracts/${encodeURIComponent(contractId)}/documents`, lane);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api<{ documents: ContractDocument[] }>(basePath);
      setDocuments((result.documents ?? []).filter((document) => (document.kind ?? "tai_lieu") === kind));
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được tài liệu hợp đồng");
    } finally { setLoading(false); }
  }, [basePath, kind]);

  useEffect(() => { void load(); }, [load]);

  const addFile = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    if (file.size > MAX_FILE_BYTES) { setError("Tài liệu tối đa 10 MB."); return; }
    setPending(true);
    try {
      const uploaded = await api<UploadedDocument>("/api/uploads/document", {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
        body: file,
      });
      await api<{ document: ContractDocument }>(basePath, {
        method: "POST",
        body: JSON.stringify({ ...uploaded, name: uploaded.name || file.name, mimeType: uploaded.mimeType || file.type, size: uploaded.size || file.size, creatorGroup, kind }),
      });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được tài liệu");
    } finally { setPending(false); }
  };

  return <section className="space-y-3 rounded-xl border p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="font-medium">{kind === "ho_so" ? "Hồ sơ hợp đồng (ảnh, bản scan, CCCD)" : creatorGroup === "sale" ? "Tài liệu thanh toán" : "Tài liệu vận hành"}</h3><p className="text-sm text-muted-foreground">Ảnh, PDF và file Office gắn với hợp đồng.</p></div>
      {canAdd && !loading && !error && <label aria-disabled={pending} className={cn("inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-lg border border-input bg-background px-2.5 text-[0.8rem] font-medium hover:bg-muted", pending && "pointer-events-none opacity-50")}>
        <input type="file" accept={ACCEPTED} className="sr-only" disabled={pending} onChange={(event) => { void addFile(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
        <Upload className="mr-2 size-4" />{pending ? "Đang tải…" : "Thêm tài liệu"}
      </label>}
    </div>
    {error && <InlineAlert>{error}</InlineAlert>}
    {loading ? <p className="text-sm text-muted-foreground">Đang tải danh sách…</p> : documents.length === 0
      ? <p className="rounded-lg bg-muted/50 px-3 py-4 text-sm text-muted-foreground">Chưa có tài liệu cho hợp đồng này.</p>
      : <div className="grid gap-2 sm:grid-cols-2">{documents.map((document) => {
        const image = document.mimeType.startsWith("image/");
        return <article key={document.id} className="flex min-w-0 items-center gap-3 rounded-lg border p-3">
          {image ? <ImageIcon className="size-5 shrink-0 text-primary" /> : <FileText className="size-5 shrink-0 text-primary" />}
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium" title={document.name}>{document.name}</p><p className="text-xs text-muted-foreground">{sizeLabel(document.size)} · {document.creatorGroup === "sale" ? "Sale" : "Vận hành"} · {dateLabel(document.createdAt)}</p></div>
          <Button type="button" size="icon" variant="ghost" aria-label={`Xem trước ${document.name}`} onClick={() => setSelected(document)}><Eye className="size-4" /></Button>
          <a className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" href={document.url} target="_blank" rel="noopener noreferrer" aria-label={`Tải ${document.name}`}><Download className="size-4" /></a>
        </article>;
      })}</div>}
    <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
      <DialogContent className="max-h-[90dvh] w-full overflow-hidden sm:max-w-4xl">
        <DialogHeader><DialogTitle className="truncate pr-8">{selected?.name}</DialogTitle></DialogHeader>
        {selected && <div className="grid min-h-0 gap-3">
          {selected.mimeType.startsWith("image/") ? <div className="grid max-h-[68vh] place-items-center overflow-auto rounded-lg bg-muted/40 p-2"><img src={selected.url} alt={selected.name} className="max-h-[65vh] max-w-full object-contain" /></div>
            : selected.mimeType === "application/pdf" ? <iframe src={selected.url} title={`Xem trước ${selected.name}`} className="h-[68vh] w-full rounded-lg border" />
              : <div className="grid min-h-44 place-items-center rounded-lg bg-muted/40 p-6 text-center"><div><FileText className="mx-auto mb-3 size-10 text-primary" /><p className="font-medium">Bản xem trước file</p><p className="mt-1 text-sm text-muted-foreground">Định dạng này cần tải xuống để xem nội dung.</p></div></div>}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setSelected(null)}><X className="mr-2 size-4" />Đóng</Button><a className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90" href={selected.url} target="_blank" rel="noopener noreferrer"><Download className="size-4" />Tải file</a></div>
        </div>}
      </DialogContent>
    </Dialog>
  </section>;
}
