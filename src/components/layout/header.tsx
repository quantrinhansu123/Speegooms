"use client";

import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/session-provider";
import { NotificationTicker } from "@/features/notifications/notification-ticker";
import { NotificationMenu } from "@/features/notifications/notification-menu";
import { Breadcrumbs } from "./breadcrumbs";
import { UserMenu } from "./user-menu";

export function Header({ onOpenMenu, compact, onToggleNavigation }: { onOpenMenu: () => void; compact: boolean; onToggleNavigation: () => void }) {
  const user = useSession();
  const navigationLabel = compact ? "Hiện đầy đủ danh mục bên trái" : "Thu gọn danh mục bên trái thành icon";
  return (
    <header className="z-20 flex h-16 w-full shrink-0 items-center gap-3 border-b bg-surface pl-4 pr-2 lg:pl-8">
      <Button variant="ghost" size="icon-lg" className="lg:hidden" aria-label="Mở menu" onClick={onOpenMenu}>
        <Menu />
      </Button>
      <Button variant="ghost" size="icon-lg" className="hidden lg:inline-flex" aria-label={navigationLabel} title={navigationLabel} aria-expanded={!compact} aria-controls="desktop-sidebar" onClick={onToggleNavigation}>
        {compact ? <PanelLeftOpen /> : <PanelLeftClose />}
      </Button>
      <div className="min-w-0 flex-1">
        <Breadcrumbs />
      </div>
      <NotificationTicker />
      <NotificationMenu />
      <UserMenu user={user} />
    </header>
  );
}
