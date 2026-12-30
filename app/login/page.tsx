import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { StaffLoginForm } from "@/components/admin/staff-login-form";
import { demoRestaurant } from "@/lib/data/demo-data";
import { isSupabaseConfigured } from "@/lib/env";
import { getCurrentStaff, safeNextAdminPath } from "@/lib/staff-auth";

export const metadata = {
  title: "Staff Sign In · Admin",
  robots: { index: false, follow: false },
};

async function LoginContent({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  await connection();
  const params = await searchParams;
  const nextPath = typeof params.next === "string" ? params.next : undefined;
  const current = await getCurrentStaff();
  if (current) {
    redirect(safeNextAdminPath(nextPath, current.role));
  }

  return (
    <StaffLoginForm
      restaurantName={demoRestaurant.name}
      logoUrl={demoRestaurant.logoUrl}
      nextPath={nextPath}
      demoMode={!isSupabaseConfigured()}
    />
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <Suspense fallback={<main className="flex min-h-dvh items-center justify-center bg-background text-sm text-muted-foreground">Loading sign-in…</main>}>
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}
