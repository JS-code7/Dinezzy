import { Suspense } from "react";
import { connection } from "next/server";
import { setTicketItemReadyAction, updateTicketStatusAction } from "@/app/admin/actions";
import { KitchenBoard } from "@/components/admin/kitchen-board";
import { PageHeader, SampleDataNotice } from "@/components/admin/page-header";
import { operationsStore } from "@/lib/data/operations-store";
import { isLiveSupabaseDbEnabled, supabaseLive } from "@/lib/data/supabase-live";
import { guardAdminPage } from "@/lib/staff-guard";

export const metadata = { title: "Kitchen Display" };

async function KitchenData() {
  await connection();
  return guardAdminPage("kitchen:read", "Kitchen Display", "/admin/kitchen", async () => {
    let tickets = operationsStore.listKotTickets();
    if (isLiveSupabaseDbEnabled()) {
      try {
        tickets = await supabaseLive.listKotTickets();
      } catch (err) {
        console.error("[admin/kitchen] supabase load failed", err);
      }
    }
    return (
      <KitchenBoard
        initialTickets={tickets}
        now={new Date().toISOString()}
        liveClock
        actions={{
          updateTicketStatus: updateTicketStatusAction,
          setItemReady: setTicketItemReadyAction,
        }}
      />
    );
  });
}

export default function AdminKitchenPage() {
  return (
    <>
      <PageHeader title="Kitchen display" description="Live tickets for the pass. Tap to accept, start and finish." />
      <SampleDataNotice>
        Connected to live Supabase PostgreSQL. Kitchen status updates sync straight to customer tracking across all devices.
      </SampleDataNotice>
      <Suspense fallback={<p className="py-10 text-center text-sm text-muted-foreground">Loading kitchen tickets…</p>}>
        <KitchenData />
      </Suspense>
    </>
  );
}
