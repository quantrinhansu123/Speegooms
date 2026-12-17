import { Forbidden } from "@/components/shared/forbidden";
import { PageHeader } from "@/components/shared/page-header";
import { getSession } from "@/lib/session";
import { canAccess } from "@/config/roles";
import { WpAccountsView } from "@/features/wp-accounts/wp-accounts-view";

export default async function WpAccountsPage() {
  const user = await getSession();
  if (!user || !canAccess(user, "/wp-accounts")) return <Forbidden />;
  return <>
    <PageHeader title="Quản lý tài khoản WP" description="Đặt mật khẩu mới cho tài khoản khách hàng theo số điện thoại." />
    <WpAccountsView />
  </>;
}
