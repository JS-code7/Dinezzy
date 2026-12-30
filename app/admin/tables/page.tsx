import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader } from "@/components/admin/page-header";
import { TablesWorkspace } from "@/components/admin/tables-workspace";
import { sampleOrders } from "@/lib/admin/fixtures/operations";
import { demoRestaurant } from "@/lib/data/demo-data";
import { tableStore } from "@/lib/data/table-store";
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
  const tables = tableStore.listAdminTables(demoRestaurant.slug);

  return (
    <TablesWorkspace
      initialTables={tables}
      orders={sampleOrders}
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
}
