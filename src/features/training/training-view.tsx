"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, ExternalLink, FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Field, InlineAlert } from "@/components/shared/form-fields";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { hasAnyRole } from "@/config/roles";
import { useSession } from "@/features/auth/session-provider";
import { ApiError, api } from "@/lib/api";

type Item = {
  id: string; title: string; description: string; url: string | null; fileName: string | null;
  size: number | null; mimeType: string | null; createdBy: string; createdAt: string;
};
type Uploaded = { publicId: string; resourceType: "image" | "raw"; size: number; mimeType: string; name: string };

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPTED = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.rar,.zip,.jpg,.jpeg,.png,.webp";
const copy = {
  programs: { title: "Chương trình đào tạo", description: "Các chương trình đào tạo của công ty.", empty: "Chưa có chương trình đào tạo.", add: "Thêm chương trình" },
  documents: { title: "Tài liệu đào tạo", description: "Tài liệu đào tạo (PDF, Word, Excel, PowerPoint...) của công ty.", empty: "Chưa có tài liệu đào tạo.", add: "Thêm tài liệu" },
} as const;

const sizeLabel = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** Mọi người xem; chỉ Admin thêm/sửa/xóa (kèm tải tệp). */
export function TrainingView({ kind }: { kind: "programs" | "documents" }) {
  const user = useSession();
  const isAdmin = hasAnyRole(user, ["admin"]);
  const text = copy[kind];
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const [removing, setRemoving] = useState<Item | null>(null);

  const load = useCallback(() => api<{ items: Item[] }>(`/api/training/${kind}`)
    .then((body) => setItems(body.items))
    .catch((cause) => setError(cause instanceof ApiError ? cause.message : "Không tải được dữ liệu đào tạo"))
    .finally(() => setLoading(false)), [kind]);
  useEffect(() => { void load(); }, [load]);

  const remove = async (item: Item) => {
    setRemoving(null);
    try { await api(`/api/training/${kind}/${item.id}`, { method: "DELETE" }); await load(); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Không xóa được"); }
  };

  return (
    <>
      <PageHeader title={text.title} description={text.description}
        actions={isAdmin ? <Button onClick={() => setEditing("new")}><Plus aria-hidden /> {text.add}</Button> : undefined} />
      {error && <InlineAlert tone="danger" className="mb-4">{error}</InlineAlert>}
      {loading ? <p className="text-sm text-muted-foreground">Đang tải…</p>
        : items.length === 0 ? <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">{text.empty}</p>
        : <ul className="space-y-3">{items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border bg-card p-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{item.title}</p>
              {item.description && <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{item.description}</p>}
              <p className="mt-2 text-xs text-muted-foreground">{item.createdBy} · {new Date(item.createdAt).toLocaleDateString("vi-VN")}</p>
              {item.url && <a className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline" href={item.url} target="_blank" rel="noopener noreferrer">
                <FileText className="size-4" aria-hidden /> {item.fileName ?? "Tài liệu"}{item.size ? ` · ${sizeLabel(item.size)}` : ""} <ExternalLink className="size-3.5" aria-hidden />
              </a>}
            </div>
            <div className="flex items-center gap-1">
              {item.url && <a className="inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`Tải ${item.fileName ?? item.title}`}><Download className="size-4" /></a>}
              {isAdmin && <>
                <Button variant="ghost" size="icon" aria-label={`Sửa ${item.title}`} onClick={() => setEditing(item)}><Pencil /></Button>
                <Button variant="ghost" size="icon" aria-label={`Xóa ${item.title}`} onClick={() => setRemoving(item)}><Trash2 /></Button>
              </>}
            </div>
          </li>))}</ul>}
      {editing && <TrainingForm kind={kind} item={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />}
      <ConfirmDialog open={Boolean(removing)} onOpenChange={(open) => { if (!open) setRemoving(null); }} destructive
        title="Xóa mục đào tạo?" description={`"${removing?.title ?? ""}" sẽ bị xóa và không khôi phục được.`} confirmLabel="Xóa"
        onConfirm={() => removing && void remove(removing)} />
    </>
  );
}

function TrainingForm({ kind, item, onClose, onSaved }: { kind: string; item: Item | null; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [dropFile, setDropFile] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const save = async () => {
    if (!title.trim()) { setError("Nhập tiêu đề"); return; }
    if (file && file.size > MAX_FILE_BYTES) { setError("Tệp tối đa 10 MB"); return; }
    setPending(true);
    setError(undefined);
    try {
      let attachment: { publicId: string; resourceType: "image" | "raw"; fileName: string; size: number; mimeType: string } | null | undefined;
      if (file) {
        const uploaded = await api<Uploaded>("/api/uploads/document", {
          method: "POST", headers: { "Content-Type": "application/octet-stream", "X-File-Name": encodeURIComponent(file.name) }, body: file,
        });
        attachment = { publicId: uploaded.publicId, resourceType: uploaded.resourceType, fileName: uploaded.name, size: uploaded.size, mimeType: uploaded.mimeType };
      } else if (dropFile) attachment = null;
      const body = JSON.stringify({ title, description, ...(attachment !== undefined ? { file: attachment } : {}) });
      await api(item ? `/api/training/${kind}/${item.id}` : `/api/training/${kind}`, { method: item ? "PUT" : "POST", body });
      onSaved();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : cause instanceof Error ? cause.message : "Không lưu được");
      setPending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{item ? "Sửa" : "Thêm"} {kind === "programs" ? "chương trình đào tạo" : "tài liệu đào tạo"}</DialogTitle></DialogHeader>
        {error && <InlineAlert tone="danger">{error}</InlineAlert>}
        <div className="space-y-3">
          <Field label="Tiêu đề" htmlFor="training-title" required><Input id="training-title" value={title} maxLength={200} onChange={(event) => setTitle(event.target.value)} /></Field>
          <Field label="Mô tả" htmlFor="training-desc"><Textarea id="training-desc" rows={4} value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
          <Field label="Tệp đính kèm (PDF, Word, Excel, PowerPoint, RAR, ZIP, ảnh · tối đa 10 MB)" htmlFor="training-file">
            {item?.url && !dropFile && !file && <p className="mb-2 flex items-center justify-between gap-2 text-sm">
              <span className="truncate">Hiện có: {item.fileName}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => setDropFile(true)}>Gỡ tệp</Button>
            </p>}
            {dropFile && <p className="mb-2 text-sm text-muted-foreground">Tệp hiện có sẽ bị gỡ khi lưu.</p>}
            <Input id="training-file" type="file" accept={ACCEPTED} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setDropFile(false); }} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={onClose}>Hủy</Button>
          <Button disabled={pending} onClick={() => void save()}>{pending ? "Đang lưu…" : "Lưu"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
