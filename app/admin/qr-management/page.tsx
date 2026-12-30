import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader, SampleDataNotice } from "@/components/admin/page-header";
import { QrManager } from "@/components/admin/qr-manager";
import { demoRestaurant } from "@/lib/data/demo-data";
import { tableStore } from "@/lib/data/table-store";
import { guardAdminPage } from "@/lib/staff-guard";

export const metadata = { title: "QR Management" };

async function QrData() {
  await connection();
  return guardAdminPage("qr:manage", "QR Management", "/admin/qr-management", () => (
    <QrManager
      initialTables={tableStore.listAdminTables(demoRestaurant.slug)}
      restaurant={{ name: demoRestaurant.name, logoUrl: demoRestaurant.logoUrl }}
    />
  ));
}

export default function AdminQrManagementPage() {
  return (
    <>
      <PageHeader title="QR management" description="Generate, print and revoke the QR code on each table." />
      <SampleDataNotice>Tokens match the live table store on this server. Connect Supabase for persistent production tokens.</SampleDataNotice>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">Loading QR codes…</p>}>
        <QrData />
      </Suspense>
    </>
  );
}
