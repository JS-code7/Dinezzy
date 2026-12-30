"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AlertCircle } from "lucide-react";
import { startQrTableSession } from "@/lib/data/table-actions";
import { cartActions } from "@/lib/cart-store";
import { PartySizeStep } from "./party-size-step";

interface QrPartySizeProps {
  qrToken: string;
  tableLabel: string;
  capacity: number;
}

export function QrPartySize({ qrToken, tableLabel, capacity }: QrPartySizeProps) {
  const router = useRouter();
  const [guests, setGuests] = useState(Math.min(2, capacity));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await startQrTableSession({ qrToken, guestCount: guests });
        if (!result.ok) {
          setError(result.message);
          return;
        }
        const s = result.session;
        cartActions.bindTable(s.restaurantSlug, { token: s.token, label: s.tableLabel, guestCount: s.guestCount, zone: s.zone });
        router.refresh();
      } catch {
        setError("We couldn't reach the restaurant. Check your connection and try again.");
      }
    });
  }

  return (
    <div className="flex w-full flex-col gap-5 text-left">
      <div className="flex flex-col gap-1">
        <h2 className="font-serif text-2xl text-foreground">How many people are dining today?</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Table {tableLabel} seats up to {capacity}.
        </p>
      </div>
      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl bg-terracotta/10 p-4 text-sm text-terracotta-ink ring-1 ring-terracotta/30">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{error}</p>
        </div>
      )}
      <PartySizeStep value={guests} max={capacity} onChange={setGuests} onSubmit={submit} pending={pending} submitLabel="Seat us" />
    </div>
  );
}
