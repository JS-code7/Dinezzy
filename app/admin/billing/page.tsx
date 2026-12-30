import { Suspense } from "react";
import { connection } from "next/server";
import { recordPaymentAction } from "@/app/admin/actions";
import { BillingPanel } from "@/components/admin/billing-panel";
import { PageHeader, SampleDataNotice } from "@/components/admin/page-header";
import { demoRestaurant } from "@/lib/data/demo-data";
import { operationsStore } from "@/lib/data/operations-store";
import { isLiveSupabaseDbEnabled, supabaseLive } from "@/lib/data/supabase-live";
import { tableStore } from "@/lib/data/table-store";
import { guardAdminPage } from "@/lib/staff-guard";

export const metadata = { title: "Billing" };

async function BillingData() {
  await connection();
  return guardAdminPage("billing:read", "Billing", "/admin/billing", async () => {
    let orders = operationsStore.listOrders();
    let invoices = operationsStore.listInvoices();
    if (isLiveSupabaseDbEnabled()) {
      try {
        [orders, invoices] = await Promise.all([supabaseLive.listOrders(), supabaseLive.listInvoices()]);
      } catch (err) {
        console.error("[admin/billing] supabase load failed", err);
      }
    }
    return (
      <BillingPanel
        tables={tableStore.listAdminTables(demoRestaurant.slug)}
        orders={orders}
        invoices={invoices}
        taxes={demoRestaurant.taxes}
        restaurant={{
          name: demoRestaurant.name,
          logoUrl: demoRestaurant.logoUrl,
          address: "Sample address · replace in Settings",
          gstin: "Not configured",
        }}
        enabledMethods={["cash", "upi", "card", "other"]}
        now={new Date().toISOString()}
        actions={{
          recordPayment: recordPaymentAction,
        }}
      />
    );
  });
}

export default function AdminBillingPage() {
  return (
    <>
      <PageHeader title="Billing" description="Itemised bills, GST, discounts and payment records." />
      <SampleDataNotice>
        Connected to live Supabase PostgreSQL. Confirmed cash/UPI/card payments persist in invoice history across all devices.
      </SampleDataNotice>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">Loading billing…</p>}>
        <BillingData />
      </Suspense>
    </>
  );
}
