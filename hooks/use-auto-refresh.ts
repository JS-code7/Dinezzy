"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Gently refreshes the active App Router view while the tab is visible so
 * customer orders, kitchen updates and payments stay synced across screens.
 */
export function useAutoRefresh(intervalMs = 4000) {
  const router = useRouter();

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [router, intervalMs]);
}
