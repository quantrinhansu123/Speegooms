"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/features/auth/session-provider";
import { fetchNotifications } from "./api";
import { openNotification } from "./notification-menu";
import { useNotificationRead, useNotificationRefresh } from "./notifications-changed";
import type { AppNotification } from "./types";

const POLL_MS = 30_000;
/** Tốc độ chạy chữ (px/giây): chậm cho dễ đọc, danh sách dài thì chạy lâu hơn. */
const SPEED_PX_PER_SEC = 35;

/** Hộp chữ chạy ngang trên đầu trang: các việc cần làm (thông báo chưa đọc). Bấm vào việc nào thì mở chi tiết và việc đó biến mất khỏi hộp. */
export function NotificationTicker() {
  const router = useRouter();
  const user = useSession();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [scrolling, setScrolling] = useState(false);
  const [seconds, setSeconds] = useState(30);
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const body = await fetchNotifications();
      setItems(body.notifications.filter((item) => !item.read));
    } catch {
      /* giữ danh sách cũ nếu tải lỗi */
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  useNotificationRefresh(() => void load());
  useNotificationRead((id) => setItems((current) => current.filter((item) => item.id !== id)));

  // Chỉ chạy chữ khi nội dung dài hơn khung; ngắn thì đứng yên cho dễ đọc.
  useLayoutEffect(() => {
    const first = track.current?.firstElementChild as HTMLElement | null;
    if (!box.current || !first) return;
    setScrolling(first.scrollWidth > box.current.clientWidth);
    setSeconds(Math.max(20, Math.round(first.scrollWidth / SPEED_PX_PER_SEC)));
  }, [items]);

  if (items.length === 0) return null;

  const list = (hidden: boolean) => (
    <div className="flex shrink-0 items-center gap-6 pr-6" aria-hidden={hidden || undefined}>
      {items.map((item, index) => (
        <button
          key={item.id}
          type="button"
          tabIndex={hidden ? -1 : 0}
          title={item.body}
          className="whitespace-nowrap font-semibold hover:underline"
          onClick={() => void openNotification(item, user.role, router.push)}
        >
          {index + 1}- {item.title}
        </button>
      ))}
    </div>
  );

  return (
    <div className="hidden min-w-0 max-w-[45%] shrink items-center gap-2 rounded-md border border-red-500/60 bg-red-50 px-3 py-1.5 text-sm text-red-700 md:flex lg:max-w-[50%] dark:bg-red-950/40 dark:text-red-300" role="status">
      <span className="shrink-0 font-bold">Việc cần làm:</span>
      <div ref={box} className="min-w-0 flex-1 overflow-hidden">
        <div ref={track} className={scrolling ? "ticker-track flex w-max" : "flex w-max"} style={scrolling ? { animationDuration: `${seconds}s` } : undefined}>
          {list(false)}
          {scrolling ? list(true) : null}
        </div>
      </div>
    </div>
  );
}
