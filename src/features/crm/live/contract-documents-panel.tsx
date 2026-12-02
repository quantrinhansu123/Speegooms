"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Eye, FileText, Image as ImageIcon, Pencil, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { InlineAlert } from "@/components/shared/form-fields";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { CrmLane } from "@speego/shared";
import { crmPath } from "./lane";

type DocumentGroup = "sale" | "ops" | "accounting";

type ContractDocument = {
  id: string; name: string; mimeType: string; size: number; url: string; publicId: string;
  resourceType: "image" | "raw"; creatorId: string | null; creatorGroup: DocumentGroup; kind?: "tai_lieu" | "ho_so"; createdAt: string;
};
type UploadedDocument = { url: string; publicId: string; size: number; mimeType: string; name: string; resourceType: "image" | "raw" };
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPTED = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp";
const GROUP_LABELS = { sale: "Sale", ops: "Vận hành", accounting: "Kế toán" };
const DOCUMENT_TITLES = { sale: "Tài liệu thanh toán", ops: "Tài liệu vận hành", accounting: "Tài liệu kế toán" };

function sizeLabel(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("vi-VN");
}

export function ContractDocumentsPanel({ contractId, lane, creatorGroup, canAdd, kind = "tai_lieu" }: {
  contractId: string; lane: CrmLane; creatorGroup: DocumentGroup; canAdd: boolean; kind?: "tai_lieu" | "ho_so";
}) {
  const [documents, setDocuments] = useState<ContractDocument[]>([]);
  const [selected, setSelected] = useState<ContractDocument | null>(null);
  const [pending, setPending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [toDelete, setToDelete] = useState<ContractDocument | null>(null);
  const busy = useRef(false);
  const dragDepth = useRef(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const basePath = crmPath(`/api/crm/contracts/${encodeURIComponent(contractId)}/documents`, lane);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await api<{ documents: ContractDocument[] }>(basePath);
      setDocuments((result.documents ?? []).filter((document) =>
        (document.kind ?? "tai_lieu") === kind &&
        (creatorGroup === "accounting"
          ? document.creatorGroup === "sale" || document.creatorGroup === "accounting"
          : document.creatorGroup !== "accounting"),
      ));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được tài liệu hợp đồng");
    } finally { setLoading(false); }
  }, [basePath, creatorGroup, kind]);

  useEffect(() => { void load(); }, [load]);

  const addFiles = async (files: File[]) => {
    if (!canAdd || busy.current || !files.length) return;
    busy.current = true;
    setError("");
    setPending(true);
    const errors: string[] = [];
    let added = false;
    try {
      for (const file of files) {
        if (!ACCEPTED.split(",").some(extension => file.name.toLowerCase().endsWith(extension))) {
          errors.push(`${file.name}: Định dạng không được hỗ trợ.`);
          continue;
        }
        if (file.size > MAX_FILE_BYTES) {
          errors.push(`${file.name}: Tài liệu tối đa 10 MB.`);
          continue;
        }
        try {
          const uploaded = await api<UploadedDocument>("/api/uploads/document", {
            method: "POST",
            headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
            body: file,
          });
          await api<{ document: ContractDocument }>(basePath, {
            method: "POST",
            body: JSON.stringify({ ...uploaded, creatorGroup, kind }),
          });
          added = true;
        } catch (cause) {
          errors.push(`${file.name}: ${cause instanceof Error ? cause.message : "Không tải được tài liệu"}`);
        }
      }
      if (added) await load();
      if (errors.length) setError(errors.join(" "));
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  const deleteDocument = async (document: ContractDocument) => {
    if (!canAdd || busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      await api<void>(crmPath(`/api/crm/contracts/${encodeURIComponent(contractId)}/documents/${encodeURIComponent(document.id)}`, lane), { method: "DELETE" });
      setDocuments(current => current.filter(item => item.id !== document.id));
      setSelected(current => current?.id === document.id ? null : current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không xóa được tài liệu");
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  const replaceDocument = async (document: ContractDocument, file: File) => {
    if (!canAdd || busy.current) return;
    if (!ACCEPTED.split(",").some(extension => file.name.toLowerCase().endsWith(extension))) {
      setError("Định dạng file không được hỗ trợ."); return;
    }
    if (file.size > MAX_FILE_BYTES) { setError("Tài liệu tối đa 10 MB."); return; }
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const uploaded = await api<UploadedDocument>("/api/uploads/document", {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) },
        body: file,
      });
      await api<{ document: ContractDocument }>(basePath, {
        method: "POST",
        body: JSON.stringify({ ...uploaded, creatorGroup, kind }),
      });
      try {
        await api<void>(crmPath(`/api/crm/contracts/${encodeURIComponent(contractId)}/documents/${encodeURIComponent(document.id)}`, lane), { method: "DELETE" });
      } catch {
        await load();
        setError("Đã tải file thay thế lên, nhưng chưa xóa được file cũ. Hãy xóa file cũ bằng nút thùng rác.");
        return;
      }
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không sửa được tài liệu");
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  return <section className="space-y-3 rounded-xl border p-4"
    onPaste={(event) => {
      if (!canAdd || !event.clipboardData.files.length) return;
      event.preventDefault();
      void addFiles(Array.from(event.clipboardData.files));
    }}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h3 className="font-medium">{kind === "ho_so" ? "Hồ sơ hợp đồng (ảnh, bản scan, CCCD)" : DOCUMENT_TITLES[creatorGroup]}</h3><p className="text-sm text-muted-foreground">Ảnh, PDF và file Office gắn với hợp đồng.</p></div>
      {canAdd && !loading && <label aria-disabled={pending} className={cn("inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-lg border border-input bg-background px-2.5 text-[0.8rem] font-medium hover:bg-muted", pending && "pointer-events-none opacity-50")}>
        <input type="file" multiple accept={ACCEPTED} className="sr-only" disabled={pending} onChange={(event) => { void addFiles(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ""; }} />
        <Upload className="mr-2 size-4" />{pending ? "Đang tải…" : "Thêm tài liệu"}
      </label>}
    </div>
    {canAdd && <div
      role="group"
      aria-label="Khu vực kéo thả hoặc dán tài liệu"
      tabIndex={0}
      className={cn("rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring", dragging && "border-primary bg-primary/5")}
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        dragDepth.current++;
        setDragging(true);
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = pending ? "none" : "copy";
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        void addFiles(Array.from(event.dataTransfer.files));
      }}
    >Kéo thả tệp vào đây hoặc chọn vùng này rồi nhấn Ctrl+V để dán.</div>}
    {error && <InlineAlert>{error}</InlineAlert>}
    {loading ? <p className="text-sm text-muted-foreground">Đang tải danh sách…</p> : documents.length === 0
      ? <p className="rounded-lg bg-muted/50 px-3 py-4 text-sm text-muted-foreground">Chưa có tài liệu cho hợp đồng này.</p>
      : <div className="grid gap-2 sm:grid-cols-2">{documents.map((document) => {
        const image = document.mimeType.startsWith("image/");
        return <article key={document.id} className="flex min-w-0 items-center gap-3 rounded-lg border p-3">
          {image ? <ImageIcon className="size-5 shrink-0 text-primary" /> : <FileText className="size-5 shrink-0 text-primary" />}
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium" title={document.name}>{document.name}</p><p className="text-xs text-muted-foreground">{sizeLabel(document.size)} · {GROUP_LABELS[document.creatorGroup]} · {dateLabel(document.createdAt)}</p></div>
          <Button type="button" size="icon" variant="ghost" aria-label={`Xem trước ${document.name}`} onClick={() => setSelected(document)}><Eye className="size-4" /></Button>
          {canAdd && <>
            <label title="Thay file tài liệu" aria-label="Thay file tài liệu" className={cn("inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground", pending && "pointer-events-none opacity-50")}>
              <input type="file" accept={ACCEPTED} disabled={pending} className="sr-only" onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void replaceDocument(document, file); event.currentTarget.value = ""; }} />
              <Pencil className="size-4" />
            </label>
            <Button type="button" size="icon" variant="ghost" disabled={pending} aria-label="Xóa tài liệu" title="Xóa tài liệu" onClick={() => setToDelete(document)}><Trash2 className="size-4" /></Button>
          </>}
          <a className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" href={document.url} target="_blank" rel="noopener noreferrer" aria-label={`Tải ${document.name}`}><Download className="size-4" /></a>
        </article>;
      })}</div>}
    <ConfirmDialog
      open={Boolean(toDelete)}
      onOpenChange={(open) => { if (!open) setToDelete(null); }}
      title="Xóa tài liệu khỏi hợp đồng?"
      description={toDelete?.name ?? ""}
      confirmLabel="Xóa tài liệu"
      destructive
      onConfirm={() => { if (toDelete) void deleteDocument(toDelete); }}
    />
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
