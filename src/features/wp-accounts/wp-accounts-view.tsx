"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { Field, InlineAlert } from "@/components/shared/form-fields";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/lib/api";

export function WpAccountsView() {
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const phone = String(form.get("phone") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setPending(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const result = await api<{ phone: string }>("/api/wp-accounts/password", {
        method: "POST",
        body: JSON.stringify({ phone, password }),
      });
      formElement.reset();
      setNotice(`Đã đổi mật khẩu cho tài khoản ${result.phone}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Chưa đổi được mật khẩu. Vui lòng thử lại.");
    } finally {
      setPending(false);
    }
  }

  return <SectionCard title="Đổi mật khẩu tài khoản WP" description="Nhập số điện thoại của tài khoản khách hàng và mật khẩu mới.">
    {error && <InlineAlert className="mb-4">{error}</InlineAlert>}
    {notice && <InlineAlert tone="success" className="mb-4">{notice}</InlineAlert>}
    <form onSubmit={submit} className="max-w-xl space-y-4">
      <fieldset disabled={pending} className="space-y-4">
        <Field label="Số điện thoại" htmlFor="wp-customer-phone" required>
          <Input id="wp-customer-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={32} />
        </Field>
        <Field label="Mật khẩu mới" htmlFor="wp-customer-password" hint="Từ 8 đến 128 ký tự." required>
          <div className="relative">
            <Input id="wp-customer-password" name="password" type={showPassword ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={128} className="pr-11" />
            <button type="button" className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"} aria-pressed={showPassword}>
              {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>
        </Field>
      </fieldset>
      <Button type="submit" disabled={pending}>
        <KeyRound aria-hidden />
        {pending ? "Đang đổi mật khẩu…" : "Đổi mật khẩu"}
      </Button>
    </form>
  </SectionCard>;
}
