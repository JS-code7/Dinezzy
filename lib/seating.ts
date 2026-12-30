import type { PublicTable } from "./types";

export const QUICK_PARTY_SIZES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export const DEFAULT_MAX_PARTY = 12;

export function isValidPartySize(value: number, max: number) {
  return Number.isInteger(value) && value >= 1 && value <= max;
}

export interface TableMatch extends PublicTable {
  recommended: boolean;
}

/**
 * Smallest-fit first: tables that seat the party with the fewest spare seats
 * come first, and every table sharing that smallest fit is marked recommended.
 * Tables are never combined automatically.
 */
export function matchTables(tables: PublicTable[], guests: number): TableMatch[] {
  const eligible = tables
    .filter((t) => t.available && t.capacity >= guests)
    .sort((a, b) => a.capacity - b.capacity || a.label.localeCompare(b.label));
  const bestFit = eligible[0]?.capacity;
  return eligible.map((t) => ({ ...t, recommended: t.capacity === bestFit }));
}

export const guestsLabel = (n: number) => `${n} ${n === 1 ? "guest" : "guests"}`;
