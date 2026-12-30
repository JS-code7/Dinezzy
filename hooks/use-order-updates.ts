"use client";

import { useEffect, useState } from "react";
import { CUSTOMER_RANK, applyLiveEventsToCustomerOrder, subscribeLiveOrderBus } from "@/lib/live-order-bus";
import type { Order } from "@/lib/types";

export type OrderSubscription = (orderId: string, onUpdate: (patch: Partial<Order>) => void) => () => void;

/**
 * Keeps the customer's live tracking timeline strictly monotonic and synced in real time:
 * 1. Immediate cross-tab BroadcastChannel + localStorage event bus (<50ms on Vercel & local).
 * 2. Server polling `/api/demo/orders/[orderId]` every 6 seconds (shared server RAM / Supabase).
 */
const noopSubscription: OrderSubscription = () => () => {};

function mergeMonotonic(current: Order, incoming: Order): Order {
  const rankCurr = CUSTOMER_RANK[current.status];
  const rankIn = CUSTOMER_RANK[incoming.status];
  const seen = new Set(current.history.map((h) => h.status));
  const mergedHistory = [...current.history];
  for (const ev of incoming.history) {
    if (!seen.has(ev.status)) {
      seen.add(ev.status);
      mergedHistory.push(ev);
    }
  }
  return {
    ...incoming,
    status: rankIn >= rankCurr ? incoming.status : current.status,
    history: mergedHistory,
  };
}

export function useOrderUpdates(initial: Order, subscribe: OrderSubscription = noopSubscription) {
  const [order, setOrder] = useState<Order>(() => initial);

  useEffect(() => {
    setOrder((prev) => applyLiveEventsToCustomerOrder(prev.id === initial.id ? mergeMonotonic(prev, initial) : initial));
  }, [initial]);

  useEffect(() => {
    if (!initial.isSample) {
      return subscribe(initial.id, (patch) => setOrder((prev) => ({ ...prev, ...patch })));
    }

    // Immediate real-time sync from Admin Orders / Kitchen tabs + tab focus resync
    const syncLocal = () => {
      setOrder((prev) => applyLiveEventsToCustomerOrder(prev));
    };
    const unsubscribeBus = subscribeLiveOrderBus((msg) => {
      if (msg.kind === "status" && msg.event.orderId === initial.id) {
        syncLocal();
      }
    });
    window.addEventListener("focus", syncLocal);
    document.addEventListener("visibilitychange", syncLocal);

    // Server polling for cross-device updates (single local server / Supabase)
    let cancelled = false;
    const poll = async () => {
      if (document.visibilityState === "hidden") return;
      if (initial.id === "sample") {
        syncLocal();
        return;
      }
      try {
        const res = await fetch(`/api/demo/orders/${encodeURIComponent(initial.id)}`, { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as { order?: Order };
        if (!cancelled && json.order) {
          setOrder((prev) => applyLiveEventsToCustomerOrder(mergeMonotonic(prev, json.order!)));
        }
      } catch {
        // Transient hiccup; next poll retries.
      }
    };

    const timer = window.setInterval(() => void poll(), 6000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", syncLocal);
      document.removeEventListener("visibilitychange", syncLocal);
      unsubscribeBus();
    };
  }, [initial.id, initial.isSample, subscribe]);

  return order;
}
