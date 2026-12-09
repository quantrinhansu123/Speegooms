"use client";

import { useRef, useState, type ClipboardEvent } from "react";
import { X } from "lucide-react";
import { clipboardImageFiles } from "@/lib/clipboard-image";
import { uploadImageFiles } from "@/lib/upload-image";

const maxFiles = 10;
const imageOptions = { maxEdge: 900, quality: 0.8, maxChars: 400_000 };

export function useBillImages(initial: string[] = []) {
  const [images, setImages] = useState<string[]>(initial);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string>();
  const inFlight = useRef(false);

  async function pick(files: File[]) {
    if (!files.length || inFlight.current) return;
    const remaining = maxFiles - images.length;
    if (remaining === 0) {
      setError("Tối đa 10 ảnh bill.");
      return;
    }
    inFlight.current = true;
    setUploading(true);
    setError(undefined);
    try {
      const urls = await uploadImageFiles(files.slice(0, remaining), imageOptions);
      setImages((current) => [...new Set([...current, ...urls])]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được ảnh");
    } finally {
      inFlight.current = false;
      setUploading(false);
    }
  }

  function paste(event: ClipboardEvent) {
    const files = clipboardImageFiles(event);
    if (!files.length) return;
    event.preventDefault();
    void pick(files);
  }

  return { images, uploading, error, pick, paste, remove: (src: string) => setImages((current) => current.filter((item) => item !== src)) };
}

export function BillPicker({ bill, label, pasteEnabled = false, disabled = false }: {
  bill: ReturnType<typeof useBillImages>;
  label: string;
  pasteEnabled?: boolean;
  disabled?: boolean;
}) {
  const busy = disabled || bill.uploading;
  return (
    <div className="space-y-2 rounded-lg border border-dashed p-3 sm:col-span-2">
      <p className="text-sm font-medium">{label}</p>
      {pasteEnabled && <p className="text-xs text-muted-foreground">Dán ảnh chụp màn hình bằng Ctrl+V hoặc chọn tệp.</p>}
      {bill.images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {bill.images.map((src, index) => (
            <span key={src} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`Bill ${index + 1}`} className="size-20 rounded border object-cover" />
              <button type="button" disabled={busy} aria-label={`Xóa ảnh ${index + 1}`} className="absolute -right-1 -top-1 rounded-full bg-background p-0.5 shadow" onClick={() => bill.remove(src)}><X className="size-3" aria-hidden /></button>
            </span>
          ))}
        </div>
      )}
      <input type="file" accept="image/*" multiple disabled={busy || bill.images.length >= maxFiles} aria-label={label} onChange={(event) => {
        void bill.pick(Array.from(event.target.files ?? []));
        event.target.value = "";
      }} />
      {bill.uploading && <p role="status" className="text-sm text-muted-foreground">Đang tải ảnh…</p>}
      {bill.error && <p role="alert" className="text-sm text-danger">{bill.error}</p>}
    </div>
  );
}

export function BillThumbnails({ images }: { images: string[] }) {
  return (
    <div className="flex flex-wrap gap-1">
      {images.map((src, index) => (
        <a key={`${src}-${index}`} href={src} target="_blank" rel="noreferrer">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={`Bill ${index + 1}`} className="size-10 rounded border object-cover" />
        </a>
      ))}
    </div>
  );
}
