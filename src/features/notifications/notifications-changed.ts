"use client";

import { useEffect, useRef } from "react";

const NOTIFICATIONS_CHANGED_EVENT = "speego:notifications-changed";

/** Chuông gọi khi số thông báo chưa đọc tăng giữa hai lần poll. */
export function dispatchNotificationsChanged() {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
}

/** Tải lại dữ liệu trang khi có thông báo mới, không cần F5. */
export function useNotificationRefresh(refresh: () => void) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  }, [refresh]);

  useEffect(() => {
    const onChanged = () => latest.current();
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
  }, []);
}

const NOTIFICATION_READ_EVENT = "speego:notification-read";

/** Một thông báo vừa được đánh dấu đã đọc: chuông và hộp "Việc cần làm" cùng cập nhật. */
export function dispatchNotificationRead(id: string) {
  window.dispatchEvent(new CustomEvent<string>(NOTIFICATION_READ_EVENT, { detail: id }));
}

export function useNotificationRead(onRead: (id: string) => void) {
  const latest = useRef(onRead);
  useEffect(() => {
    latest.current = onRead;
  }, [onRead]);
  useEffect(() => {
    const handler = (event: Event) => latest.current((event as CustomEvent<string>).detail);
    window.addEventListener(NOTIFICATION_READ_EVENT, handler);
    return () => window.removeEventListener(NOTIFICATION_READ_EVENT, handler);
  }, []);
}
