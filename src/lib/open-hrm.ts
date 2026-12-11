import { api } from "@/lib/api";

/**
 * Mở HRM ở tab mới và đăng nhập bằng vé một lần do OMS cấp (không chuyển mật khẩu).
 * Mở tab ngay trong lúc bấm để trình duyệt không chặn, rồi điền địa chỉ sau khi có vé.
 */
export async function openHrm(fallbackUrl: string): Promise<void> {
  const tab = window.open("about:blank", "_blank");
  if (tab) tab.opener = null;
  let url = fallbackUrl;
  try {
    url = (await api<{ url: string }>("/api/auth/hrm-sso", { method: "POST" })).url;
  } catch {
    // Không cấp được vé thì mở HRM để đăng nhập tay.
  }
  if (tab) tab.location.href = url;
  else window.open(url, "_blank", "noopener,noreferrer");
}
