"use server";

import { revalidatePath } from "next/cache";
import type { ActionOutcome } from "@/lib/admin/handlers";
import type { TableInput, TableShape } from "@/lib/admin/types";
import { TableAllocationError, tableStore } from "@/lib/data/table-store";

/**
 * The admin area has no staff sign-in yet, so staff mutations are refused on
 * production deployments rather than letting anyone on the internet close or
 * move a diner's table. Replace this with the real staff session check.
 */
function assertStaff(): ActionOutcome | null {
  if (process.env.VERCEL_ENV === "production") {
    return { ok: false, message: "Staff sign-in is required to change tables." };
  }
  return null;
}

class InvalidInput extends Error {}

const SHAPES: TableShape[] = ["round", "square", "booth"];

function idOf(value: unknown): string {
  if (typeof value !== "string" || value.length < 1 || value.length > 64) throw new InvalidInput();
  return value;
}

function countOf(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 50) throw new InvalidInput();
  return value;
}

function textOf(value: unknown, max: number): string {
  if (typeof value !== "string") throw new InvalidInput();
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > max) throw new InvalidInput();
  return trimmed;
}

function tableInputOf(raw: unknown): TableInput {
  if (!raw || typeof raw !== "object") throw new InvalidInput();
  const r = raw as Record<string, unknown>;
  if (!SHAPES.includes(r.shape as TableShape)) throw new InvalidInput();
  return {
    id: r.id === undefined ? undefined : idOf(r.id),
    label: textOf(r.label, 12),
    capacity: countOf(r.capacity),
    zone: textOf(r.zone, 40),
    shape: r.shape as TableShape,
  };
}

async function run(fn: () => void): Promise<ActionOutcome> {
  const denied = assertStaff();
  if (denied) return denied;
  try {
    fn();
  } catch (error) {
    if (error instanceof TableAllocationError) return { ok: false, message: error.message };
    if (error instanceof InvalidInput) return { ok: false, message: "Some details look invalid. Check and try again." };
    console.error("[tables] staff action failed", error);
    return { ok: false, message: "Something went wrong. Please try again." };
  }
  revalidatePath("/admin/tables");
  revalidatePath("/");
  return { ok: true };
}

export async function openTableAction(tableId: string, guestCount: number) {
  return run(() => tableStore.staffOpen(idOf(tableId), countOf(guestCount)));
}

export async function closeSessionAction(tableId: string) {
  return run(() => tableStore.staffClose(idOf(tableId)));
}

export async function markCleanedAction(tableId: string) {
  return run(() => tableStore.markCleaned(idOf(tableId)));
}

export async function moveOrderAction(fromId: string, toId: string) {
  return run(() => tableStore.move(idOf(fromId), idOf(toId)));
}

export async function mergeTablesAction(sourceId: string, targetId: string) {
  return run(() => tableStore.merge(idOf(sourceId), idOf(targetId)));
}

export async function saveTableAction(input: unknown) {
  return run(() => tableStore.saveTable(tableInputOf(input)));
}
