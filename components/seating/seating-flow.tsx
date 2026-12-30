"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import useSWR from "swr";
import { AlertCircle, ArrowLeft, ArrowRight, Armchair, RefreshCw } from "lucide-react";
import type { PublicTable, Restaurant } from "@/lib/types";
import { createCustomerTableSession, getAvailableTables } from "@/lib/data/table-actions";
import { cartActions } from "@/lib/cart-store";
import { DEFAULT_MAX_PARTY, guestsLabel, matchTables } from "@/lib/seating";
import { cn, safeUuid } from "@/lib/utils";
import { PartySizeStep } from "./party-size-step";
import { TablePickerStep } from "./table-picker-step";
import { ConfirmStep } from "./confirm-step";

type Step = "welcome" | "party" | "tables" | "confirm";
const STEPS: { id: Exclude<Step, "welcome">; label: string }[] = [
  { id: "party", label: "Party" },
  { id: "tables", label: "Table" },
  { id: "confirm", label: "Confirm" },
];

interface SeatingFlowProps {
  restaurant: Pick<Restaurant, "slug" | "name" | "tagline" | "logoUrl" | "coverImageUrl" | "maxPartySize">;
  initialTables: PublicTable[];
  demoMode: boolean;
}

export function SeatingFlow({ restaurant, initialTables, demoMode }: SeatingFlowProps) {
  const router = useRouter();
  const max = restaurant.maxPartySize ?? DEFAULT_MAX_PARTY;
  const [step, setStep] = useState<Step>("welcome");
  const [guests, setGuests] = useState(2);
  const [zone, setZone] = useState("All");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const requestId = useRef<string | null>(null);

  const { data: tables = initialTables, isValidating, error, mutate } = useSWR(
    ["tables", restaurant.slug],
    () => getAvailableTables(restaurant.slug),
    { fallbackData: initialTables, revalidateOnFocus: true, refreshInterval: step === "tables" || step === "confirm" ? 15000 : 0 },
  );

  const matches = useMemo(() => matchTables(tables, guests), [tables, guests]);
  const zones = useMemo(() => Array.from(new Set(tables.map((t) => t.zone))), [tables]);
  const selected = matches.find((t) => t.id === selectedId) ?? null;

  function goTo(next: Step) {
    setNotice(null);
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function select(id: string) {
    setSelectedId(id);
    requestId.current = null;
  }

  function confirm() {
    if (!selected || pending) return;
    requestId.current ??= safeUuid();
    const payload = { restaurantSlug: restaurant.slug, tableId: selected.id, guestCount: guests, requestId: requestId.current };
    startTransition(async () => {
      try {
        const result = await createCustomerTableSession(payload);
        if (result.ok) {
          const s = result.session;
          cartActions.bindTable(s.restaurantSlug, { token: s.token, label: s.tableLabel, guestCount: s.guestCount, zone: s.zone });
          router.push(`/q/${s.token}`);
          return;
        }
        requestId.current = null;
        if (result.code === "table-unavailable" || result.code === "capacity") {
          setSelectedId(null);
          await mutate();
          setStep("tables");
          setNotice({ tone: "error", text: `${result.message} We've refreshed the available tables for you.` });
        } else {
          setNotice({ tone: "error", text: result.message });
        }
      } catch {
        setNotice({ tone: "error", text: "We couldn't reach the restaurant. Check your connection and try again — your selection is saved." });
      }
    });
  }

  if (step === "welcome") {
    return <Welcome restaurant={restaurant} demoMode={demoMode} onStart={() => goTo("party")} />;
  }

  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const heading = {
    party: ["How many people are dining today?", "Let's find a comfortable table for your group."],
    tables: matches.length ? ["Choose your table", "Select a table that suits your group."] : ["No suitable table is available right now.", "Please try another party size or ask our staff for assistance."],
    confirm: ["Your table is ready", "Review your seating, then confirm to start ordering."],
  }[step];

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 px-5 pb-28 pt-5 sm:pt-8">
      <header className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => goTo(step === "party" ? "welcome" : step === "tables" ? "party" : "tables")}
          disabled={pending}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-foreground ring-1 ring-border transition hover:ring-cocoa/50 disabled:opacity-50"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Back
        </button>
        <div className="flex items-center gap-2">
          <Image src={restaurant.logoUrl} alt="" width={32} height={32} className="size-8 rounded-full object-cover" />
          <span className="font-serif text-lg">{restaurant.name}</span>
        </div>
      </header>

      <nav aria-label="Seating progress">
        <ol className="flex items-center gap-2">
          {STEPS.map((s, i) => (
            <li key={s.id} className="flex flex-1 flex-col gap-1.5" aria-current={i === stepIndex ? "step" : undefined}>
              <span className={cn("h-1 rounded-full transition-colors", i <= stepIndex ? "bg-cocoa" : "bg-border")} />
              <span className={cn("text-xs", i === stepIndex ? "font-medium text-foreground" : "text-muted-foreground")}>
                {i + 1}. {s.label}
              </span>
            </li>
          ))}
        </ol>
      </nav>

      <section key={step} className="flex animate-rise flex-col gap-6" aria-labelledby="seating-heading">
        <div className="flex flex-col gap-2">
          <h1 id="seating-heading" className="font-serif text-3xl leading-tight text-balance sm:text-4xl">
            {heading[0]}
          </h1>
          <p className="text-pretty leading-relaxed text-muted-foreground">{heading[1]}</p>
          {step !== "party" && (
            <p className="text-sm text-foreground">
              Party of {guestsLabel(guests)}
              {step === "tables" && matches.length > 0 && <> · {matches.length} {matches.length === 1 ? "table" : "tables"} available</>}
            </p>
          )}
        </div>

        {notice && (
          <div role="alert" className="flex items-start gap-3 rounded-2xl bg-terracotta/10 p-4 text-sm text-terracotta-ink ring-1 ring-terracotta/30">
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p className="leading-relaxed">{notice.text}</p>
          </div>
        )}

        {step === "party" && (
          <PartySizeStep
            value={guests}
            max={max}
            onChange={(n) => {
              setGuests(n);
              setSelectedId(null);
            }}
            onSubmit={() => {
              void mutate();
              goTo("tables");
            }}
          />
        )}

        {step === "tables" &&
          (error && !tables.length ? (
            <RetryPanel text="We couldn't load the tables right now." onRetry={() => mutate()} busy={isValidating} />
          ) : matches.length === 0 ? (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => goTo("party")}
                className="min-h-12 rounded-full bg-primary px-6 font-medium text-primary-foreground"
              >
                Change party size
              </button>
              <RetryPanel text="Tables free up often." onRetry={() => mutate()} busy={isValidating} />
            </div>
          ) : (
            <TablePickerStep
              allTables={tables}
              matches={matches}
              guests={guests}
              zone={zone}
              zones={zones}
              onZoneChange={setZone}
              selectedId={selectedId}
              onSelect={select}
            />
          ))}

        {step === "confirm" && selected && (
          <ConfirmStep
            restaurantName={restaurant.name}
            table={selected}
            guests={guests}
            pending={pending}
            onConfirm={confirm}
            onChangeTable={() => goTo("tables")}
          />
        )}
        {step === "confirm" && !selected && (
          <RetryPanel text="That table is no longer available. Please choose another." onRetry={() => goTo("tables")} actionLabel="Choose a table" />
        )}
      </section>

      {step === "tables" && matches.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 px-5 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-2xl items-center gap-3">
            <p className="min-w-0 flex-1 text-sm" aria-live="polite">
              {selected ? (
                <>
                  <span className="font-medium">Table {selected.label}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {selected.zone} · {selected.capacity} seats{selected.recommended ? " · Best fit" : ""}
                  </span>
                </>
              ) : (
                <span className="text-muted-foreground">Select a table to continue</span>
              )}
            </p>
            <button
              type="button"
              disabled={!selected}
              onClick={() => goTo("confirm")}
              className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full bg-primary px-6 font-medium text-primary-foreground transition disabled:opacity-40"
            >
              Continue
              <ArrowRight className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

function RetryPanel({ text, onRetry, busy, actionLabel = "Refresh tables" }: { text: string; onRetry: () => void; busy?: boolean; actionLabel?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl bg-muted/60 p-6 text-center">
      <p className="text-sm text-muted-foreground">{text}</p>
      <button
        type="button"
        onClick={onRetry}
        disabled={busy}
        className="inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-medium text-foreground ring-1 ring-border hover:ring-cocoa/50 disabled:opacity-50"
      >
        <RefreshCw className={cn("size-4", busy && "animate-spin")} aria-hidden />
        {actionLabel}
      </button>
    </div>
  );
}

function Welcome({ restaurant, demoMode, onStart }: { restaurant: SeatingFlowProps["restaurant"]; demoMode: boolean; onStart: () => void }) {
  return (
    <main className="relative flex min-h-dvh flex-col">
      <div className="relative h-[46dvh] min-h-72 w-full overflow-hidden">
        <Image src={restaurant.coverImageUrl} alt={`Dining room at ${restaurant.name}`} fill priority sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-ink/10 via-ink/10 to-background" aria-hidden />
        <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 p-5">
          {demoMode ? (
            <span className="rounded-full bg-background/90 px-3 py-1 text-xs font-medium text-foreground backdrop-blur">Demo mode · sample tables</span>
          ) : (
            <span />
          )}
          <Link href="/admin" className="rounded-full bg-background/80 px-3 py-1.5 text-xs font-medium text-foreground backdrop-blur hover:bg-background">
            Staff / Admin
          </Link>
        </div>
      </div>

      <section className="relative mx-auto -mt-16 flex w-full max-w-xl flex-1 animate-rise flex-col items-center gap-6 px-6 pb-12 text-center">
        <Image
          src={restaurant.logoUrl}
          alt={`${restaurant.name} logo`}
          width={96}
          height={96}
          className="size-24 rounded-full object-cover shadow-plate ring-4 ring-background"
        />
        <div className="flex flex-col gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-cocoa">{restaurant.tagline}</p>
          <h1 className="font-serif text-4xl leading-tight text-balance sm:text-5xl">Welcome to {restaurant.name}</h1>
          <p className="text-pretty leading-relaxed text-muted-foreground">
            An experience made for gathering, discovering and enjoying exceptional food.
          </p>
        </div>
        <div className="flex w-full flex-col items-center gap-3">
          <button
            type="button"
            onClick={onStart}
            className="inline-flex min-h-14 w-full max-w-sm items-center justify-center gap-2 rounded-full bg-primary px-8 text-lg font-medium text-primary-foreground shadow-plate transition hover:bg-primary/90"
          >
            <Armchair className="size-5" aria-hidden />
            Start your dining experience
          </button>
          <p className="text-sm text-muted-foreground">Choose your party size and find your perfect table.</p>
        </div>
      </section>
    </main>
  );
}
