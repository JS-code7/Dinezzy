import { Suspense } from "react";
import { connection } from "next/server";
import { cancelOrderAction, updateOrderIssueAction, updateOrderStatusAction } from "@/app/admin/actions";
import { OrderIssuesPanel } from "@/components/admin/order-issues-panel";
import { OrdersWorkspace } from "@/components/admin/orders-workspace";
import { PageHeader, SampleDataNotice } from "@/components/admin/page-header";
import { operationsStore } from "@/lib/data/operations-store";
import { isLiveSupabaseDbEnabled, supabaseLive } from "@/lib/data/supabase-live";

export const metadata = { title: "Orders" };

async function Orders({ searchParams }: { searchParams: PageProps<"/admin/orders">["searchParams"] }) {
  await connection();
  const params = await searchParams;
  const table = typeof params.table === "string" ? params.table : undefined;
  const order = typeof params.order === "string" ? params.order : undefined;

  let orders = operationsStore.listOrders();
  let issues = operationsStore.listIssues();
  if (isLiveSupabaseDbEnabled()) {
    try {
      [orders, issues] = await Promise.all([supabaseLive.listOrders(), supabaseLive.listIssues()]);
    } catch (err) {
      console.error("[admin/orders] supabase load failed", err);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <OrdersWorkspace
        initialOrders={orders}
        initialTable={table}
        initialOrderId={order}
        actions={{
          updateStatus: updateOrderStatusAction,
          cancelOrder: cancelOrderAction,
        }}
      />
      <OrderIssuesPanel initialIssues={issues} onUpdateIssue={updateOrderIssueAction} />
    </div>
  );
}

export default function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  return (
    <>
      <PageHeader title="Orders" description="Every order across tables, from the first KOT to payment." />
      <SampleDataNotice>
        Connected to live Supabase PostgreSQL (ap-south-1). Orders, status updates and guest reviews sync across every device.
      </SampleDataNotice>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">Loading orders…</p>}>
        <Orders searchParams={searchParams} />
      </Suspense>
    </>
  );
}
