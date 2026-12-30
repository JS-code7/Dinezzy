import { Suspense } from "react";
import { connection } from "next/server";
import { cancelOrderAction, updateOrderStatusAction } from "@/app/admin/actions";
import { OrdersWorkspace } from "@/components/admin/orders-workspace";
import { PageHeader, SampleDataNotice } from "@/components/admin/page-header";
import { operationsStore } from "@/lib/data/operations-store";

export const metadata = { title: "Orders" };

async function Orders({ searchParams }: { searchParams: PageProps<"/admin/orders">["searchParams"] }) {
  await connection();
  const params = await searchParams;
  const table = typeof params.table === "string" ? params.table : undefined;
  const order = typeof params.order === "string" ? params.order : undefined;
  return (
    <OrdersWorkspace
      initialOrders={operationsStore.listOrders()}
      initialTable={table}
      initialOrderId={order}
      actions={{
        updateStatus: updateOrderStatusAction,
        cancelOrder: cancelOrderAction,
      }}
    />
  );
}

export default function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  return (
    <>
      <PageHeader title="Orders" description="Every order across tables, from the first KOT to payment." />
      <SampleDataNotice>
        Synced live with customer QR orders and the kitchen display. Auto-refreshes every 4 seconds.
      </SampleDataNotice>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">Loading orders…</p>}>
        <Orders searchParams={searchParams} />
      </Suspense>
    </>
  );
}
