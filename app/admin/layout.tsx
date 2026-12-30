import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/admin-shell";
import { demoRestaurant } from "@/lib/data/demo-data";
import { operationsStore } from "@/lib/data/operations-store";
import { ROLE_LABELS, allowedAdminHrefsForRole, getCurrentStaff } from "@/lib/staff-auth";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin · Mynu" },
  description: "Restaurant operations: tables, orders, kitchen, billing, inventory and AI insights.",
  robots: { index: false, follow: false },
};

async function AuthenticatedAdminShell({ children }: { children: React.ReactNode }) {
  await connection();
  const staff = await getCurrentStaff();
  if (!staff) {
    redirect("/login?next=/admin");
  }

  return (
    <AdminShell
      restaurant={{
        name: demoRestaurant.name,
        logoUrl: demoRestaurant.logoUrl,
        customerMenuHref: `/r/${demoRestaurant.slug}/menu`,
      }}
      notifications={operationsStore.listNotifications()}
      user={{ name: staff.name, role: ROLE_LABELS[staff.role] }}
      allowedHrefs={allowedAdminHrefsForRole(staff.role)}
    >
      {children}
    </AdminShell>
  );
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-background text-sm text-muted-foreground">
          Checking staff access…
        </div>
      }
    >
      <AuthenticatedAdminShell>{children}</AuthenticatedAdminShell>
    </Suspense>
  );
}
