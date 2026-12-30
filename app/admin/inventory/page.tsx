import { Suspense } from "react";
import { connection } from "next/server";
import { InventoryWorkspace } from "@/components/admin/inventory-workspace";
import { PageHeader, SampleDataNotice } from "@/components/admin/page-header";
import { sampleIngredients, sampleMovements } from "@/lib/admin/fixtures/ingredients";
import { sampleMenuItems } from "@/lib/admin/fixtures/menu";
import { SAMPLE_NOW } from "@/lib/admin/fixtures/operations";
import { guardAdminPage } from "@/lib/staff-guard";

export const metadata = { title: "Inventory" };

async function InventoryData() {
  await connection();
  return guardAdminPage("inventory:read", "Inventory", "/admin/inventory", () => (
    <InventoryWorkspace initialIngredients={sampleIngredients} initialMovements={sampleMovements} dishes={sampleMenuItems} now={SAMPLE_NOW} />
  ));
}

export default function AdminInventoryPage() {
  return (
    <>
      <PageHeader title="Inventory" description="Ingredient stock, reservations, purchases, waste and recipe mapping." />
      <SampleDataNotice />
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">Loading inventory…</p>}>
        <InventoryData />
      </Suspense>
    </>
  );
}
