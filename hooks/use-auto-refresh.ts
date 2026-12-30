"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Gently refreshes the active App Router view while the tab is visible so
 * customer orders, kitchen updates and payments stay synced across screens.
 */
export function useAutoRefresh(intervalMs = 15000) {
  const router = useRouter();

  useEffect(() => {
    const ms = Math.max(intervalMs, 15000);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    }, ms);
    return () => window.clearInterval(id);
  }, [router, intervalMs]);
}
