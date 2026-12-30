import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { demoRestaurant } from "@/lib/data/demo-data";
import { operationsStore } from "@/lib/data/operations-store";
import { signTableTokenPayload, verifyTableTokenPayload } from "@/lib/data/signed-demo-state";
import { tableStore } from "@/lib/data/table-store";

describe("Customer ↔ Admin ↔ Kitchen ↔ Billing live sync", () => {
  it("propagates a placed customer order to admin orders, KDS, table bill, tracking, and billing", () => {
    // 1. Customer allocates an available table (T-01)
    const session = tableStore.allocate({
      restaurantSlug: demoRestaurant.slug,
      tableId: "tbl_01",
      guestCount: 2,
      requestId: "sync-test-req-1",
    });

    const beforeOrders = operationsStore.listOrders().length;
    const beforeTickets = operationsStore.listKotTickets().length;
    const beforeInvoices = operationsStore.listInvoices().length;

    // 2. Customer places an order
    const orderId = operationsStore.createOrderFromCustomer(
      {
        restaurantSlug: demoRestaurant.slug,
        tableLabel: session.tableLabel,
        customerName: "Priya",
        lines: [
          {
            dishId: "paneer-tikka",
            name: "Paneer Tikka",
            quantity: 2,
            unitPrice: 36000,
            selectionLabels: ["Portion: Regular"],
          },
        ],
        subtotal: 72000,
        taxes: [
          { id: "cgst", label: "CGST", amount: 1800 },
          { id: "sgst", label: "SGST", amount: 1800 },
        ],
        total: 75600,
        paymentMethod: "pay-at-counter",
        paymentStatus: "unpaid",
        status: "received",
      },
      session,
    );

    // 3. Verify visible in Admin Orders, Kitchen KOT, Overview, and Table Session
    const orders = operationsStore.listOrders();
    expect(orders.length).toBe(beforeOrders + 1);
    const created = orders.find((o) => o.id === orderId);
    expect(created).toBeDefined();
    expect(created?.tableLabel).toBe("T-01");
    expect(created?.status).toBe("new");

    const tickets = operationsStore.listKotTickets();
    expect(tickets.length).toBe(beforeTickets + 1);
    const ticket = tickets.find((t) => t.id === `kot_${orderId}`);
    expect(ticket?.status).toBe("new");

    const t01 = tableStore.listAdminTables(demoRestaurant.slug).find((t) => t.id === "tbl_01");
    expect(t01?.session?.orderIds).toContain(orderId);
    expect(t01?.session?.billAmount).toBe(75600);

    // 4. Kitchen moves KOT -> preparing -> ready -> served
    operationsStore.updateTicketStatus(`kot_${orderId}`, "preparing");
    expect(operationsStore.getCustomerOrder(demoRestaurant.slug, orderId)?.status).toBe("preparing");

    operationsStore.updateTicketStatus(`kot_${orderId}`, "ready");
    expect(operationsStore.getCustomerOrder(demoRestaurant.slug, orderId)?.status).toBe("ready");

    operationsStore.updateTicketStatus(`kot_${orderId}`, "served");
    expect(operationsStore.getCustomerOrder(demoRestaurant.slug, orderId)?.status).toBe("served");

    // 5. Billing settles payment & prevents duplicate settlement
    const payment = operationsStore.recordPayment({
      tableId: "tbl_01",
      orderIds: [orderId],
      method: "upi",
      amount: 75600,
      reference: "UPI-REF-9988",
      discount: 0,
      additionalCharges: [],
    });
    expect(payment.total).toBe(75600);
    expect(operationsStore.listInvoices().length).toBe(beforeInvoices + 1);
    expect(operationsStore.getCustomerOrder(demoRestaurant.slug, orderId)?.paymentStatus).toBe("paid");
    expect(operationsStore.getAdminOrder(orderId)?.status).toBe("completed");

    // Duplicate settlement must throw
    expect(() =>
      operationsStore.recordPayment({
        tableId: "tbl_01",
        orderIds: [orderId],
        method: "cash",
        amount: 75600,
        discount: 0,
        additionalCharges: [],
      }),
    ).toThrow(/already settled|No unpaid orders/i);
  });

  it("syncs customer order issue reports with admin resolution notes", () => {
    const firstOrder = operationsStore.listOrders()[0]!;
    const reported = operationsStore.reportOrderIssue({
      orderId: firstOrder.id,
      category: "delay",
      message: "Food has been delayed by 15 minutes.",
    });
    expect(reported.status).toBe("open");
    expect(operationsStore.listIssuesForOrder(firstOrder.id).some((i) => i.id === reported.id)).toBe(true);
    expect(operationsStore.listNotifications().some((n) => n.title.includes(firstOrder.orderNumber))).toBe(true);

    operationsStore.updateOrderIssue({
      issueId: reported.id,
      status: "in-progress",
      resolutionNote: "Checking with kitchen line now.",
      by: "Meera Kapoor (owner)",
    });
    expect(operationsStore.listIssuesForOrder(firstOrder.id)[0]?.status).toBe("in-progress");

    const resolved = operationsStore.updateOrderIssue({
      issueId: reported.id,
      status: "resolved",
      resolutionNote: "Fresh hot plate delivered to your table.",
      by: "Meera Kapoor (owner)",
    });
    expect(resolved.status).toBe("resolved");
    expect(resolved.resolutionNote).toContain("Fresh hot plate");
    expect(operationsStore.listIssuesForOrder(firstOrder.id)[0]?.status).toBe("resolved");
  });

  it("verifies signed cross-lambda table session tokens and rejects tampered tokens", () => {
    const token = signTableTokenPayload({
      r: demoRestaurant.slug,
      t: "tbl_01",
      l: "T-01",
      g: 2,
      z: "Window",
      c: 2,
      i: Math.floor(Date.now() / 1000),
    });
    const decoded = verifyTableTokenPayload(token);
    expect(decoded?.l).toBe("T-01");
    expect(decoded?.g).toBe(2);
    expect(tableStore.resolve(token)?.session.status).toBe("active");
    expect(verifyTableTokenPayload(`${token}x`)).toBeNull();
  });

  it("maintains full received -> accepted -> preparing -> ready -> served chain across cold lambdas via snapshot upsert", () => {
    const remoteId = "ord_remote_chain_1";
    const snapshot = {
      id: remoteId,
      orderNumber: "ORD-9001",
      kotNumber: "KOT-9001",
      tableLabel: "T-04",
      customerName: "Riya",
      lines: [
        {
          id: "l_1",
          dishId: "paneer-tikka",
          name: "Paneer Tikka",
          quantity: 1,
          unitPrice: 36000,
          modifiers: [],
        },
      ],
      subtotal: 36000,
      taxes: [{ id: "gst", label: "GST", amount: 1800 }],
      total: 37800,
      status: "new" as const,
      paymentStatus: "unpaid" as const,
      paymentMethod: "pay-at-counter" as const,
      createdAt: new Date().toISOString(),
      history: [{ status: "new" as const, at: new Date().toISOString(), by: "Guest · QR order" }],
    };

    // Simulate cold Vercel lambda advancing an order created on another lambda
    operationsStore.updateOrderStatus(remoteId, "accepted", "Owner", snapshot);
    expect(operationsStore.getCustomerOrder(demoRestaurant.slug, remoteId)?.status).toBe("accepted");

    operationsStore.updateTicketStatus(`kot_${remoteId}`, "preparing");
    expect(operationsStore.getCustomerOrder(demoRestaurant.slug, remoteId)?.status).toBe("preparing");

    operationsStore.updateOrderStatus(remoteId, "ready", "Kitchen");
    expect(operationsStore.getCustomerOrder(demoRestaurant.slug, remoteId)?.status).toBe("ready");

    operationsStore.updateTicketStatus(`kot_${remoteId}`, "served");
    expect(operationsStore.getCustomerOrder(demoRestaurant.slug, remoteId)?.status).toBe("served");
  });
});
