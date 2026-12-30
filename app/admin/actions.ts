"use server";

import { revalidatePath } from "next/cache";
import type { ActionOutcome } from "@/lib/admin/handlers";
import type { AdminOrderStatus, KotStatus, RecordPaymentInput } from "@/lib/admin/types";
import { demoRestaurant } from "@/lib/data/demo-data";
import { operationsStore } from "@/lib/data/operations-store";

function assertStaff(): ActionOutcome | null {
  if (process.env.VERCEL_ENV === "production") {
    return { ok: false, message: "Staff sign-in is required to modify live restaurant records." };
  }
  return null;
}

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

export async function updateOrderStatusAction(orderId: string, status: AdminOrderStatus): Promise<ActionOutcome> {
  const denied = assertStaff();
  if (denied) return denied;
  try {
    operationsStore.updateOrderStatus(orderId, status);
    revalidateAll(orderId);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not update order status." };
  }
}

export async function cancelOrderAction(orderId: string, reason: string): Promise<ActionOutcome> {
  const denied = assertStaff();
  if (denied) return denied;
  try {
    operationsStore.cancelOrder(orderId, reason);
    revalidateAll(orderId);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not cancel order." };
  }
}

export async function updateTicketStatusAction(ticketId: string, status: KotStatus): Promise<ActionOutcome> {
  const denied = assertStaff();
  if (denied) return denied;
  try {
    const ticket = operationsStore.updateTicketStatus(ticketId, status);
    const orderId = ticketId.startsWith("kot_") ? ticketId.slice(4) : undefined;
    revalidateAll(orderId);
    void ticket;
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not update kitchen ticket." };
  }
}

export async function setTicketItemReadyAction(ticketId: string, itemId: string, ready: boolean): Promise<ActionOutcome> {
  const denied = assertStaff();
  if (denied) return denied;
  try {
    operationsStore.setTicketItemReady(ticketId, itemId, ready);
    revalidatePath("/admin/kitchen");
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not update ticket item." };
  }
}

export async function recordPaymentAction(input: RecordPaymentInput): Promise<ActionOutcome> {
  const denied = assertStaff();
  if (denied) return denied;
  try {
    operationsStore.recordPayment(input);
    for (const orderId of input.orderIds) revalidateAll(orderId);
    if (input.orderIds.length === 0) revalidateAll();
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Could not record payment." };
  }
}
