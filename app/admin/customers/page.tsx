import { Suspense } from "react";
import { connection } from "next/server";
import { CustomersTable } from "@/components/admin/customers-table";
import { PageHeader, SampleDataNotice } from "@/components/admin/page-header";
import { sampleCustomers } from "@/lib/admin/fixtures/insights";
import { guardAdminPage } from "@/lib/staff-guard";

export const metadata = { title: "Customers" };

async function CustomersData() {
  await connection();
  return guardAdminPage("reports:read", "Customers", "/admin/customers", () => (
    <CustomersTable customers={sampleCustomers} />
  ));
}

export default function AdminCustomersPage() {
  return (
    <>
      <PageHeader title="Customers" description="Guests who shared their details when ordering. Phone numbers are masked." />
      <SampleDataNotice>These guests are fictional.</SampleDataNotice>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">Loading customers…</p>}>
        <CustomersData />
      </Suspense>
    </>
  );
}
