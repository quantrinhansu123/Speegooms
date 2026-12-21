"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createUserSchema, updateUserSchema, type PublicUser, type ExtraRole, type UserAssignments, extraRoleLabels } from "@speego/shared";
import { useSession } from "@/features/auth/session-provider";
import { Field, InlineAlert, NativeSelect } from "@/components/shared/form-fields";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SalesPermissionsDialog } from "./sales-permissions-dialog";
import { roleConfig } from "@/config/roles";
import { ApiError, api } from "@/lib/api";

function normalizeName(value: string) {
  return value.toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").trim().replace(/\s+/g, " ");
}

export function AccountManagement() {
  const me = useSession();
  const router = useRouter();
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [searchName, setSearchName] = useState("");
  const [appliedName, setAppliedName] = useState("");
  const visibleUsers = appliedName ? users.filter((user) => normalizeName(user.name).includes(appliedName)) : users;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState<string>();
  const [editing, setEditing] = useState<PublicUser | "new">();
  const [salesAccount, setSalesAccount] = useState<PublicUser>();
  const [deleting, setDeleting] = useState<PublicUser>();
  const [owned, setOwned] = useState<UserAssignments>();
  const [transferTo, setTransferTo] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api<{ users: PublicUser[] }>("/api/users", { signal: controller.signal })
      .then((body) => { if (!controller.signal.aborted) setUsers(body.users); })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(err instanceof ApiError ? err.message : "Không tải được danh sách tài khoản. Vui lòng tải lại trang."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  /** Mở hộp xóa: kiểm tra các đơn tài khoản đang phụ trách trước, còn đơn thì bắt buộc chọn người nhận. */
  async function startDelete(account: PublicUser) {
    setDeleting(account);
    setOwned(undefined);
    setTransferTo("");
    setError(undefined);
    try {
      const body = await api<{ assignments: UserAssignments }>(`/api/users/${account.id}/assignments`);
      setOwned(body.assignments);
    } catch (err) {
      setDeleting(undefined);
      setError(err instanceof ApiError ? err.message : "Không kiểm tra được các đơn của tài khoản");
    }
  }

  async function remove(account: PublicUser) {
    if (pending) return;
    setPending(true);
    setError(undefined);
    setSaved(undefined);
    try {
      await api(`/api/users/${account.id}${transferTo ? `?transferTo=${encodeURIComponent(transferTo)}` : ""}`, { method: "DELETE" });
      setDeleting(undefined);
      setUsers((rows) => rows.filter((row) => row.id !== account.id));
      setSaved(`Đã xóa tài khoản ${account.name}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không xóa được tài khoản");
    } finally {
      setPending(false);
    }
  }

  return <SectionCard className="mt-6" title="Quản lý tài khoản" description="Admin tạo tài khoản, sửa thông tin và vai trò, hoặc xóa tài khoản. Không tự xóa hoặc đổi vai trò của chính mình.">
    {error && <InlineAlert className="mb-4">{error}</InlineAlert>}
    {saved && <InlineAlert tone="success" className="mb-4">{saved}</InlineAlert>}
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <Button disabled={pending || loading} onClick={() => setEditing("new")}>Tạo tài khoản</Button>
      <form role="search" aria-label="Tìm tài khoản theo tên" className="flex flex-wrap items-center gap-2" onSubmit={(event) => {
        event.preventDefault();
        setAppliedName(normalizeName(searchName));
      }}>
        <Input type="search" aria-label="Tên tài khoản" placeholder="Nhập tên tài khoản" className="w-full sm:w-64" value={searchName} onChange={(event) => {
          const value = event.target.value;
          setSearchName(value);
          if (!value.trim()) setAppliedName("");
        }} />
        <Button type="submit" variant="outline" disabled={loading}>Tìm kiếm</Button>
        {(searchName || appliedName) && <Button type="button" variant="ghost" onClick={() => {
          setSearchName("");
          setAppliedName("");
        }}>Xóa lọc</Button>}
      </form>
    </div>
    {loading ? <p role="status">Đang tải tài khoản…</p> : <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-muted-foreground">
          <th className="py-2 pr-3 font-medium">Tài khoản</th>
          <th className="py-2 pr-3 font-medium">Vai trò</th>
          <th className="py-2 pr-3 font-medium">Phòng ban / Chức danh</th>
          <th className="py-2 font-medium">Thao tác</th>
        </tr></thead>
        <tbody>{visibleUsers.map((account) => <tr key={account.id} className="border-b last:border-0">
          <td className="py-3 pr-3"><p className="font-medium">{account.name}</p><p className="text-xs text-muted-foreground">{account.email}</p></td>
          <td className="py-3 pr-3"><p>{roleConfig[account.role].label}</p>{!!account.extraRoles?.length && <p className="text-xs text-muted-foreground">Kiêm: {account.extraRoles.map(extraRoleLabel).join(", ")}</p>}</td>
          <td className="py-3 pr-3"><p>{account.department}</p><p className="text-xs text-muted-foreground">{account.title}</p></td>
          <td className="py-3"><div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={pending} aria-label={`Sửa tài khoản ${account.name}`} onClick={() => setEditing(account)}>Sửa</Button>
            {account.role !== "admin" && account.id !== me.id && <Button variant="outline" size="sm" disabled={pending} onClick={() => setSalesAccount(account)}>Phân quyền</Button>}
            <Button variant="destructive" size="sm" disabled={pending || account.id === me.id} aria-label={`Xóa tài khoản ${account.name}`} onClick={() => void startDelete(account)}>Xóa</Button>
          </div></td>
        </tr>)}</tbody>
      </table>
      {!visibleUsers.length && !error && <p role="status" className="py-4 text-muted-foreground">
        {appliedName ? "Không tìm thấy tài khoản có tên phù hợp." : "Chưa có tài khoản."}
      </p>}
    </div>}
    {salesAccount && <SalesPermissionsDialog key={salesAccount.id} account={salesAccount} close={() => setSalesAccount(undefined)} onSaved={() => {
      setSaved("Đã lưu quyền Sale cho " + salesAccount.name);
      setSalesAccount(undefined);
    }} />}
    <Dialog open={editing !== undefined} onOpenChange={(open) => { if (!open && !pending) setEditing(undefined); }}>
      <DialogContent showCloseButton={!pending} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing === "new" ? "Tạo tài khoản" : "Sửa tài khoản"}</DialogTitle>
          <DialogDescription>Nhập thông tin tài khoản và vai trò truy cập.</DialogDescription>
        </DialogHeader>
        {editing && <AccountForm key={editing === "new" ? "new" : editing.id} account={editing === "new" ? undefined : editing} pending={pending} setPending={setPending} onCancel={() => setEditing(undefined)} onSaved={(user) => {
          setUsers((rows) => editing === "new" ? [...rows, user] : rows.map((row) => row.id === user.id ? user : row));
          setSaved(`Đã ${editing === "new" ? "tạo" : "cập nhật"} tài khoản ${user.name}`);
          setError(undefined);
          setEditing(undefined);
          if (user.id === me.id) router.refresh();
        }} />}
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(deleting)} onOpenChange={(open) => { if (!open && !pending) setDeleting(undefined); }}>
      <DialogContent showCloseButton={!pending} className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Xóa tài khoản {deleting?.name ?? ""}?</DialogTitle>
          <DialogDescription>Tài khoản sẽ mất quyền đăng nhập. Đề xuất do tài khoản tạo, góp ý đề xuất, thông báo và cấu hình chia đơn/data lạnh của tài khoản cũng bị xóa theo.</DialogDescription>
        </DialogHeader>
        {!owned ? <p role="status" className="text-sm text-muted-foreground">Đang kiểm tra các đơn tài khoản này đang phụ trách…</p> : owned.total > 0 ? (
          <div className="space-y-3">
            <InlineAlert>Tài khoản đang phụ trách <strong>{owned.total}</strong> đơn: {owned.potentials} khách tiềm năng, {owned.quotes} báo giá được chia, {owned.dataLanh} data khách hàng. Phải chuyển sang người khác thì mới xóa được.</InlineAlert>
            <Field label="Chuyển tất cả đơn sang" htmlFor="transfer-to" required>
              <NativeSelect id="transfer-to" value={transferTo} disabled={pending} onChange={(event) => setTransferTo(event.target.value)}>
                <option value="">Chọn người nhận</option>
                {users.filter((row) => row.id !== deleting?.id).map((row) => <option key={row.id} value={row.id}>{row.name} · {roleConfig[row.role].label}</option>)}
              </NativeSelect>
            </Field>
          </div>
        ) : <p className="text-sm">Tài khoản này không phụ trách đơn nào.</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => setDeleting(undefined)}>Hủy</Button>
          <Button type="button" variant="destructive" disabled={pending || !owned || (owned.total > 0 && !transferTo)} onClick={() => { if (deleting) void remove(deleting); }}>
            {pending ? "Đang xóa…" : owned && owned.total > 0 ? "Chuyển đơn và xóa tài khoản" : "Xóa tài khoản"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  </SectionCard>;
}

/** Sale Mỹ / Kế toán Mỹ dùng vai trò sale-global / ke-toan, phân biệt bằng phòng ban chứa "Mỹ". */
function myRoleValue(account: PublicUser) {
  if (!account.department.includes("Mỹ")) return account.role;
  return account.role === "sale-global" ? "sale-global:Sale Mỹ" : account.role === "ke-toan" ? "ke-toan:Kế toán Mỹ" : account.role;
}

const extraRoleOptions: [ExtraRole, string][] = [
  ...Object.entries(roleConfig).map(([role, config]) => [role as ExtraRole, config.label] as [ExtraRole, string]),
  ["sale-my", extraRoleLabels["sale-my"]], ["ke-toan-my", extraRoleLabels["ke-toan-my"]],
];
const extraRoleLabel = (role: ExtraRole) => extraRoleOptions.find(([value]) => value === role)?.[1] ?? role;

function AccountForm({ account, pending, setPending, onSaved, onCancel }: {
  account?: PublicUser; pending: boolean; setPending: (value: boolean) => void;
  onSaved: (user: PublicUser) => void; onCancel: () => void;
}) {
  const me = useSession();
  const [error, setError] = useState<string>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(undefined);
    const form = new FormData(event.currentTarget);
    const values: Record<string, unknown> = Object.fromEntries(form);
    values.extraRoles = form.getAll("extraRoles");
    if (account?.id === me.id) { values.role = account.role; values.extraRoles = account.extraRoles ?? []; }
    const [role, region] = String(values.role).split(":");
    values.role = role;
    if (region && !String(values.department).includes("Mỹ")) values.department = region;
    const parsed = (account ? updateUserSchema : createUserSchema).safeParse(values);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setPending(true);
    try {
      const body = await api<{ user: PublicUser }>(account ? `/api/users/${account.id}` : "/api/users", {
        method: account ? "PATCH" : "POST", body: JSON.stringify(parsed.data),
      });
      onSaved(body.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không lưu được tài khoản");
    } finally {
      setPending(false);
    }
  }
  return <form onSubmit={submit} className="space-y-4">
    {error && <InlineAlert>{error}</InlineAlert>}
    <fieldset disabled={pending} className="space-y-4">
      <Field label="Họ tên" htmlFor="account-name" required><Input id="account-name" name="name" defaultValue={account?.name} required maxLength={120} /></Field>
      <Field label="Email" htmlFor="account-email" required><Input id="account-email" name="email" type="email" autoComplete="off" defaultValue={account?.email} required maxLength={254} /></Field>
      <Field label="Vai trò" htmlFor="account-role" required><NativeSelect id="account-role" name="role" defaultValue={account ? myRoleValue(account) : "sale-vn"} disabled={account?.id === me.id}>
        {Object.entries(roleConfig).map(([role, config]) => <option key={role} value={role}>{config.label}</option>)}
        <option value="sale-global:Sale Mỹ">Sale Mỹ</option>
        <option value="ke-toan:Kế toán Mỹ">Kế toán Mỹ</option>
      </NativeSelect></Field>
      <Field label="Nhóm quyền kiêm nhiệm" htmlFor="account-extra-roles" hint="Chọn thêm các nhóm quyền ngoài vai trò chính khi nhân sự kiêm nhiệm hoặc điều chuyển. Quyền là tổng của các nhóm đã chọn.">
        <details id="account-extra-roles" className="rounded-md border bg-background">
          <summary className="cursor-pointer px-3 py-2 text-sm">Chọn nhóm quyền (nhiều lựa chọn)</summary>
          <div className="grid max-h-48 gap-1 overflow-y-auto border-t p-2">
            {extraRoleOptions.map(([role, label]) => <label key={role} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="extraRoles" value={role} defaultChecked={account?.extraRoles?.includes(role as ExtraRole)} disabled={account?.id === me.id} />{label}
            </label>)}
          </div>
        </details>
      </Field>
      <Field label="Phòng ban" htmlFor="account-department" required><Input id="account-department" name="department" defaultValue={account?.department} required maxLength={120} /></Field>
      <Field label="Chức danh" htmlFor="account-title" required><Input id="account-title" name="title" defaultValue={account?.title} required maxLength={120} /></Field>
      {!account && <Field label="Mật khẩu ban đầu" htmlFor="account-password" hint="8–128 ký tự. Người dùng có thể tự đổi sau khi đăng nhập." required><Input id="account-password" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></Field>}
    </fieldset>
    <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={pending} onClick={onCancel}>Hủy</Button><Button type="submit" disabled={pending}>{pending ? "Đang lưu…" : "Lưu tài khoản"}</Button></div>
  </form>;
}
