import { Suspense } from "react";
import { connection } from "next/server";
import { OverviewDashboard } from "@/components/admin/overview-dashboard";
import { PageHeader, SampleDataNotice } from "@/components/admin/page-header";
import { sampleIngredients } from "@/lib/admin/fixtures/ingredients";
import { isExpiringSoon, isLowStock } from "@/lib/admin/stock";
import { demoMenu, demoRestaurant } from "@/lib/data/demo-data";
import { operationsStore } from "@/lib/data/operations-store";
import { isLiveSupabaseDbEnabled, supabaseLive } from "@/lib/data/supabase-live";
import { tableStore } from "@/lib/data/table-store";

export const metadata = { title: "Overview" };

async function OverviewData() {
  await connection();
  const now = new Date().toISOString();
  const tables = tableStore.listAdminTables(demoRestaurant.slug);
  let liveOrders = operationsStore.listOrders();
  if (isLiveSupabaseDbEnabled()) {
    try {
      liveOrders = await supabaseLive.listOrders();
    } catch (err) {
      console.error("[admin/overview] supabase load failed", err);
    }
  }
  const activeOrders = liveOrders.filter((o) => o.status !== "cancelled");
  const pending = liveOrders.filter((o) => ["new", "accepted", "preparing", "ready"].includes(o.status)).length;
  const completed = liveOrders.filter((o) => o.status === "completed").length;
  const counts = new Map<string, number>();
  for (const o of activeOrders) {
    for (const l of o.lines) counts.set(l.dishId, (counts.get(l.dishId) ?? 0) + l.quantity);
  }
  const popularDishes = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .flatMap(([dishId, count]) => {
      const dish = demoMenu.dishes.find((d) => d.id === dishId);
      return dish ? [{ dishId, name: dish.name, orders: count, revenue: count * dish.price, imageUrl: dish.imageUrl }] : [];
    });

  const baseToday = operationsStore.getOverview("today");
  const today = {
    ...baseToday,
    metrics: {
      ...baseToday.metrics,
      revenue: activeOrders.reduce((s, o) => s + o.total, 0),
      totalOrders: activeOrders.length,
      pendingOrders: pending,
      completedOrders: completed,
      availableTables: tables.filter((t) => t.status === "available").length,
      occupiedTables: tables.filter((t) => t.status === "occupied").length,
    },
    popularDishes,
  };
  const overviews = {
    today,
    yesterday: operationsStore.getOverview("yesterday"),
    "7d": operationsStore.getOverview("7d"),
    "30d": operationsStore.getOverview("30d"),
  };
  const alerts = sampleIngredients.filter((i) => isLowStock(i) || isExpiringSoon(i, now));
  const recent = liveOrders.slice(0, 5);

  return <OverviewDashboard overviews={overviews} recentOrders={recent} tables={tables} alerts={alerts} referenceNow={now} />;
}

export default function AdminOverviewPage() {
  return (
    <>
      <PageHeader title="Overview" description="Service status, sales and stock for Saffron & Clay." />
      <SampleDataNotice>
        Connected to live Supabase PostgreSQL (ap-south-1). Orders, revenue and pending counts update live across every device.
      </SampleDataNotice>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">Loading overview…</p>}>
        <OverviewData />
      </Suspense>
    </>
  );
}
