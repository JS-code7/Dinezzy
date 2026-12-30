"use client";

import { useId, useState } from "react";
import { Minus, Plus, Users } from "lucide-react";
import { QUICK_PARTY_SIZES, guestsLabel, isValidPartySize } from "@/lib/seating";
import { cn } from "@/lib/utils";

interface PartySizeStepProps {
  value: number;
  max: number;
  onChange: (value: number) => void;
  onSubmit: () => void;
  submitLabel?: string;
  pending?: boolean;
  helper?: string;
}

export function PartySizeStep({ value, max, onChange, onSubmit, submitLabel = "Find my table", pending, helper }: PartySizeStepProps) {
  const inputId = useId();
  const feedbackId = useId();
  const [custom, setCustom] = useState("");
  const quick = QUICK_PARTY_SIZES.filter((n) => n <= max);

  const customNumber = custom === "" ? null : Number(custom);
  const customError =
    customNumber === null
      ? null
      : !Number.isInteger(customNumber) || customNumber < 1
        ? "Please enter a whole number of at least 1."
        : customNumber > max
          ? `We can seat up to ${max} guests here. For larger groups, please ask our staff.`
          : null;
  const valid = isValidPartySize(value, max) && !customError;

  return (
    <form
      className="flex flex-col gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !pending) onSubmit();
      }}
    >
      <div className="flex items-center justify-center gap-6">
        <button
          type="button"
          onClick={() => {
            setCustom("");
            onChange(Math.max(1, value - 1));
          }}
          disabled={value <= 1}
          aria-label="Remove a guest"
          className="flex size-14 items-center justify-center rounded-full bg-soft-white text-foreground shadow-soft ring-1 ring-border transition hover:ring-cocoa/50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Minus className="size-5" aria-hidden />
        </button>

        <div className="flex min-w-28 flex-col items-center gap-1" aria-live="polite">
          <Users className="size-6 text-cocoa" aria-hidden />
          <span className="font-serif text-6xl leading-none tabular-nums text-foreground">{value}</span>
          <span className="text-sm text-muted-foreground">{value === 1 ? "guest" : "guests"}</span>
        </div>

        <button
          type="button"
          onClick={() => {
            setCustom("");
            onChange(Math.min(max, value + 1));
          }}
          disabled={value >= max}
          aria-label="Add a guest"
          className="flex size-14 items-center justify-center rounded-full bg-soft-white text-foreground shadow-soft ring-1 ring-border transition hover:ring-cocoa/50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="size-5" aria-hidden />
        </button>
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">Quick select</legend>
        <div className="grid grid-cols-4 gap-2">
          {quick.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={value === n && custom === ""}
              onClick={() => {
                setCustom("");
                onChange(n);
              }}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center rounded-2xl text-sm ring-1 transition",
                value === n && custom === ""
                  ? "bg-primary text-primary-foreground ring-primary"
                  : "bg-soft-white text-foreground ring-border hover:ring-cocoa/50",
              )}
            >
              <span className="font-serif text-xl leading-none">{n}</span>
              <span className={cn("text-[11px]", value === n && custom === "" ? "text-primary-foreground/80" : "text-muted-foreground")}>
                {n === 1 ? "Guest" : "Guests"}
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      {max > QUICK_PARTY_SIZES.length && (
        <div className="flex flex-col gap-2">
          <label htmlFor={inputId} className="text-sm font-medium text-foreground">
            Larger group?
          </label>
          <input
            id={inputId}
            type="number"
            inputMode="numeric"
            min={1}
            max={max}
            step={1}
            placeholder={`Up to ${max} guests`}
            value={custom}
            aria-invalid={Boolean(customError)}
            aria-describedby={feedbackId}
            onChange={(e) => {
              const raw = e.target.value;
              setCustom(raw);
              const n = Number(raw);
              if (raw !== "" && isValidPartySize(n, max)) onChange(n);
            }}
            className="min-h-12 rounded-2xl bg-soft-white px-4 text-base text-foreground ring-1 ring-border outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-cocoa aria-invalid:ring-destructive"
          />
          <p id={feedbackId} className={cn("text-sm", customError ? "text-destructive" : "text-muted-foreground")}>
            {customError ?? helper ?? `We can seat parties of 1 to ${max} through the app.`}
          </p>
        </div>
      )}

      <button
        type="submit"
        disabled={!valid || pending}
        className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-primary px-8 text-lg font-medium text-primary-foreground shadow-plate transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending ? "Just a moment…" : submitLabel}
        <span className="sr-only">for {guestsLabel(value)}</span>
      </button>
    </form>
  );
}
