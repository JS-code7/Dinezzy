"use client";

import { useEffect, useState } from "react";
import type { Order } from "@/lib/types";

export type OrderSubscription = (orderId: string, onUpdate: (patch: Partial<Order>) => void) => () => void;

/**
 * Keeps the customer's live tracking timeline synced with kitchen status changes.
 * In demo mode it polls `/api/demo/orders/[orderId]` every 4 seconds while visible.
 */
const noopSubscription: OrderSubscription = () => () => {};

export function useOrderUpdates(initial: Order, subscribe: OrderSubscription = noopSubscription) {
  const [order, setOrder] = useState(initial);

  useEffect(() => {
    setOrder(initial);
  }, [initial]);

  useEffect(() => {
    if (!initial.isSample) {
      return subscribe(initial.id, (patch) => setOrder((prev) => ({ ...prev, ...patch })));
    }
    if (initial.id === "sample") return;

    let cancelled = false;
    const poll = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const res = await fetch(`/api/demo/orders/${encodeURIComponent(initial.id)}`, { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as { order?: Order };
        if (!cancelled && json.order) setOrder(json.order);
      } catch {
        // Transient network hiccup; next poll will retry.
      }
    };

    const timer = window.setInterval(() => void poll(), 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [initial.id, initial.isSample, subscribe]);

  return order;
}
