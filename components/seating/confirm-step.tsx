"use client";

import { Loader2 } from "lucide-react";
import type { TableMatch } from "@/lib/seating";
import { guestsLabel } from "@/lib/seating";
import { TableGlyph } from "./table-picker-step";

interface ConfirmStepProps {
  restaurantName: string;
  table: TableMatch;
  guests: number;
  pending: boolean;
  onConfirm: () => void;
  onChangeTable: () => void;
}

export function ConfirmStep({ restaurantName, table, guests, pending, onConfirm, onChangeTable }: ConfirmStepProps) {
  const rows: [string, string][] = [
    ["Restaurant", restaurantName],
    ["Table", table.label],
    ["Guests", guestsLabel(guests)],
    ["Location", `${table.zone} seating`],
    ["Capacity", `${table.capacity} seats`],
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center gap-4 rounded-3xl bg-soft-white p-6 ring-1 ring-border">
        <TableGlyph shape={table.shape} capacity={table.capacity} active size="lg" />
        <dl className="grid w-full grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-right font-medium text-foreground">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending}
          aria-busy={pending}
          className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-primary px-8 text-lg font-medium text-primary-foreground shadow-plate transition hover:bg-primary/90 disabled:cursor-wait disabled:opacity-70"
        >
          {pending && <Loader2 className="size-5 animate-spin" aria-hidden />}
          {pending ? "Reserving your table…" : "Confirm & continue"}
        </button>
        <button
          type="button"
          onClick={onChangeTable}
          disabled={pending}
          className="min-h-12 w-full rounded-full text-base font-medium text-foreground ring-1 ring-border transition hover:ring-cocoa/50 disabled:opacity-50"
        >
          Change table
        </button>
      </div>
    </div>
  );
}
