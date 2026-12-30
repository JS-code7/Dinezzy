import "server-only";

import { randomBytes } from "node:crypto";
import { SAMPLE_NOW, sampleTables } from "@/lib/admin/fixtures/operations";
import type { AdminTable, TableInput } from "@/lib/admin/types";
import type { PublicTable, TableSession, TableSessionSource, TableSessionStatus } from "@/lib/types";
import { demoRestaurant, demoTableSessions } from "./demo-data";
import { signTableTokenPayload, verifyTableTokenPayload } from "./signed-demo-state";

/**
 * The one table + session source of truth shared by the customer entry flow,
 * QR entry, checkout and the admin Tables workspace.
 *
 * DEMO ADAPTER: state lives in this server process's memory. It is shared by
 * every visitor of the same running server and survives page refreshes, but it
 * resets when the server restarts or redeploys and is not shared between
 * serverless instances. The Supabase migration in supabase/migrations provides
 * the persistent, row-locked equivalent.
 *
 * Every mutation below is synchronous: the check and the write happen in the
 * same tick, so two requests can never both claim one table in this process.
 */

interface TableRecord extends Omit<AdminTable, "session"> {
  restaurantSlug: string;
  activeSessionId: string | null;
}

export interface SessionRecord {
  id: string;
  token: string;
  restaurantSlug: string;
  tableId: string;
  guestCount: number;
  status: TableSessionStatus;
  source: TableSessionSource;
  createdAt: string;
  updatedAt: string;
  endedAt?: string;
  mergedInto?: string;
  customerName?: string;
  customerPhone?: string;
  orderIds: string[];
  billAmount: number;
}

interface StoreState {
  tables: TableRecord[];
  sessions: Map<string, SessionRecord>;
  tokenIndex: Map<string, string>;
  /** Client confirmation nonce -> session id, so a repeated click returns the same seat. */
  requestIndex: Map<string, string>;
}

export class TableAllocationError extends Error {
  constructor(
    public code: "invalid" | "table-unavailable" | "capacity" | "not-found",
    message: string,
  ) {
    super(message);
    this.name = "TableAllocationError";
  }
}

const newToken = () => randomBytes(24).toString("base64url");
const newId = (prefix: string) => `${prefix}_${randomBytes(8).toString("hex")}`;

function seed(): StoreState {
  const offset = Date.now() - new Date(SAMPLE_NOW).getTime();
  const shift = (iso: string) => new Date(new Date(iso).getTime() + offset).toISOString();
  const sessions = new Map<string, SessionRecord>();
  const tokenIndex = new Map<string, string>();

  const tables = sampleTables.map<TableRecord>(({ session, ...t }) => {
    let activeSessionId: string | null = null;
    if (session) {
      const record: SessionRecord = {
        id: newId("ses"),
        token: newToken(),
        restaurantSlug: demoRestaurant.slug,
        tableId: t.id,
        guestCount: session.guests,
        status: "active",
        source: "staff",
        createdAt: shift(session.startedAt),
        updatedAt: shift(session.startedAt),
        customerName: session.customerName,
        customerPhone: session.customerPhone,
        orderIds: [...session.orderIds],
        billAmount: session.billAmount,
      };
      sessions.set(record.id, record);
      tokenIndex.set(record.token, record.id);
      activeSessionId = record.id;
    }
    return {
      ...structuredClone(t),
      reservation: t.reservation ? { ...t.reservation, at: shift(t.reservation.at) } : undefined,
      restaurantSlug: demoRestaurant.slug,
      activeSessionId,
    };
  });

  return { tables, sessions, tokenIndex, requestIndex: new Map() };
}

const globalStore = globalThis as unknown as { __mynuTableStore?: StoreState };
const store = (globalStore.__mynuTableStore ??= seed());

const nowIso = () => new Date().toISOString();

function activeSession(table: TableRecord) {
  return table.activeSessionId ? (store.sessions.get(table.activeSessionId) ?? null) : null;
}

function isSelectable(table: TableRecord) {
  return table.status === "available" && !table.activeSessionId && !table.reservation;
}

function findTable(id: string) {
  const table = store.tables.find((t) => t.id === id);
  if (!table) throw new TableAllocationError("not-found", "That table doesn't exist.");
  return table;
}

function toAdmin(table: TableRecord): AdminTable {
  const { restaurantSlug: _r, activeSessionId: _a, ...rest } = table;
  const s = activeSession(table);
  return {
    ...structuredClone(rest),
    session: s
      ? {
          startedAt: s.createdAt,
          guests: s.guestCount,
          customerName: s.customerName,
          customerPhone: s.customerPhone,
          orderIds: [...s.orderIds],
          billAmount: s.billAmount,
          source: s.source,
        }
      : undefined,
  };
}

function toPublic(table: TableRecord): PublicTable {
  return {
    id: table.id,
    label: table.label,
    capacity: table.capacity,
    zone: table.zone,
    shape: table.shape,
    position: { ...table.position },
    available: isSelectable(table),
  };
}

function toSession(record: SessionRecord, table: TableRecord, kind: TableSession["kind"] = "session"): TableSession {
  return {
    token: record.token,
    restaurantSlug: record.restaurantSlug,
    tableId: table.id,
    tableLabel: table.label,
    guestCount: record.guestCount,
    zone: table.zone,
    capacity: table.capacity,
    status: record.status,
    source: record.source,
    createdAt: record.createdAt,
    kind,
  };
}

function openSession(table: TableRecord, guestCount: number, source: TableSessionSource, token = newToken()) {
  const at = nowIso();
  const record: SessionRecord = {
    id: newId("ses"),
    token,
    restaurantSlug: table.restaurantSlug,
    tableId: table.id,
    guestCount,
    status: "active",
    source,
    createdAt: at,
    updatedAt: at,
    orderIds: [],
    billAmount: 0,
  };
  store.sessions.set(record.id, record);
  store.tokenIndex.set(token, record.id);
  table.status = "occupied";
  table.reservation = undefined;
  table.activeSessionId = record.id;
  return record;
}

function endSession(table: TableRecord, status: "closed" | "merged", mergedInto?: string) {
  const s = activeSession(table);
  if (s) {
    s.status = status;
    s.endedAt = nowIso();
    s.updatedAt = s.endedAt;
    s.mergedInto = mergedInto;
  }
  table.activeSessionId = null;
  table.status = "needs-cleaning";
}

function validateGuests(guestCount: number, capacity?: number) {
  const max = demoRestaurant.maxPartySize ?? 12;
  if (!Number.isInteger(guestCount) || guestCount < 1 || guestCount > max) {
    throw new TableAllocationError("invalid", `Party size must be between 1 and ${max}.`);
  }
  if (capacity !== undefined && guestCount > capacity) {
    throw new TableAllocationError("capacity", `This table seats up to ${capacity}.`);
  }
}

export const tableStore = {
  listAdminTables(restaurantSlug: string): AdminTable[] {
    return store.tables.filter((t) => t.restaurantSlug === restaurantSlug).map(toAdmin);
  },

  listPublicTables(restaurantSlug: string): PublicTable[] {
    return store.tables.filter((t) => t.restaurantSlug === restaurantSlug).map(toPublic);
  },

  /** Atomically re-checks availability and seats the party. */
  allocate(input: { restaurantSlug: string; tableId: string; guestCount: number; requestId?: string }): TableSession {
    if (input.requestId) {
      const prior = store.requestIndex.get(input.requestId);
      const record = prior ? store.sessions.get(prior) : undefined;
      if (record && record.status === "active" && record.tableId === input.tableId && record.guestCount === input.guestCount) {
        return toSession(record, findTable(record.tableId));
      }
    }
    validateGuests(input.guestCount);
    const table = findTable(input.tableId);
    if (table.restaurantSlug !== input.restaurantSlug) throw new TableAllocationError("not-found", "That table doesn't exist.");
    if (!isSelectable(table)) {
      throw new TableAllocationError("table-unavailable", `Table ${table.label} was just taken. Please choose another table.`);
    }
    validateGuests(input.guestCount, table.capacity);
    const signedToken = signTableTokenPayload({
      r: table.restaurantSlug,
      t: table.id,
      l: table.label,
      g: input.guestCount,
      z: table.zone,
      c: table.capacity,
      i: Math.floor(Date.now() / 1000),
    });
    const record = openSession(table, input.guestCount, "customer-app", signedToken);
    if (input.requestId) store.requestIndex.set(input.requestId, record.id);
    return toSession(record, table);
  },

  /**
   * Resolves a customer token. Session tokens follow merges; QR tokens resolve
   * to their table (with the table's live session, if any); legacy demo tokens
   * are kept for backwards compatibility.
   */
  resolve(token: string): { session: TableSession; active: boolean } | null {
    const sessionId = store.tokenIndex.get(token);
    if (sessionId) {
      let record = store.sessions.get(sessionId);
      const hops = new Set<string>();
      while (record?.status === "merged" && record.mergedInto && !hops.has(record.id)) {
        hops.add(record.id);
        record = store.sessions.get(record.mergedInto);
      }
      if (!record) return null;
      const table = findTable(record.tableId);
      return { session: { ...toSession(record, table), token }, active: record.status === "active" };
    }

    const qrTable = store.tables.find((t) => t.qrToken === token);
    if (qrTable) {
      if (qrTable.qrStatus !== "active") return null;
      const s = activeSession(qrTable);
      return {
        session: {
          token,
          restaurantSlug: qrTable.restaurantSlug,
          tableId: qrTable.id,
          tableLabel: qrTable.label,
          guestCount: s?.guestCount,
          zone: qrTable.zone,
          capacity: qrTable.capacity,
          status: s ? "active" : undefined,
          source: s?.source,
          createdAt: s?.createdAt,
          kind: "qr",
        },
        active: Boolean(s),
      };
    }

    const legacy = demoTableSessions.find((s) => s.token === token);
    if (legacy) return { session: { ...legacy, status: "active", kind: "legacy" }, active: true };

    // Cross-lambda Vercel serverless fallback: verify HMAC-signed session token
    const signed = verifyTableTokenPayload(token);
    if (signed) {
      return {
        session: {
          token,
          restaurantSlug: signed.r,
          tableId: signed.t,
          tableLabel: signed.l,
          guestCount: signed.g,
          zone: signed.z,
          capacity: signed.c,
          status: "active",
          source: "customer-app",
          createdAt: new Date(signed.i * 1000).toISOString(),
          kind: "session",
        },
        active: true,
      };
    }

    return null;
  },

  /** QR entry: the table is fixed by the code; only the party size is chosen. */
  startQrSession(qrToken: string, guestCount: number): TableSession {
    const table = store.tables.find((t) => t.qrToken === qrToken && t.qrStatus === "active");
    if (!table) throw new TableAllocationError("not-found", "This QR code is no longer valid.");
    const existing = activeSession(table);
    if (existing) return toSession(existing, table, "qr");
    validateGuests(guestCount, table.capacity);
    if (!isSelectable(table)) {
      throw new TableAllocationError("table-unavailable", `Table ${table.label} isn't ready yet. Please ask our staff for help.`);
    }
    const record = openSession(table, guestCount, "qr");
    return { ...toSession(record, table, "qr"), token: qrToken };
  },

  /* ------------------------------ Staff actions ------------------------------ */

  staffOpen(tableId: string, guests: number) {
    const table = findTable(tableId);
    if (table.activeSessionId) throw new TableAllocationError("table-unavailable", "Table already has an active session.");
    if (table.status === "needs-cleaning") throw new TableAllocationError("table-unavailable", "Mark the table as cleaned first.");
    validateGuests(guests, table.capacity);
    openSession(table, guests, "staff");
  },

  staffClose(tableId: string) {
    const table = findTable(tableId);
    if (!table.activeSessionId) throw new TableAllocationError("invalid", "Table has no active session.");
    endSession(table, "closed");
  },

  markCleaned(tableId: string) {
    const table = findTable(tableId);
    if (table.status !== "needs-cleaning") throw new TableAllocationError("invalid", "Table doesn't need cleaning.");
    table.status = "available";
  },

  move(fromId: string, toId: string) {
    const from = findTable(fromId);
    const to = findTable(toId);
    const s = activeSession(from);
    if (!s) throw new TableAllocationError("invalid", "Nothing to move.");
    if (to.activeSessionId || (to.status !== "available" && to.status !== "reserved")) {
      throw new TableAllocationError("table-unavailable", `Table ${to.label} isn't free.`);
    }
    s.tableId = to.id;
    s.updatedAt = nowIso();
    to.activeSessionId = s.id;
    to.status = "occupied";
    to.reservation = undefined;
    from.activeSessionId = null;
    from.status = "needs-cleaning";
  },

  merge(sourceId: string, targetId: string) {
    const source = findTable(sourceId);
    const target = findTable(targetId);
    const from = activeSession(source);
    const into = activeSession(target);
    if (!from || !into) throw new TableAllocationError("invalid", "Both tables need an active session to merge.");
    into.guestCount += from.guestCount;
    into.orderIds.push(...from.orderIds);
    into.billAmount += from.billAmount;
    into.updatedAt = nowIso();
    endSession(source, "merged", into.id);
  },

  saveTable(input: TableInput) {
    if (input.id) {
      const table = findTable(input.id);
      const s = activeSession(table);
      if (s && input.capacity < s.guestCount) {
        throw new TableAllocationError("capacity", `Table has ${s.guestCount} guests seated; capacity can't go below that.`);
      }
      Object.assign(table, { label: input.label, capacity: input.capacity, zone: input.zone, shape: input.shape });
      return;
    }
    const index = store.tables.length;
    store.tables.push({
      id: newId("tbl"),
      label: input.label,
      capacity: input.capacity,
      zone: input.zone,
      shape: input.shape,
      status: "available",
      position: { x: 12 + (index % 4) * 24, y: 90 },
      qrToken: null,
      qrStatus: "not-generated",
      restaurantSlug: demoRestaurant.slug,
      activeSessionId: null,
    });
  },

  attachOrder(token: string, orderId: string, openBillAmount: number, customerName?: string) {
    const resolved = this.resolve(token);
    if (!resolved) return;
    const table = store.tables.find((t) => t.id === resolved.session.tableId);
    if (!table) return;
    let s = activeSession(table);
    if (!s) {
      s = openSession(table, resolved.session.guestCount ?? 1, "qr", token);
    }
    if (!s.orderIds.includes(orderId)) s.orderIds.push(orderId);
    s.billAmount = openBillAmount;
    if (customerName && !s.customerName) s.customerName = customerName;
    s.updatedAt = nowIso();
  },

  setBillAmountByLabel(tableLabel: string, openBillAmount: number) {
    const table = store.tables.find((t) => t.label === tableLabel);
    if (!table) return;
    const s = activeSession(table);
    if (s) {
      s.billAmount = openBillAmount;
      s.updatedAt = nowIso();
    }
  },
};
