import { Suspense } from "react";
import { connection } from "next/server";
import { OverviewDashboard } from "@/components/admin/overview-dashboard";
import { PageHeader, SampleDataNotice } from "@/components/admin/page-header";
import { sampleIngredients } from "@/lib/admin/fixtures/ingredients";
import { isExpiringSoon, isLowStock } from "@/lib/admin/stock";
import { demoRestaurant } from "@/lib/data/demo-data";
import { operationsStore } from "@/lib/data/operations-store";
import { tableStore } from "@/lib/data/table-store";

export const metadata = { title: "Overview" };

async function OverviewData() {
  await connection();
  const now = new Date().toISOString();
  const overviews = {
    today: operationsStore.getOverview("today"),
    yesterday: operationsStore.getOverview("yesterday"),
    "7d": operationsStore.getOverview("7d"),
    "30d": operationsStore.getOverview("30d"),
  };
  const alerts = sampleIngredients.filter((i) => isLowStock(i) || isExpiringSoon(i, now));
  const recent = operationsStore.listOrders().slice(0, 5);
  const tables = tableStore.listAdminTables(demoRestaurant.slug);

  return <OverviewDashboard overviews={overviews} recentOrders={recent} tables={tables} alerts={alerts} referenceNow={now} />;
}

export default function AdminOverviewPage() {
  return (
    <>
      <PageHeader title="Overview" description="Service status, sales and stock for Saffron & Clay." />
      <SampleDataNotice>
        Live demo mode: new customer orders, kitchen updates and payments sync across this server immediately (resets on server restart until Supabase is connected).
      </SampleDataNotice>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">Loading overview…</p>}>
        <OverviewData />
      </Suspense>
    </>
  );
}
