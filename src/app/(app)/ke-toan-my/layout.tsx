import { Forbidden } from "@/components/shared/forbidden";
import { canAccess } from "@/config/roles";
import { getSession } from "@/lib/session";

export default async function UsAccountingLayout({ children }: { children: React.ReactNode }) {
  const user = await getSession();
  return user && canAccess(user.role, "/ke-toan-my") ? children : <Forbidden />;
}
