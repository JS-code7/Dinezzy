import "server-only";

import { randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { billLines, computeBill } from "@/lib/admin/billing";
import type {
  AdminOrder,
  AdminOrderLine,
  AdminOrderStatus,
  AdminPaymentMethod,
  BillAdjustment,
  InvoiceRecord,
  KotStatus,
  KotTicket,
  RecordPaymentInput,
} from "@/lib/admin/types";
import type { Order, OrderIssue, OrderIssueCategory, OrderIssueStatus, OrderStatus, TableSession } from "@/lib/types";
import { demoRestaurant, sampleOrder } from "./demo-data";

/**
 * Live Supabase PostgreSQL persistence adapter for Dinezzy.
 * Uses the project's public URL + publishable key (never a service-role key).
 * Automatically prefers NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY
 * environment variables whenever provided.
 */
const DEFAULT_SUPABASE_URL = "https://eabuffbyrrurrtclgxuw.supabase.co";
const DEFAULT_PUBLISHABLE_KEY = "sb_publishable_JHWtLIDaEekixuDhYS5U0Q_FE9YcAbW";

const FLOW: AdminOrderStatus[] = ["new", "accepted", "preparing", "ready", "served", "completed"];

let client: SupabaseClient | null = null;
function db(): SupabaseClient {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_SUPABASE_URL;
    const key =
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      DEFAULT_PUBLISHABLE_KEY;
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}

export function isLiveSupabaseDbEnabled(): boolean {
  return process.env.DINEZZY_DISABLE_SUPABASE_LIVE !== "1";
}

interface OrderRow {
  id: string;
  order_number: string;
  kot_number: string;
  table_label: string;
  customer_name: string;
  lines: AdminOrderLine[];
  subtotal: number;
  taxes: { id: string; label: string; amount: number }[];
  total: number;
  status: AdminOrderStatus;
  payment_status: AdminOrder["paymentStatus"];
  payment_method: AdminPaymentMethod;
  history: { status: AdminOrderStatus; at: string; by?: string }[];
  note: string | null;
  created_at: string;
  updated_at: string;
}

interface IssueRow {
  id: string;
  order_id: string;
  order_number: string;
  table_label: string;
  customer_name: string;
  category: OrderIssueCategory;
  message: string;
  status: OrderIssueStatus;
  resolution_note: string | null;
  resolved_by: string | null;
  created_at: string;
  updated_at: string;
}

interface InvoiceRow {
  id: string;
  invoice_number: string;
  table_label: string;
  total: number;
  payment_method: AdminPaymentMethod;
  status: InvoiceRecord["status"];
  issued_at: string;
}

function rowToAdminOrder(row: OrderRow): AdminOrder {
  return {
    id: row.id,
    orderNumber: row.order_number,
    kotNumber: row.kot_number,
    tableLabel: row.table_label,
    customerName: row.customer_name,
    lines: Array.isArray(row.lines) ? row.lines : [],
    subtotal: Number(row.subtotal),
    taxes: Array.isArray(row.taxes) ? row.taxes : [],
    total: Number(row.total),
    status: row.status,
    paymentStatus: row.payment_status,
    paymentMethod: row.payment_method,
    createdAt: row.created_at,
    history: Array.isArray(row.history) ? row.history : [],
    note: row.note ?? undefined,
  };
}

function toCustomerStatus(status: AdminOrderStatus): OrderStatus {
  switch (status) {
    case "accepted":
      return "accepted";
    case "preparing":
      return "preparing";
    case "ready":
      return "ready";
    case "served":
    case "completed":
      return "served";
    default:
      return "received";
  }
}

function rowToCustomerOrder(row: OrderRow, slug: string): Order {
  const seen = new Set<OrderStatus>();
  const history = (Array.isArray(row.history) ? row.history : [])
    .map((h) => ({ status: toCustomerStatus(h.status), at: h.at }))
    .filter((h) => {
      if (seen.has(h.status)) return false;
      seen.add(h.status);
      return true;
    });
  return {
    id: row.id,
    orderNumber: row.order_number,
    restaurantSlug: slug,
    tableLabel: row.table_label,
    customerName: row.customer_name,
    lines: (Array.isArray(row.lines) ? row.lines : []).map((l) => ({
      dishId: l.dishId,
      name: l.name,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      selectionLabels: l.modifiers,
      instructions: l.instructions,
    })),
    subtotal: Number(row.subtotal),
    taxes: Array.isArray(row.taxes) ? row.taxes : [],
    total: Number(row.total),
    paymentMethod:
      row.payment_method === "upi"
        ? "upi"
        : row.payment_method === "cash"
          ? "cash"
          : "pay-at-counter",
    paymentStatus:
      row.payment_status === "paid"
        ? "paid"
        : row.payment_status === "pending-verification"
          ? "pending-verification"
          : "unpaid",
    status: toCustomerStatus(row.status),
    history: history.length ? history : [{ status: "received", at: row.created_at }],
    estimatedPrepMinutes: 18,
    createdAt: row.created_at,
    isSample: true,
  };
}

function adminOrderToKotTicket(o: AdminOrder): KotTicket {
  const status: KotStatus =
    o.status === "accepted"
      ? "accepted"
      : o.status === "preparing"
        ? "preparing"
        : o.status === "ready"
          ? "ready"
          : o.status === "served" || o.status === "completed"
            ? "served"
            : "new";

  return {
    id: `kot_${o.id}`,
    kotNumber: o.kotNumber,
    orderNumber: o.orderNumber,
    tableLabel: o.tableLabel,
    createdAt: o.createdAt,
    status,
    priority: "normal",
    targetMinutes: 20,
    instructions: o.note,
    items: o.lines.map((l) => ({
      id: l.id,
      name: l.name,
      quantity: l.quantity,
      modifiers: l.modifiers,
      note: l.instructions,
      ready: status === "ready" || status === "served",
    })),
  };
}

function rowToIssue(row: IssueRow): OrderIssue {
  return {
    id: row.id,
    orderId: row.order_id,
    orderNumber: row.order_number,
    tableLabel: row.table_label,
    customerName: row.customer_name,
    category: row.category,
    message: row.message,
    status: row.status,
    resolutionNote: row.resolution_note ?? undefined,
    resolvedBy: row.resolved_by ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToInvoice(row: InvoiceRow): InvoiceRecord {
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    tableLabel: row.table_label,
    total: Number(row.total),
    paymentMethod: row.payment_method,
    status: row.status,
    issuedAt: row.issued_at,
  };
}

async function nextSeq(name: "order_seq" | "kot_seq" | "invoice_seq"): Promise<number> {
  const { data } = await db().rpc("dinezzy_next_seq", { p_name: name });
  if (typeof data === "number" && data > 0) return data;
  return 2000 + Math.floor(Math.random() * 7000);
}

export const supabaseLive = {
  async listOrders(): Promise<AdminOrder[]> {
    const { data, error } = await db()
      .from("dinezzy_live_orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error || !data) throw new Error(error?.message ?? "Failed to load orders from Supabase.");
    return (data as OrderRow[]).map(rowToAdminOrder);
  },

  async listKotTickets(): Promise<KotTicket[]> {
    const orders = await this.listOrders();
    return orders
      .filter((o) => o.status !== "cancelled" && o.status !== "completed")
      .map(adminOrderToKotTicket)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },

  async listInvoices(): Promise<InvoiceRecord[]> {
    const { data, error } = await db()
      .from("dinezzy_live_invoices")
      .select("*")
      .order("issued_at", { ascending: false })
      .limit(100);
    if (error || !data) throw new Error(error?.message ?? "Failed to load invoices from Supabase.");
    return (data as InvoiceRow[]).map(rowToInvoice);
  },

  async getCustomerOrder(slug: string, orderId: string): Promise<Order | null> {
    if (slug !== demoRestaurant.slug) return null;
    const { data } = await db()
      .from("dinezzy_live_orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();
    if (data) return rowToCustomerOrder(data as OrderRow, slug);
    if (orderId === sampleOrder.id) return sampleOrder;
    return null;
  },

  async createOrder(
    input: Omit<Order, "id" | "orderNumber" | "history" | "createdAt">,
    session: TableSession,
  ): Promise<Order> {
    const [ordSeq, kotSeq] = await Promise.all([nextSeq("order_seq"), nextSeq("kot_seq")]);
    const id = `ord_${randomBytes(6).toString("hex")}`;
    const orderNumber = `ORD-${ordSeq}`;
    const kotNumber = `KOT-${String(kotSeq).padStart(4, "0")}`;
    const at = new Date().toISOString();
    const lines: AdminOrderLine[] = input.lines.map((l, idx) => ({
      id: `l_${idx + 1}`,
      dishId: l.dishId,
      name: l.name,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      modifiers: l.selectionLabels,
      instructions: l.instructions,
    }));

    const row: OrderRow = {
      id,
      order_number: orderNumber,
      kot_number: kotNumber,
      table_label: session.tableLabel,
      customer_name: input.customerName || "Guest",
      lines,
      subtotal: input.subtotal,
      taxes: input.taxes,
      total: input.total,
      status: "new",
      payment_status: input.paymentStatus,
      payment_method: input.paymentMethod,
      history: [{ status: "new", at, by: "Guest · QR order" }],
      note: null,
      created_at: at,
      updated_at: at,
    };

    const { error } = await db().from("dinezzy_live_orders").insert(row);
    if (error) throw new Error(error.message);
    return rowToCustomerOrder(row, demoRestaurant.slug);
  },

  async updateOrderStatus(
    orderId: string,
    status: AdminOrderStatus,
    by = "Staff",
    reason?: string,
  ): Promise<AdminOrder> {
    const { data: existing, error: fetchErr } = await db()
      .from("dinezzy_live_orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();
    if (fetchErr || !existing) {
      throw new Error(fetchErr?.message ?? "Order not found in Supabase.");
    }
    const row = existing as OrderRow;
    const at = new Date().toISOString();
    const nextHistory = [...(Array.isArray(row.history) ? row.history : []), { status, at, by }];
    const note = status === "cancelled" && reason ? `Cancelled: ${reason}` : row.note;

    const { data: updated, error: updErr } = await db()
      .from("dinezzy_live_orders")
      .update({ status, history: nextHistory, note, updated_at: at })
      .eq("id", orderId)
      .select("*")
      .single();
    if (updErr || !updated) throw new Error(updErr?.message ?? "Failed to update order status.");
    return rowToAdminOrder(updated as OrderRow);
  },

  async listIssues(orderId?: string): Promise<OrderIssue[]> {
    let q = db().from("dinezzy_live_order_issues").select("*").order("created_at", { ascending: false }).limit(100);
    if (orderId) q = q.eq("order_id", orderId);
    const { data, error } = await q;
    if (error || !data) throw new Error(error?.message ?? "Failed to load issues from Supabase.");
    return (data as IssueRow[]).map(rowToIssue);
  },

  async reportIssue(input: { orderId: string; category: OrderIssueCategory; message: string }): Promise<OrderIssue> {
    const { data: orderData } = await db()
      .from("dinezzy_live_orders")
      .select("id, order_number, table_label, customer_name")
      .eq("id", input.orderId)
      .maybeSingle();
    const isSample = input.orderId === sampleOrder.id;
    if (!orderData && !isSample) throw new Error("Order not found.");

    const at = new Date().toISOString();
    const row: IssueRow = {
      id: `iss_${randomBytes(5).toString("hex")}`,
      order_id: (orderData?.id as string) ?? sampleOrder.id,
      order_number: (orderData?.order_number as string) ?? sampleOrder.orderNumber,
      table_label: (orderData?.table_label as string) ?? sampleOrder.tableLabel,
      customer_name: (orderData?.customer_name as string) ?? sampleOrder.customerName,
      category: input.category,
      message: input.message.trim(),
      status: "open",
      resolution_note: null,
      resolved_by: null,
      created_at: at,
      updated_at: at,
    };

    const { error } = await db().from("dinezzy_live_order_issues").insert(row);
    if (error) throw new Error(error.message);
    return rowToIssue(row);
  },

  async updateIssue(input: {
    issueId: string;
    status: OrderIssueStatus;
    resolutionNote?: string;
    by?: string;
  }): Promise<OrderIssue> {
    const patch: Record<string, unknown> = {
      status: input.status,
      updated_at: new Date().toISOString(),
    };
    if (typeof input.resolutionNote === "string" && input.resolutionNote.trim().length > 0) {
      patch.resolution_note = input.resolutionNote.trim().slice(0, 400);
    }
    if (input.by) patch.resolved_by = input.by;

    const { data, error } = await db()
      .from("dinezzy_live_order_issues")
      .update(patch)
      .eq("id", input.issueId)
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Failed to update issue.");
    return rowToIssue(data as IssueRow);
  },

  async recordPayment(input: RecordPaymentInput, tableLabel: string): Promise<{ invoice: InvoiceRecord; total: number }> {
    const { data: orderRows, error: ordErr } = await db()
      .from("dinezzy_live_orders")
      .select("*")
      .in("id", input.orderIds)
      .eq("table_label", tableLabel)
      .neq("payment_status", "paid")
      .neq("status", "cancelled");
    if (ordErr) throw new Error(ordErr.message);

    const included = ((orderRows ?? []) as OrderRow[]).map(rowToAdminOrder);
    if (included.length === 0) {
      throw new Error("No unpaid orders selected (already settled or invalid).");
    }

    const lines = billLines(included);
    const charges: BillAdjustment[] = (input.additionalCharges ?? []).filter((c) => c.amount > 0);
    const totals = computeBill(lines, demoRestaurant.taxes, Math.max(0, input.discount || 0), charges);
    const at = new Date().toISOString();

    for (const order of included) {
      const nextStatus: AdminOrderStatus =
        order.status !== "completed" && FLOW.indexOf(order.status) >= FLOW.indexOf("served")
          ? "completed"
          : order.status;
      const nextHistory = [
        ...order.history,
        { status: nextStatus, at, by: nextStatus === "completed" ? "Cashier" : "Cashier (paid)" },
      ];
      await db()
        .from("dinezzy_live_orders")
        .update({
          payment_status: "paid",
          payment_method: input.method,
          status: nextStatus,
          history: nextHistory,
          updated_at: at,
        })
        .eq("id", order.id);
    }

    const invSeq = await nextSeq("invoice_seq");
    const invRow: InvoiceRow = {
      id: `inv_${randomBytes(5).toString("hex")}`,
      invoice_number: `INV-2026-${String(invSeq).padStart(4, "0")}`,
      table_label: tableLabel,
      total: totals.total,
      payment_method: input.method,
      status: "paid",
      issued_at: at,
    };
    const { error: invErr } = await db().from("dinezzy_live_invoices").insert(invRow);
    if (invErr) throw new Error(invErr.message);

    return { invoice: rowToInvoice(invRow), total: totals.total };
  },
};
