"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useSession } from "@/features/auth/session-provider";
import type { Role } from "@/types/role";
import { fetchNotifications, fetchUnreadCount, markAllNotificationsRead, markNotificationRead } from "./api";
import { dispatchNotificationRead, dispatchNotificationsChanged, useNotificationRead } from "./notifications-changed";
import { OPEN_CONTRACT_EVENT, type OpenContractDetail } from "./open-contract";
import type { AppNotification } from "./types";

const POLL_MS = 30_000;

function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
}

/** Gắn `id` / `lane` vào href để mở đúng hợp đồng (kể cả thông báo cũ chỉ lưu list path). */
export function resolveHref(item: AppNotification, role: Role): string {
  if (!item.href) return item.href;
  if (item.refType === "wp-account") return item.href;
  if (!item.refId) return item.href;
  try {
    const url = new URL(item.href, "http://local");
    if (item.refType === "data-lanh" && (role === "sale-global" || role === "sale-global-lead")) url.pathname = "/sale-global/data-lanh";
    url.searchParams.set("id", item.refId);
    if (item.lane) url.searchParams.set("lane", item.lane);
    return `${url.pathname}${url.search}`;
  } catch {
    return item.href;
  }
}

/** Mở thông báo: đánh dấu đã đọc rồi chuyển tới nơi cần xử lý. Dùng chung cho chuông và hộp "Việc cần làm". */
export async function openNotification(item: AppNotification, role: Role, push: (href: string) => void): Promise<void> {
  if (!item.read) {
    try {
      await markNotificationRead(item.id);
      dispatchNotificationRead(item.id);
    } catch {
      /* vẫn điều hướng */
    }
  }
  const href = resolveHref(item, role);
  if (href) push(href);
  if ((item.refType === "contract" || item.refType === "quote" || item.refType === "data-lanh" || item.refType === "potential") && item.refId) {
    window.dispatchEvent(
      new CustomEvent<OpenContractDetail>(OPEN_CONTRACT_EVENT, {
        detail: { id: item.refId, lane: item.lane, refType: item.refType },
      }),
    );
  }
}

function badgeLabel(count: number): string {
  if (count <= 0) return "";
  return count > 9 ? "9+" : String(count);
}

export function NotificationMenu() {
  const router = useRouter();
  const user = useSession();
  const [open, setOpen] = useState(false);
  const [count, setCountState] = useState(0);
  /** `null` cho tới lần poll đầu: lần đầu chỉ ghi nhận, không phát sự kiện. */
  const knownCount = useRef<number | null>(null);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);

  const setCount = useCallback((next: number) => {
    knownCount.current = next;
    setCountState(next);
  }, []);

  const refreshCount = useCallback(async () => {
    try {
      const body = await fetchUnreadCount();
      const previous = knownCount.current;
      setCount(body.count);
      if (previous !== null && body.count > previous) dispatchNotificationsChanged();
    } catch {
      /* giữ count cũ nếu poll lỗi */
    }
  }, [setCount]);

  const refreshList = useCallback(async () => {
    setLoading(true);
    try {
      const body = await fetchNotifications();
      setItems(body.notifications);
      setCount(body.notifications.filter((item) => !item.read).length);
    } catch {
      /* giữ list cũ */
    } finally {
      setLoading(false);
    }
  }, [setCount]);

  useEffect(() => {
    void refreshCount();
    const timer = window.setInterval(() => {
      void refreshCount();
    }, POLL_MS);
    const onFocus = () => {
      void refreshCount();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [refreshCount]);

  useEffect(() => {
    if (open) void refreshList();
  }, [open, refreshList]);

  const onOpenItem = async (item: AppNotification) => {
    setOpen(false);
    await openNotification(item, user.role, router.push);
  };

  // Thông báo đọc từ nơi khác (hộp Việc cần làm): đồng bộ danh sách và số trên chuông.
  useNotificationRead((id) => {
    setItems((current) => current.map((row) => (row.id === id ? { ...row, read: true } : row)));
    void refreshCount();
  });

  const onMarkAll = async () => {
    try {
      await markAllNotificationsRead();
      setItems((current) => current.map((row) => ({ ...row, read: true })));
      setCount(0);
    } catch {
      /* bỏ qua */
    }
  };

  const label = badgeLabel(count);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        aria-label="Thông báo"
        className="relative flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Bell className="size-5" />
        {label ? (
          <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white">
            {label}
          </span>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0 sm:w-96">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <p className="text-sm font-medium">Thông báo</p>
          {count > 0 ? (
            <button type="button" className="text-xs text-primary hover:underline" onClick={() => void onMarkAll()}>
              Đánh dấu đã đọc hết
            </button>
          ) : null}
        </div>
        <DropdownMenuSeparator className="my-0" />
        <div className="max-h-80 overflow-y-auto">
          {loading && items.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">Đang tải…</p>
          ) : items.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">Chưa có thông báo.</p>
          ) : (
            items.map((item) => (
              <DropdownMenuItem
                key={item.id}
                className={cn(
                  "cursor-pointer items-start gap-2 rounded-none px-3 py-2.5",
                  !item.read && "bg-accent/60",
                )}
                onClick={() => {
                  void onOpenItem(item);
                }}
              >
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", item.read ? "bg-transparent" : "bg-red-600")} />
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm", !item.read && "font-semibold")}>{item.title}</span>
                  <span className={cn(
                    "mt-0.5 block text-xs text-muted-foreground",
                    item.type === "contract.accounting.feedback" ? "whitespace-pre-wrap wrap-anywhere" : "whitespace-normal",
                  )}>{item.body}</span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">{formatWhen(item.createdAt)}</span>
                </span>
              </DropdownMenuItem>
            ))
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
