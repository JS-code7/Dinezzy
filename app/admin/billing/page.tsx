import { Suspense } from "react";
import { connection } from "next/server";
import { recordPaymentAction } from "@/app/admin/actions";
import { BillingPanel } from "@/components/admin/billing-panel";
import { PageHeader, SampleDataNotice } from "@/components/admin/page-header";
import { demoRestaurant } from "@/lib/data/demo-data";
import { operationsStore } from "@/lib/data/operations-store";
import { tableStore } from "@/lib/data/table-store";
import { guardAdminPage } from "@/lib/staff-guard";

export const metadata = { title: "Billing" };

async function BillingData() {
  await connection();
  return guardAdminPage("billing:read", "Billing", "/admin/billing", () => (
    <BillingPanel
      tables={tableStore.listAdminTables(demoRestaurant.slug)}
      orders={operationsStore.listOrders()}
      invoices={operationsStore.listInvoices()}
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
  ));
}

export default function AdminBillingPage() {
  return (
    <>
      <PageHeader title="Billing" description="Itemised bills, GST, discounts and payment records." />
      <SampleDataNotice>
        Demo mode: recording a cash/UPI/card confirmation updates the order, invoice history and table bill immediately in server memory (no real gateway charge).
      </SampleDataNotice>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">Loading billing…</p>}>
        <BillingData />
      </Suspense>
    </>
  );
}
