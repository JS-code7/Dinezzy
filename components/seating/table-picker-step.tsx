"use client";

import { Check, LayoutGrid, Map as MapIcon, Sparkles, Users } from "lucide-react";
import { useState } from "react";
import type { PublicTable } from "@/lib/types";
import type { TableMatch } from "@/lib/seating";
import { cn } from "@/lib/utils";

interface TablePickerStepProps {
  allTables: PublicTable[];
  matches: TableMatch[];
  guests: number;
  zone: string;
  zones: string[];
  onZoneChange: (zone: string) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

const shapeName = { round: "Round table", square: "Square table", booth: "Booth" } as const;

export function TablePickerStep({ allTables, matches, guests, zone, zones, onZoneChange, selectedId, onSelect }: TablePickerStepProps) {
  const [view, setView] = useState<"cards" | "plan">("cards");
  const visible = zone === "All" ? matches : matches.filter((t) => t.zone === zone);
  const selectable = new Map(matches.map((t) => [t.id, t]));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="radiogroup" aria-label="Seating area" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {["All", ...zones].map((z) => (
            <button
              key={z}
              type="button"
              role="radio"
              aria-checked={zone === z}
              onClick={() => onZoneChange(z)}
              className={cn(
                "min-h-10 shrink-0 rounded-full px-4 text-sm ring-1 transition",
                zone === z ? "bg-foreground text-background ring-foreground" : "bg-soft-white text-foreground ring-border hover:ring-cocoa/50",
              )}
            >
              {z === "All" ? "All areas" : z}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 rounded-full bg-soft-white p-1 ring-1 ring-border" role="group" aria-label="View">
          {(
            [
              ["cards", LayoutGrid, "Tables"],
              ["plan", MapIcon, "Floor plan"],
            ] as const
          ).map(([v, Icon, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm transition",
                view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === "plan" ? (
        <FloorPlan tables={allTables} selectable={selectable} zoneFilter={zone} selectedId={selectedId} onSelect={onSelect} guests={guests} />
      ) : visible.length === 0 ? (
        <p className="rounded-2xl bg-muted/60 p-6 text-center text-sm text-muted-foreground">
          No suitable tables in {zone} right now. Try another area.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2" aria-label="Available tables">
          {visible.map((t) => {
            const selected = selectedId === t.id;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelect(t.id)}
                  className={cn(
                    "flex w-full items-center gap-4 rounded-3xl bg-soft-white p-4 text-left ring-1 transition",
                    selected ? "ring-2 ring-cocoa shadow-plate" : "ring-border hover:ring-cocoa/50",
                  )}
                >
                  <TableGlyph shape={t.shape} capacity={t.capacity} active={selected} />
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-center gap-2">
                      <span className="font-serif text-xl text-foreground">Table {t.label}</span>
                      {t.recommended && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-honey/25 px-2 py-0.5 text-[11px] font-medium text-foreground">
                          <Sparkles className="size-3" aria-hidden />
                          Best fit
                        </span>
                      )}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {t.zone} seating · {shapeName[t.shape]}
                    </span>
                    <span className="flex items-center gap-3 text-sm text-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Users className="size-4 text-cocoa" aria-hidden />
                        {t.capacity} seats
                      </span>
                      <span className="inline-flex items-center gap-1 text-sage-ink">
                        <span className="size-2 rounded-full bg-sage" aria-hidden />
                        Available
                      </span>
                    </span>
                  </span>
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-full ring-1",
                      selected ? "bg-cocoa text-primary-foreground ring-cocoa" : "ring-border",
                    )}
                  >
                    {selected && <Check className="size-4" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function FloorPlan({
  tables,
  selectable,
  zoneFilter,
  selectedId,
  onSelect,
  guests,
}: {
  tables: PublicTable[];
  selectable: Map<string, TableMatch>;
  zoneFilter: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  guests: number;
}) {
  const zoneLabels = Array.from(
    tables.reduce((acc, t) => {
      const cur = acc.get(t.zone);
      acc.set(t.zone, cur ? { x: Math.min(cur.x, t.position.x), y: Math.min(cur.y, t.position.y) } : { ...t.position });
      return acc;
    }, new Map<string, { x: number; y: number }>()),
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl bg-muted/60 ring-1 ring-border sm:aspect-[16/10] [background-image:radial-gradient(color-mix(in_oklab,var(--cocoa)_14%,transparent)_1px,transparent_1px)] [background-size:18px_18px]">
        {zoneLabels.map(([z, p]) => (
          <span
            key={z}
            aria-hidden
            style={{ left: `${Math.max(2, p.x - 9)}%`, top: `${Math.max(2, p.y - 18)}%` }}
            className="absolute text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground"
          >
            {z}
          </span>
        ))}
        {tables.map((t) => {
          const match = selectable.get(t.id);
          const dimmed = zoneFilter !== "All" && t.zone !== zoneFilter;
          const canSelect = Boolean(match) && !dimmed;
          const selected = selectedId === t.id;
          const reason = !t.available ? "unavailable" : t.capacity < guests ? `too small for ${guests}` : dimmed ? "outside selected area" : "available";
          return (
            <button
              key={t.id}
              type="button"
              disabled={!canSelect}
              aria-pressed={selected}
              aria-label={`Table ${t.label}, ${t.capacity} seats, ${t.zone}, ${reason}${match?.recommended ? ", best fit" : ""}`}
              onClick={() => onSelect(t.id)}
              style={{ left: `${t.position.x}%`, top: `${t.position.y}%`, width: t.capacity <= 2 ? "15%" : t.capacity <= 4 ? "18%" : "24%" }}
              className={cn(
                "absolute flex min-w-11 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-0.5 border-2 text-center transition",
                t.shape === "round" && "aspect-square rounded-full",
                t.shape === "square" && "aspect-square rounded-xl",
                t.shape === "booth" && "aspect-[2/1] rounded-2xl",
                canSelect
                  ? "border-sage bg-soft-white text-foreground hover:border-cocoa"
                  : "cursor-not-allowed border-dashed border-border bg-muted text-muted-foreground opacity-60",
                selected && "border-cocoa bg-cocoa text-primary-foreground ring-4 ring-cocoa/25",
              )}
            >
              <span className="font-serif text-sm leading-none sm:text-base">{t.label}</span>
              <span className="flex items-center gap-0.5 text-[10px] leading-none">
                <Users className="size-3" aria-hidden />
                {t.capacity}
              </span>
            </button>
          );
        })}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground" aria-label="Floor plan legend">
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="size-3.5 rounded-sm border-2 border-sage bg-soft-white" />
          Available for your party
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="size-3.5 rounded-sm border-2 border-cocoa bg-cocoa" />
          Your selection
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="size-3.5 rounded-sm border-2 border-dashed border-border bg-muted" />
          Unavailable
        </li>
      </ul>
    </div>
  );
}

export function TableGlyph({ shape, capacity, active, size = "md" }: { shape: PublicTable["shape"]; capacity: number; active?: boolean; size?: "md" | "lg" }) {
  const chairs = Math.min(capacity, 8);
  const box = size === "lg" ? "size-28" : "size-16";
  return (
    <span aria-hidden className={cn("relative flex shrink-0 items-center justify-center", box)}>
      {Array.from({ length: chairs }).map((_, i) => {
        const angle = (i / chairs) * Math.PI * 2 - Math.PI / 2;
        return (
          <span
            key={i}
            style={{ left: `${50 + Math.cos(angle) * 42}%`, top: `${50 + Math.sin(angle) * 42}%` }}
            className={cn("absolute size-[18%] -translate-x-1/2 -translate-y-1/2 rounded-full", active ? "bg-cocoa/60" : "bg-blush")}
          />
        );
      })}
      <span
        className={cn(
          "size-[58%] border-2",
          shape === "round" && "rounded-full",
          shape === "square" && "rounded-lg",
          shape === "booth" && "h-[42%] w-[68%] rounded-xl",
          active ? "border-cocoa bg-cocoa/15" : "border-cocoa/40 bg-card",
        )}
      />
    </span>
  );
}
