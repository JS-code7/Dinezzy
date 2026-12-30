import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader } from "@/components/admin/page-header";
import { TablesWorkspace } from "@/components/admin/tables-workspace";
import { demoRestaurant } from "@/lib/data/demo-data";
import { operationsStore } from "@/lib/data/operations-store";
import { isLiveSupabaseDbEnabled, supabaseLive } from "@/lib/data/supabase-live";
import { tableStore } from "@/lib/data/table-store";
import { guardAdminPage } from "@/lib/staff-guard";
import {
  closeSessionAction,
  markCleanedAction,
  mergeTablesAction,
  moveOrderAction,
  openTableAction,
  saveTableAction,
} from "./actions";

export const metadata = { title: "Tables" };

export default function AdminTablesPage() {
  return (
    <>
      <PageHeader title="Tables" description="Live floor plan, dining sessions and table QR codes." />
      <Suspense
        fallback={
          <p role="status" className="py-12 text-center text-sm text-muted-foreground">
            Loading floor plan...
          </p>
        }
      >
        <TablesData />
      </Suspense>
    </>
  );
}

async function TablesData() {
  await connection();
  return guardAdminPage("tables:read", "Tables", "/admin/tables", async () => {
    const tables = tableStore.listAdminTables(demoRestaurant.slug);
    let orders = operationsStore.listOrders();
    if (isLiveSupabaseDbEnabled()) {
      try {
        orders = await supabaseLive.listOrders();
      } catch (err) {
        console.error("[admin/tables] supabase load failed", err);
      }
    }
    return (
      <TablesWorkspace
        initialTables={tables}
        orders={orders}
        now={new Date().toISOString()}
        actions={{
          openTable: openTableAction,
          closeSession: closeSessionAction,
          markCleaned: markCleanedAction,
          moveOrder: moveOrderAction,
          mergeTables: mergeTablesAction,
          saveTable: saveTableAction,
        }}
      />
    );
  });
}
