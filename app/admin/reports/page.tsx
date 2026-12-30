import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader, SampleDataNotice } from "@/components/admin/page-header";
import { ReportsWorkspace } from "@/components/admin/reports-workspace";
import { sampleIngredients } from "@/lib/admin/fixtures/ingredients";
import { operationsStore } from "@/lib/data/operations-store";
import { isLiveSupabaseDbEnabled, supabaseLive } from "@/lib/data/supabase-live";
import { guardAdminPage } from "@/lib/staff-guard";

export const metadata = { title: "Reports" };

async function ReportsData() {
  await connection();
  return guardAdminPage("reports:read", "Reports", "/admin/reports", async () => {
    let orders = operationsStore.listOrders();
    if (isLiveSupabaseDbEnabled()) {
      try {
        orders = await supabaseLive.listOrders();
      } catch (err) {
        console.error("[admin/reports] supabase load failed", err);
      }
    }
    return <ReportsWorkspace orders={orders} ingredients={sampleIngredients} />;
  });
}

export default function AdminReportsPage() {
  return (
    <>
      <PageHeader title="Reports" description="Export sales, tax, payments and stock valuation." />
      <SampleDataNotice>CSV files are generated from live demo orders and ingredients on this server.</SampleDataNotice>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">Loading reports…</p>}>
        <ReportsData />
      </Suspense>
    </>
  );
}
