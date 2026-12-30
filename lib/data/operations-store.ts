import "server-only";

import { randomBytes } from "node:crypto";
import { computeBill, billLines } from "@/lib/admin/billing";
import { sampleIngredients } from "@/lib/admin/fixtures/ingredients";
import { getOverview as getFixtureOverview, sampleInvoices, sampleNotifications, type OverviewData } from "@/lib/admin/fixtures/insights";
import { SAMPLE_NOW, sampleKotTickets, sampleOrders } from "@/lib/admin/fixtures/operations";
import { isLowStock } from "@/lib/admin/stock";
import type {
  AdminNotification,
  AdminOrder,
  AdminOrderLine,
  AdminOrderStatus,
  AdminPaymentMethod,
  BillAdjustment,
  DateRangeKey,
  InvoiceRecord,
  KotStatus,
  KotTicket,
  PopularDish,
  RecordPaymentInput,
  SeriesPoint,
} from "@/lib/admin/types";
import type { Order, OrderIssue, OrderIssueCategory, OrderIssueStatus, OrderStatus, TableSession } from "@/lib/types";
import { demoMenu, demoRestaurant, sampleOrder } from "./demo-data";
import { tableStore } from "./table-store";

/**
 * Single process-wide live operations store shared by:
 *   - Customer checkout / order confirmation / live tracking
 *   - Admin Overview, Orders, Kitchen (KDS), Tables, Billing, Reports & Notifications
 *
 * Used when MENU_DATA_SOURCE is unset or "demo" (or Supabase is not configured).
 * For persistent PostgreSQL / Auth / Realtime, set MENU_DATA_SOURCE="backend"
 * with Supabase credentials in .env.local.
 */

interface OperationsState {
  orders: AdminOrder[];
  tickets: KotTicket[];
  invoices: InvoiceRecord[];
  notifications: AdminNotification[];
  issues: OrderIssue[];
  nextOrderSeq: number;
  nextKotSeq: number;
  nextInvoiceSeq: number;
}

const FLOW: AdminOrderStatus[] = ["new", "accepted", "preparing", "ready", "served", "completed"];

function seed(): OperationsState {
  const offset = Date.now() - new Date(SAMPLE_NOW).getTime();
  const shift = (iso: string) => new Date(new Date(iso).getTime() + offset).toISOString();

  const orders: AdminOrder[] = sampleOrders.map((o) => ({
    ...structuredClone(o),
    createdAt: shift(o.createdAt),
    history: o.history.map((h) => ({ ...h, at: shift(h.at) })),
  }));

  const tickets: KotTicket[] = sampleKotTickets.map((t) => ({
    ...structuredClone(t),
    createdAt: shift(t.createdAt),
  }));

  const invoices: InvoiceRecord[] = sampleInvoices.map((inv) => ({
    ...structuredClone(inv),
    issuedAt: shift(inv.issuedAt),
  }));

  const notifications: AdminNotification[] = sampleNotifications.map((n) => ({
    ...structuredClone(n),
    at: shift(n.at),
  }));

  return {
    orders,
    tickets,
    invoices,
    notifications,
    issues: [],
    nextOrderSeq: 1049,
    nextKotSeq: 232,
    nextInvoiceSeq: 415,
  };
}

const globalOps = globalThis as unknown as { __mynuOperationsStore?: OperationsState };
const state = (globalOps.__mynuOperationsStore ??= seed());
if (!Array.isArray(state.issues)) state.issues = [];

const nowIso = () => new Date().toISOString();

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

function toKotStatus(status: AdminOrderStatus): KotStatus | null {
  switch (status) {
    case "new":
      return "new";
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
      return null;
  }
}

function toCustomerOrder(order: AdminOrder, slug: string): Order {
  const seen = new Set<OrderStatus>();
  const history = order.history
    .map((h) => ({ status: toCustomerStatus(h.status), at: h.at }))
    .filter((h) => {
      if (seen.has(h.status)) return false;
      seen.add(h.status);
      return true;
    });

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    restaurantSlug: slug,
    tableLabel: order.tableLabel,
    customerName: order.customerName ?? "Guest",
    lines: order.lines.map((l) => ({
      dishId: l.dishId,
      name: l.name,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      selectionLabels: l.modifiers,
      instructions: l.instructions,
    })),
    subtotal: order.subtotal,
    taxes: order.taxes,
    total: order.total,
    paymentMethod:
      order.paymentMethod === "upi"
        ? "upi"
        : order.paymentMethod === "cash"
          ? "cash"
          : "pay-at-counter",
    paymentStatus:
      order.paymentStatus === "paid"
        ? "paid"
        : order.paymentStatus === "pending-verification"
          ? "pending-verification"
          : "unpaid",
    status: toCustomerStatus(order.status),
    history: history.length ? history : [{ status: "received", at: order.createdAt }],
    estimatedPrepMinutes: 18,
    createdAt: order.createdAt,
    isSample: true,
  };
}

function openBillForTable(tableLabel: string): number {
  return state.orders
    .filter((o) => o.tableLabel === tableLabel && o.paymentStatus !== "paid" && o.status !== "cancelled")
    .reduce((sum, o) => sum + o.total, 0);
}

function prependNotification(n: Omit<AdminNotification, "id" | "at" | "read">) {
  state.notifications.unshift({
    ...n,
    id: `ntf_${randomBytes(4).toString("hex")}`,
    at: nowIso(),
    read: false,
  });
  if (state.notifications.length > 40) state.notifications.length = 40;
}

const istHour = (iso: string) =>
  Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date(iso)));

export const operationsStore = {
  listOrders(): AdminOrder[] {
    return structuredClone(state.orders).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  listKotTickets(): KotTicket[] {
    return structuredClone(state.tickets).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },

  listInvoices(): InvoiceRecord[] {
    return structuredClone(state.invoices).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  },

  listNotifications(): AdminNotification[] {
    return structuredClone(state.notifications);
  },

  listIssues(): OrderIssue[] {
    return structuredClone(state.issues).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  listIssuesForOrder(orderId: string): OrderIssue[] {
    return structuredClone(state.issues.filter((i) => i.orderId === orderId)).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  },

  reportOrderIssue(input: { orderId: string; category: OrderIssueCategory; message: string }): OrderIssue {
    const order = state.orders.find((o) => o.id === input.orderId);
    const isSample = input.orderId === sampleOrder.id;
    if (!order && !isSample) throw new Error("Order not found.");
    const at = nowIso();
    const issue: OrderIssue = {
      id: `iss_${randomBytes(5).toString("hex")}`,
      orderId: order?.id ?? sampleOrder.id,
      orderNumber: order?.orderNumber ?? sampleOrder.orderNumber,
      tableLabel: order?.tableLabel ?? sampleOrder.tableLabel,
      customerName: order?.customerName ?? sampleOrder.customerName,
      category: input.category,
      message: input.message.trim(),
      status: "open",
      createdAt: at,
      updatedAt: at,
    };
    state.issues.unshift(issue);
    prependNotification({
      kind: "order",
      title: `Issue reported · ${issue.orderNumber}`,
      body: `Table ${issue.tableLabel} · ${input.category.replace("-", " ")}: ${issue.message.slice(0, 70)}`,
      href: `/admin/orders?order=${issue.orderId}`,
    });
    return structuredClone(issue);
  },

  updateOrderIssue(input: {
    issueId: string;
    status: OrderIssueStatus;
    resolutionNote?: string;
    by?: string;
    snapshot?: OrderIssue;
  }): OrderIssue {
    let issue = state.issues.find((i) => i.id === input.issueId);
    if (!issue && input.snapshot) {
      issue = structuredClone(input.snapshot);
      state.issues.unshift(issue);
    }
    if (!issue) throw new Error("Issue not found.");
    issue.status = input.status;
    if (typeof input.resolutionNote === "string" && input.resolutionNote.trim().length > 0) {
      issue.resolutionNote = input.resolutionNote.trim().slice(0, 400);
    }
    if (input.by) issue.resolvedBy = input.by;
    issue.updatedAt = nowIso();
    return structuredClone(issue);
  },

  getAdminOrder(orderId: string): AdminOrder | null {
    const found = state.orders.find((o) => o.id === orderId);
    return found ? structuredClone(found) : null;
  },

  getCustomerOrder(slug: string, orderId: string): Order | null {
    const found = state.orders.find((o) => o.id === orderId);
    if (found && slug === demoRestaurant.slug) {
      return toCustomerOrder(found, slug);
    }
    if (slug === sampleOrder.restaurantSlug && orderId === sampleOrder.id) {
      return sampleOrder;
    }
    return null;
  },

  createOrderFromCustomer(
    input: Omit<Order, "id" | "orderNumber" | "history" | "createdAt">,
    session: TableSession,
  ): string {
    const at = nowIso();
    const id = `ord_${randomBytes(6).toString("hex")}`;
    const orderNumber = `ORD-${state.nextOrderSeq++}`;
    const kotNumber = `KOT-${String(state.nextKotSeq++).padStart(4, "0")}`;

    const lines: AdminOrderLine[] = input.lines.map((l, idx) => ({
      id: `l_${idx + 1}`,
      dishId: l.dishId,
      name: l.name,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      modifiers: l.selectionLabels,
      instructions: l.instructions,
    }));

    const adminOrder: AdminOrder = {
      id,
      orderNumber,
      kotNumber,
      tableLabel: session.tableLabel,
      customerName: input.customerName || "Guest",
      lines,
      subtotal: input.subtotal,
      taxes: input.taxes,
      total: input.total,
      status: "new",
      paymentStatus: input.paymentStatus,
      paymentMethod: input.paymentMethod,
      createdAt: at,
      history: [{ status: "new", at, by: "Guest · QR order" }],
    };

    const ticket: KotTicket = {
      id: `kot_${id}`,
      kotNumber,
      orderNumber,
      tableLabel: session.tableLabel,
      createdAt: at,
      status: "new",
      priority: "normal",
      targetMinutes: 20,
      items: lines.map((l) => ({
        id: l.id,
        name: l.name,
        quantity: l.quantity,
        modifiers: l.modifiers,
        note: l.instructions,
        ready: false,
      })),
    };

    state.orders.unshift(adminOrder);
    state.tickets.push(ticket);

    // Sync active table session & bill amount
    tableStore.attachOrder(session.token, id, openBillForTable(session.tableLabel), input.customerName);

    const itemCount = lines.reduce((sum, l) => sum + l.quantity, 0);
    prependNotification({
      kind: "order",
      title: `New order ${orderNumber}`,
      body: `Table ${session.tableLabel} · ${itemCount} ${itemCount === 1 ? "item" : "items"} · ${input.customerName || "Guest"}`,
      href: `/admin/orders?order=${id}`,
    });

    return id;
  },

  updateOrderStatus(
    orderId: string,
    status: AdminOrderStatus,
    by = "Staff",
    snapshot?: AdminOrder,
  ): AdminOrder {
    let order = state.orders.find((o) => o.id === orderId);
    if (!order && snapshot) {
      order = structuredClone(snapshot);
      state.orders.unshift(order);
      if (status !== "cancelled" && !state.tickets.some((t) => t.id === `kot_${orderId}`)) {
        const mappedInitial = toKotStatus(order.status) ?? "new";
        state.tickets.push({
          id: `kot_${order.id}`,
          kotNumber: order.kotNumber,
          orderNumber: order.orderNumber,
          tableLabel: order.tableLabel,
          createdAt: order.createdAt,
          status: mappedInitial,
          priority: "normal",
          targetMinutes: 20,
          items: order.lines.map((l) => ({
            id: l.id,
            name: l.name,
            quantity: l.quantity,
            modifiers: l.modifiers,
            note: l.instructions,
            ready: mappedInitial === "ready" || mappedInitial === "served",
          })),
        });
      }
    }
    if (!order) throw new Error("Order not found.");

    const at = nowIso();
    order.status = status;
    order.history.push({ status, at, by });

    const ticket = state.tickets.find((t) => t.id === `kot_${orderId}` || t.orderNumber === order.orderNumber);
    const mappedKot = toKotStatus(status);
    if (ticket && mappedKot) {
      ticket.status = mappedKot;
      if (mappedKot === "ready" || mappedKot === "served") {
        ticket.items.forEach((i) => {
          i.ready = true;
        });
      }
    }

    if (status === "cancelled") {
      state.tickets = state.tickets.filter((t) => t.id !== `kot_${orderId}` && t.orderNumber !== order.orderNumber);
      tableStore.setBillAmountByLabel(order.tableLabel, openBillForTable(order.tableLabel));
    }

    return structuredClone(order);
  },

  cancelOrder(orderId: string, reason: string, by = "Staff"): AdminOrder {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) throw new Error("Order not found.");
    order.note = reason ? `Cancelled: ${reason}` : "Cancelled by staff";
    return this.updateOrderStatus(orderId, "cancelled", by);
  },

  updateTicketStatus(ticketId: string, status: KotStatus, snapshot?: KotTicket): KotTicket {
    let ticket = state.tickets.find((t) => t.id === ticketId);
    if (!ticket && snapshot) {
      ticket = structuredClone(snapshot);
      state.tickets.push(ticket);
    }
    if (!ticket) throw new Error("KOT ticket not found.");

    ticket.status = status;
    if (status === "ready" || status === "served") {
      ticket.items.forEach((i) => {
        i.ready = true;
      });
    }

    const order = state.orders.find((o) => `kot_${o.id}` === ticketId || o.orderNumber === ticket.orderNumber);
    if (order) {
      const targetOrderStatus: AdminOrderStatus = status;
      order.status = targetOrderStatus;
      order.history.push({ status: targetOrderStatus, at: nowIso(), by: "Kitchen" });
      prependNotification({
        kind: "kitchen",
        title: `${ticket.kotNumber} marked ${status}`,
        body: `Table ${ticket.tableLabel} · ${order.orderNumber}`,
        href: `/admin/kitchen`,
      });
    }

    return structuredClone(ticket);
  },

  setTicketItemReady(ticketId: string, itemId: string, ready: boolean): KotTicket {
    const ticket = state.tickets.find((t) => t.id === ticketId);
    if (!ticket) throw new Error("KOT ticket not found.");
    const item = ticket.items.find((i) => i.id === itemId);
    if (!item) throw new Error("KOT item not found.");
    item.ready = ready;
    return structuredClone(ticket);
  },

  recordPayment(input: RecordPaymentInput): { invoice: InvoiceRecord; total: number } {
    const table = tableStore.listAdminTables(demoRestaurant.slug).find((t) => t.id === input.tableId);
    if (!table) throw new Error("Table not found.");

    const included = state.orders.filter(
      (o) =>
        input.orderIds.includes(o.id) &&
        o.tableLabel === table.label &&
        o.paymentStatus !== "paid" &&
        o.status !== "cancelled",
    );
    if (included.length === 0) {
      throw new Error("No unpaid orders selected (already settled or invalid).");
    }

    const lines = billLines(included);
    const charges: BillAdjustment[] = (input.additionalCharges ?? []).filter((c) => c.amount > 0);
    const totals = computeBill(lines, demoRestaurant.taxes, Math.max(0, input.discount || 0), charges);

    const method: AdminPaymentMethod = input.method;
    const at = nowIso();
    for (const order of included) {
      order.paymentStatus = "paid";
      order.paymentMethod = method;
      if (order.status !== "completed" && FLOW.indexOf(order.status) >= FLOW.indexOf("served")) {
        order.status = "completed";
        order.history.push({ status: "completed", at, by: "Cashier" });
      } else if (order.status === "new" || order.status === "accepted" || order.status === "preparing" || order.status === "ready") {
        // Keep kitchen status independent of payment status!
        order.history.push({ status: order.status, at, by: "Cashier (paid)" });
      }
    }

    const invoice: InvoiceRecord = {
      id: `inv_${randomBytes(5).toString("hex")}`,
      invoiceNumber: `INV-2026-${String(state.nextInvoiceSeq++).padStart(4, "0")}`,
      tableLabel: table.label,
      issuedAt: at,
      total: totals.total,
      paymentMethod: method,
      status: "paid",
    };
    state.invoices.unshift(invoice);

    tableStore.setBillAmountByLabel(table.label, openBillForTable(table.label));
    prependNotification({
      kind: "payment",
      title: `Payment received · ${invoice.invoiceNumber}`,
      body: `Table ${table.label} · ${method.toUpperCase()}`,
      href: "/admin/billing",
    });

    return { invoice: structuredClone(invoice), total: totals.total };
  },

  getOverview(range: DateRangeKey): OverviewData {
    const tables = tableStore.listAdminTables(demoRestaurant.slug);
    const liveOrders = state.orders.filter((o) => o.status !== "cancelled");
    const pending = state.orders.filter((o) => ["new", "accepted", "preparing", "ready"].includes(o.status)).length;
    const base = {
      pendingOrders: pending,
      availableTables: tables.filter((t) => t.status === "available").length,
      occupiedTables: tables.filter((t) => t.status === "occupied").length,
      lowStockItems: sampleIngredients.filter(isLowStock).length,
    };

    if (range !== "today") {
      const fixture = getFixtureOverview(range);
      return { ...fixture, metrics: { ...fixture.metrics, ...base } };
    }

    const hoursSet = new Set<number>([10, 11, 12, 13, ...liveOrders.map((o) => istHour(o.createdAt))]);
    const hours = [...hoursSet].sort((a, b) => a - b);
    const revenue: SeriesPoint[] = hours.map((h) => ({
      label: `${h}:00`,
      value: liveOrders.filter((o) => istHour(o.createdAt) === h).reduce((s, o) => s + o.total, 0),
    }));
    const orders: SeriesPoint[] = hours.map((h) => ({
      label: `${h}:00`,
      value: liveOrders.filter((o) => istHour(o.createdAt) === h).length,
    }));

    const counts = new Map<string, number>();
    for (const o of liveOrders) {
      for (const l of o.lines) counts.set(l.dishId, (counts.get(l.dishId) ?? 0) + l.quantity);
    }
    const popularDishes: PopularDish[] = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 5)
      .flatMap(([dishId, count]) => {
        const dish = demoMenu.dishes.find((d) => d.id === dishId);
        return dish ? [{ dishId, name: dish.name, orders: count, revenue: count * dish.price, imageUrl: dish.imageUrl }] : [];
      });

    return {
      rangeLabel: "Today so far",
      metrics: {
        ...base,
        revenue: liveOrders.reduce((sum, o) => sum + o.total, 0),
        revenueChangePercent: 0,
        totalOrders: liveOrders.length,
        completedOrders: state.orders.filter((o) => o.status === "completed").length,
      },
      revenue,
      orders,
      popularDishes,
    };
  },
};
