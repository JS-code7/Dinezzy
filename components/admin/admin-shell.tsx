"use client";

import { type ReactNode, useState } from "react";
import type { AdminNotification } from "@/lib/admin/types";
import { AdminHeader } from "./admin-header";
import { AdminSidebar, MobileNav, type SidebarRestaurant } from "./admin-sidebar";
import { ToastProvider } from "./toast";

interface AdminShellProps {
  restaurant: SidebarRestaurant;
  notifications: AdminNotification[];
  user: { name: string; role: string };
  allowedHrefs?: string[];
  children: ReactNode;
}

export function AdminShell({ restaurant, notifications, user, allowedHrefs, children }: AdminShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <ToastProvider>
      <div className="flex min-h-dvh">
        <AdminSidebar restaurant={restaurant} allowedHrefs={allowedHrefs} collapsed={collapsed} onToggleCollapsed={() => setCollapsed((v) => !v)} />
        <MobileNav restaurant={restaurant} allowedHrefs={allowedHrefs} open={mobileOpen} onClose={() => setMobileOpen(false)} />
        <div className="flex min-w-0 flex-1 flex-col">
          <AdminHeader notifications={notifications} user={user} allowedHrefs={allowedHrefs} onOpenNav={() => setMobileOpen(true)} />
          <main id="admin-main" className="mx-auto flex w-full max-w-[96rem] flex-1 flex-col gap-6 px-3 py-6 sm:px-6">
            {children}
          </main>
        </div>
      </div>
    </ToastProvider>
  );
}
