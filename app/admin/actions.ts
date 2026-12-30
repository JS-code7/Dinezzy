"use server";

import { revalidatePath } from "next/cache";
import type { ActionOutcome } from "@/lib/admin/handlers";
import type { AdminOrder, AdminOrderStatus, KotStatus, KotTicket, RecordPaymentInput } from "@/lib/admin/types";
import { demoRestaurant } from "@/lib/data/demo-data";
import { operationsStore } from "@/lib/data/operations-store";
import { isLiveSupabaseDbEnabled, supabaseLive } from "@/lib/data/supabase-live";
import { tableStore } from "@/lib/data/table-store";
import { requireStaffAccess } from "@/lib/staff-auth";
import type { OrderIssue, OrderIssueStatus } from "@/lib/types";
import type { Permission } from "@/services/rbac";

function revalidateAll(orderId?: string) {
  revalidatePath("/admin");
  revalidatePath("/admin/orders");
  revalidatePath("/admin/kitchen");
  revalidatePath("/admin/billing");
  revalidatePath("/admin/tables");
  revalidatePath("/admin/reports");
  if (orderId) {
    revalidatePath(`/r/${demoRestaurant.slug}/order/${orderId}`);
    revalidatePath(`/r/${demoRestaurant.slug}/order/${orderId}/track`);
  }
}

async function authorize(permission: Permission): Promise<{ ok: true; actor: string } | ActionOutcome> {
  const access = await requireStaffAccess(permission);
  if (!access.ok) return { ok: false, message: access.message };
  return { ok: true, actor: `${access.staff.name} (${access.staff.role})` };
}

export async function updateOrderStatusAction(
  orderId: string,
  status: AdminOrderStatus,
  snapshot?: AdminOrder,
): Promise<ActionOutcome> {
  const auth = await authorize("orders:write");
  if (!("actor" in auth)) return auth;
  try {
    if (isLiveSupabaseDbEnabled()) {
      await supabaseLive.updateOrderStatus(orderId, status, auth.actor);
    } else {
      operationsStore.updateOrderStatus(orderId, status, auth.actor, snapshot);
    }
    revalidateAll(orderId);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not update order status." };
  }
}

export async function cancelOrderAction(orderId: string, reason: string): Promise<ActionOutcome> {
  const auth = await authorize("orders:cancel");
  if (!("actor" in auth)) return auth;
  try {
    if (isLiveSupabaseDbEnabled()) {
      await supabaseLive.updateOrderStatus(orderId, "cancelled", auth.actor, reason);
    } else {
      operationsStore.cancelOrder(orderId, reason, auth.actor);
    }
    revalidateAll(orderId);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not cancel order." };
  }
}

export async function updateTicketStatusAction(
  ticketId: string,
  status: KotStatus,
  snapshot?: KotTicket,
): Promise<ActionOutcome> {
  const auth = await authorize("kitchen:write");
  if (!("actor" in auth)) return auth;
  try {
    const orderId = ticketId.startsWith("kot_") ? ticketId.slice(4) : ticketId;
    if (isLiveSupabaseDbEnabled()) {
      await supabaseLive.updateOrderStatus(orderId, status, auth.actor);
    } else {
      operationsStore.updateTicketStatus(ticketId, status, snapshot);
    }
    revalidateAll(orderId);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not update kitchen ticket." };
  }
}

export async function setTicketItemReadyAction(ticketId: string, itemId: string, ready: boolean): Promise<ActionOutcome> {
  const auth = await authorize("kitchen:write");
  if (!("actor" in auth)) return auth;
  try {
    if (!isLiveSupabaseDbEnabled()) {
      operationsStore.setTicketItemReady(ticketId, itemId, ready);
    }
    revalidatePath("/admin/kitchen");
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not update ticket item." };
  }
}

export async function recordPaymentAction(input: RecordPaymentInput): Promise<ActionOutcome> {
  const auth = await authorize("payments:record");
  if (!("actor" in auth)) return auth;
  try {
    if (isLiveSupabaseDbEnabled()) {
      const table = tableStore.listAdminTables(demoRestaurant.slug).find((t) => t.id === input.tableId);
      if (!table) return { ok: false, message: "Table not found." };
      await supabaseLive.recordPayment(input, table.label);
    } else {
      operationsStore.recordPayment(input);
    }
    for (const orderId of input.orderIds) revalidateAll(orderId);
    if (input.orderIds.length === 0) revalidateAll();
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not record payment." };
  }
}

export async function updateOrderIssueAction(
  issueId: string,
  status: OrderIssueStatus,
  resolutionNote?: string,
  snapshot?: OrderIssue,
): Promise<ActionOutcome> {
  const auth = await authorize("orders:write");
  if (!("actor" in auth)) return auth;
  try {
    if (isLiveSupabaseDbEnabled()) {
      const updated = await supabaseLive.updateIssue({
        issueId,
        status,
        resolutionNote,
        by: auth.actor,
      });
      revalidateAll(updated.orderId);
    } else {
      const updated = operationsStore.updateOrderIssue({
        issueId,
        status,
        resolutionNote,
        by: auth.actor,
        snapshot,
      });
      revalidateAll(updated.orderId);
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not update issue." };
  }
}
