"use server";

import { revalidatePath } from "next/cache";
import type { CreateTableSessionResult, PublicTable, TableSession } from "@/lib/types";
import { repository } from "./repository";
import { TableAllocationError, tableStore } from "./table-store";

const SLUG = /^[a-z0-9-]{1,80}$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

function failure(error: unknown): Extract<CreateTableSessionResult, { ok: false }> {
  if (error instanceof TableAllocationError) return { ok: false, code: error.code, message: error.message };
  console.error("[tables] allocation failed", error);
  return { ok: false, code: "unknown", message: "We couldn't reach the seating system. Please try again." };
}

function asSuccess(session: TableSession): CreateTableSessionResult {
  return {
    ok: true,
    session: {
      token: session.token,
      restaurantSlug: session.restaurantSlug,
      tableId: session.tableId,
      tableLabel: session.tableLabel,
      guestCount: session.guestCount ?? 0,
      zone: session.zone ?? "",
    },
  };
}

export async function getAvailableTables(restaurantSlug: string): Promise<PublicTable[]> {
  if (typeof restaurantSlug !== "string" || !SLUG.test(restaurantSlug)) return [];
  const restaurant = await repository.getRestaurant(restaurantSlug);
  return restaurant ? tableStore.listPublicTables(restaurant.slug) : [];
}

export async function createCustomerTableSession(raw: unknown): Promise<CreateTableSessionResult> {
  if (typeof raw !== "object" || raw === null) return { ok: false, code: "invalid", message: "Invalid request." };
  const { restaurantSlug, tableId, guestCount, requestId } = raw as Record<string, unknown>;
  if (typeof restaurantSlug !== "string" || !SLUG.test(restaurantSlug)) {
    return { ok: false, code: "not-found", message: "We couldn't find this restaurant." };
  }
  if (typeof tableId !== "string" || !ID.test(tableId)) return { ok: false, code: "invalid", message: "Please choose a table." };
  if (typeof guestCount !== "number") return { ok: false, code: "invalid", message: "Please choose your party size." };
  if (requestId !== undefined && (typeof requestId !== "string" || !ID.test(requestId))) {
    return { ok: false, code: "invalid", message: "Invalid request." };
  }

  try {
    const restaurant = await repository.getRestaurant(restaurantSlug);
    if (!restaurant) return { ok: false, code: "not-found", message: "We couldn't find this restaurant." };
    const session = tableStore.allocate({ restaurantSlug: restaurant.slug, tableId, guestCount, requestId });
    revalidatePath("/admin", "layout");
    return asSuccess(session);
  } catch (error) {
    return failure(error);
  }
}

export async function startQrTableSession(raw: unknown): Promise<CreateTableSessionResult> {
  if (typeof raw !== "object" || raw === null) return { ok: false, code: "invalid", message: "Invalid request." };
  const { qrToken, guestCount } = raw as Record<string, unknown>;
  if (typeof qrToken !== "string" || qrToken.length > 120) return { ok: false, code: "not-found", message: "This QR code is no longer valid." };
  if (typeof guestCount !== "number") return { ok: false, code: "invalid", message: "Please choose your party size." };
  try {
    const session = tableStore.startQrSession(qrToken, guestCount);
    revalidatePath("/admin", "layout");
    return asSuccess(session);
  } catch (error) {
    return failure(error);
  }
}
