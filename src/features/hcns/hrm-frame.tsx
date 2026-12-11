"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

const HRM_URL = "https://hrmspeego.vercel.app";

/**
 * Hiển thị một trang HRM ngay trong OMS (không mở tab mới, không dựng lại trang HRM).
 * Đăng nhập tự động bằng vé một lần do OMS cấp; không cấp được vé thì HRM hiện màn đăng nhập.
 */
export function HrmFrame({ path, title }: { path: string; title: string }) {
  const [src, setSrc] = useState<string>();

  useEffect(() => {
    let active = true;
    setSrc(undefined);
    api<{ url: string }>("/api/auth/hrm-sso", { method: "POST" })
      .then(({ url }) => (url.includes("#token=") ? `${url}&to=${encodeURIComponent(path)}` : `${HRM_URL}${path}`))
      .catch(() => `${HRM_URL}${path}`)
      .then((next) => { if (active) setSrc(next); });
    return () => { active = false; };
  }, [path]);

  if (!src) return <p role="status" className="p-6 text-sm text-muted-foreground">Đang mở {title}…</p>;
  return (
    <iframe
      src={src}
      title={`SpeeGo HRM — ${title}`}
      allow="geolocation; camera"
      className="h-[calc(100vh-9rem)] min-h-[32rem] w-full rounded-lg border bg-white"
    />
  );
}
