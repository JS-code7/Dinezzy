"use client";

import type { AdminOrder, AdminOrderStatus, KotStatus, KotTicket } from "@/lib/admin/types";
import type { Order, OrderIssue, OrderStatus } from "@/lib/types";

const CHANNEL_NAME = "dinezzy-live-orders-v1";
const ORDERS_KEY = "dinezzy:live-placed-orders:v1";
const STATUS_KEY = "dinezzy:live-order-statuses:v1";
const ISSUES_KEY = "dinezzy:live-order-issues:v1";

export interface LiveStatusEvent {
  orderId: string;
  orderNumber?: string;
  adminStatus: AdminOrderStatus;
  customerStatus: OrderStatus;
  at: string;
  by?: string;
}

type BusMessage =
  | { kind: "placed"; order: Order }
  | { kind: "status"; event: LiveStatusEvent }
  | { kind: "issue"; issue: OrderIssue };

const ADMIN_RANK: Record<AdminOrderStatus, number> = {
  new: 0,
  accepted: 1,
  preparing: 2,
  ready: 3,
  served: 4,
  completed: 5,
  cancelled: 6,
};

export const CUSTOMER_RANK: Record<OrderStatus, number> = {
  received: 0,
  accepted: 1,
  preparing: 2,
  ready: 3,
  served: 4,
};

export function adminToCustomerStatus(status: AdminOrderStatus): OrderStatus {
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

export function kotToAdminStatus(status: KotStatus): AdminOrderStatus {
  return status;
}

export function orderToAdminOrder(order: Order): AdminOrder {
  const kotSuffix = order.orderNumber.replace(/\D/g, "") || order.id.slice(-4);
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    kotNumber: `KOT-${kotSuffix.slice(-4).padStart(4, "0")}`,
    tableLabel: order.tableLabel,
    customerName: order.customerName,
    lines: order.lines.map((l, i) => ({
      id: `l_${i + 1}`,
      dishId: l.dishId,
      name: l.name,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      modifiers: l.selectionLabels,
      instructions: l.instructions,
    })),
    subtotal: order.subtotal,
    taxes: order.taxes,
    total: order.total,
    status:
      order.status === "accepted"
        ? "accepted"
        : order.status === "preparing"
          ? "preparing"
          : order.status === "ready"
            ? "ready"
            : order.status === "served"
              ? "served"
              : "new",
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    createdAt: order.createdAt,
    history: order.history.map((h) => ({
      status: h.status === "received" ? "new" : h.status,
      at: h.at,
      by: h.status === "received" ? "Guest · QR order" : "Staff",
    })),
  };
}

export function orderToKotTicket(order: AdminOrder): KotTicket {
  const kotStatus: KotStatus =
    order.status === "accepted"
      ? "accepted"
      : order.status === "preparing"
        ? "preparing"
        : order.status === "ready"
          ? "ready"
          : order.status === "served" || order.status === "completed"
            ? "served"
            : "new";

  return {
    id: `kot_${order.id}`,
    kotNumber: order.kotNumber,
    orderNumber: order.orderNumber,
    tableLabel: order.tableLabel,
    createdAt: order.createdAt,
    status: kotStatus,
    priority: "normal",
    targetMinutes: 20,
    items: order.lines.map((l) => ({
      id: l.id,
      name: l.name,
      quantity: l.quantity,
      modifiers: l.modifiers,
      note: l.instructions,
      ready: kotStatus === "ready" || kotStatus === "served",
    })),
  };
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing or quota full; BroadcastChannel still notifies live tabs.
  }
}

function broadcast(msg: BusMessage) {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return;
  try {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage(msg);
    ch.close();
  } catch {
    // Ignore if unavailable.
  }
}

export function readLivePlacedOrders(): Order[] {
  return readJson<Order[]>(ORDERS_KEY, []);
}

export function readLiveStatusMap(): Record<string, LiveStatusEvent[]> {
  return readJson<Record<string, LiveStatusEvent[]>>(STATUS_KEY, {});
}

export function getLatestStatusForOrder(orderId: string): LiveStatusEvent | null {
  const list = readLiveStatusMap()[orderId];
  if (!list || list.length === 0) return null;
  return list[list.length - 1] ?? null;
}

export function publishPlacedOrder(order: Order) {
  const existing = readLivePlacedOrders().filter((o) => o.id !== order.id);
  const next = [order, ...existing].slice(0, 25);
  writeJson(ORDERS_KEY, next);
  broadcast({ kind: "placed", order });
}

export function publishOrderStatus(input: {
  orderId: string;
  orderNumber?: string;
  adminStatus: AdminOrderStatus;
  by?: string;
}): LiveStatusEvent {
  const event: LiveStatusEvent = {
    orderId: input.orderId,
    orderNumber: input.orderNumber,
    adminStatus: input.adminStatus,
    customerStatus: adminToCustomerStatus(input.adminStatus),
    at: new Date().toISOString(),
    by: input.by ?? "Staff",
  };
  const map = readLiveStatusMap();
  const existing = map[input.orderId] ?? [];
  const last = existing[existing.length - 1];
  if (!last || ADMIN_RANK[event.adminStatus] >= ADMIN_RANK[last.adminStatus]) {
    map[input.orderId] = [...existing, event].slice(-12);
    writeJson(STATUS_KEY, map);
  }
  broadcast({ kind: "status", event });
  return event;
}

export function mergeAdminOrdersWithLive(serverOrders: AdminOrder[]): AdminOrder[] {
  const byId = new Map<string, AdminOrder>();
  for (const o of serverOrders) byId.set(o.id, o);

  for (const placed of readLivePlacedOrders()) {
    if (!byId.has(placed.id)) {
      byId.set(placed.id, orderToAdminOrder(placed));
    }
  }

  const statusMap = readLiveStatusMap();
  for (const [id, events] of Object.entries(statusMap)) {
    const current = byId.get(id);
    if (!current || events.length === 0) continue;
    const latest = events[events.length - 1]!;
    if (ADMIN_RANK[latest.adminStatus] > ADMIN_RANK[current.status]) {
      byId.set(id, {
        ...current,
        status: latest.adminStatus,
        history: [
          ...current.history,
          ...events
            .filter((e) => ADMIN_RANK[e.adminStatus] > ADMIN_RANK[current.status])
            .map((e) => ({ status: e.adminStatus, at: e.at, by: e.by ?? "Staff" })),
        ],
      });
    }
  }

  return Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function mergeKotTicketsWithLive(serverTickets: KotTicket[]): KotTicket[] {
  const byId = new Map<string, KotTicket>();
  for (const t of serverTickets) byId.set(t.id, t);

  for (const placed of readLivePlacedOrders()) {
    const adm = orderToAdminOrder(placed);
    const ticketId = `kot_${adm.id}`;
    if (!byId.has(ticketId)) {
      byId.set(ticketId, orderToKotTicket(adm));
    }
  }

  const statusMap = readLiveStatusMap();
  for (const [orderId, events] of Object.entries(statusMap)) {
    const ticketId = `kot_${orderId}`;
    const current = byId.get(ticketId);
    if (!current || events.length === 0) continue;
    const latest = events[events.length - 1]!;
    if (latest.adminStatus === "cancelled") {
      byId.delete(ticketId);
      continue;
    }
    const nextKot: KotStatus =
      latest.adminStatus === "accepted"
        ? "accepted"
        : latest.adminStatus === "preparing"
          ? "preparing"
          : latest.adminStatus === "ready"
            ? "ready"
            : latest.adminStatus === "served" || latest.adminStatus === "completed"
              ? "served"
              : "new";
    if (ADMIN_RANK[nextKot] > ADMIN_RANK[current.status]) {
      byId.set(ticketId, {
        ...current,
        status: nextKot,
        items: nextKot === "ready" || nextKot === "served" ? current.items.map((i) => ({ ...i, ready: true })) : current.items,
      });
    }
  }

  return Array.from(byId.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function applyLiveEventsToCustomerOrder(order: Order): Order {
  const events = readLiveStatusMap()[order.id];
  if (!events || events.length === 0) return order;
  let nextStatus = order.status;
  const seen = new Set(order.history.map((h) => h.status));
  const nextHistory = [...order.history];

  for (const ev of events) {
    if (CUSTOMER_RANK[ev.customerStatus] > CUSTOMER_RANK[nextStatus]) {
      nextStatus = ev.customerStatus;
    }
    if (!seen.has(ev.customerStatus)) {
      seen.add(ev.customerStatus);
      nextHistory.push({ status: ev.customerStatus, at: ev.at });
    }
  }

  return { ...order, status: nextStatus, history: nextHistory };
}

export function readLiveIssues(): OrderIssue[] {
  return readJson<OrderIssue[]>(ISSUES_KEY, []);
}

export function publishLiveIssue(issue: OrderIssue) {
  const existing = readLiveIssues().filter((i) => i.id !== issue.id);
  const next = [issue, ...existing].slice(0, 50);
  writeJson(ISSUES_KEY, next);
  broadcast({ kind: "issue", issue });
}

export function mergeIssuesWithLive(serverIssues: OrderIssue[], orderId?: string): OrderIssue[] {
  const byId = new Map<string, OrderIssue>();
  for (const iss of serverIssues) {
    if (!orderId || iss.orderId === orderId) byId.set(iss.id, iss);
  }
  for (const local of readLiveIssues()) {
    if (orderId && local.orderId !== orderId) continue;
    const existing = byId.get(local.id);
    if (!existing || local.updatedAt >= existing.updatedAt) {
      byId.set(local.id, local);
    }
  }
  return Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function subscribeLiveOrderBus(onMessage: (msg: BusMessage) => void): () => void {
  if (typeof window === "undefined") return () => {};
  let ch: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== "undefined") {
    try {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (e: MessageEvent<BusMessage>) => {
        if (e.data && (e.data.kind === "placed" || e.data.kind === "status" || e.data.kind === "issue")) {
          onMessage(e.data);
        }
      };
    } catch {
      ch = null;
    }
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key === ORDERS_KEY && e.newValue) {
      const list = readLivePlacedOrders();
      if (list[0]) onMessage({ kind: "placed", order: list[0] });
    }
    if (e.key === STATUS_KEY && e.newValue) {
      const map = readLiveStatusMap();
      for (const events of Object.values(map)) {
        const last = events[events.length - 1];
        if (last) onMessage({ kind: "status", event: last });
      }
    }
    if (e.key === ISSUES_KEY && e.newValue) {
      const list = readLiveIssues();
      if (list[0]) onMessage({ kind: "issue", issue: list[0] });
    }
  };

  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("storage", onStorage);
    ch?.close();
  };
}
