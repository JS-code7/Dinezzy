"use client";

import { AlertCircle, CheckCircle2, Clock3, MessageSquareWarning, Send } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { OrderIssue, OrderIssueCategory, OrderIssueStatus } from "@/lib/types";
import { cn, formatTime } from "@/lib/utils";

const CATEGORIES: { value: OrderIssueCategory; label: string }[] = [
  { value: "wrong-item", label: "Wrong item" },
  { value: "missing-item", label: "Missing item" },
  { value: "delay", label: "Taking too long" },
  { value: "quality", label: "Food quality" },
  { value: "allergy", label: "Allergy / note" },
  { value: "other", label: "Other" },
];

const STATUS_META: Record<OrderIssueStatus, { label: string; className: string; icon: typeof Clock3 }> = {
  open: { label: "Sent to restaurant", className: "bg-terracotta/15 text-terracotta-ink", icon: AlertCircle },
  "in-progress": { label: "Team is resolving", className: "bg-honey/25 text-ink", icon: Clock3 },
  resolved: { label: "Resolved", className: "bg-sage/25 text-sage-ink", icon: CheckCircle2 },
};

interface OrderIssuePanelProps {
  orderId: string;
  locale: string;
  isPreviewSample?: boolean;
}

export function OrderIssuePanel({ orderId, locale, isPreviewSample = false }: OrderIssuePanelProps) {
  const [issues, setIssues] = useState<OrderIssue[]>([]);
  const [category, setCategory] = useState<OrderIssueCategory>("delay");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState(false);

  const loadIssues = useCallback(async () => {
    if (isPreviewSample) return;
    try {
      const res = await fetch(`/api/demo/orders/${encodeURIComponent(orderId)}/issues`, { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { issues?: OrderIssue[] };
      if (Array.isArray(json.issues)) setIssues(json.issues);
    } catch {
      // Transient hiccup; retry on next poll.
    }
  }, [orderId, isPreviewSample]);

  useEffect(() => {
    void loadIssues();
    if (isPreviewSample) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadIssues();
    }, 8000);
    return () => window.clearInterval(id);
  }, [loadIssues, isPreviewSample]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || isPreviewSample) return;
    const trimmed = message.trim();
    if (trimmed.length < 3) {
      setError("Please share a short note about what went wrong.");
      return;
    }
    setError(null);
    setSubmittedNotice(false);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/demo/orders/${encodeURIComponent(orderId)}/issues`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, message: trimmed }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; issue?: OrderIssue };
      if (!res.ok || !json.ok || !json.issue) {
        setError(json.message ?? "Could not send your report. Please try again or call a staff member.");
        return;
      }
      setIssues((prev) => [json.issue!, ...prev]);
      setMessage("");
      setSubmittedNotice(true);
    } catch {
      setError("Could not reach the restaurant. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="order-issue-heading" className="mt-8 flex flex-col gap-5 rounded-2xl bg-card p-5 ring-1 ring-border">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-blush/60 text-cocoa">
          <MessageSquareWarning className="size-5" aria-hidden />
        </span>
        <div className="flex flex-col gap-1">
          <h2 id="order-issue-heading" className="font-serif text-xl text-foreground">
            Something wrong with your order?
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Tell us right away — our team receives it immediately in Admin Orders and updates you here once it&apos;s solved.
          </p>
        </div>
      </div>

      {isPreviewSample ? (
        <p className="rounded-xl bg-muted px-4 py-3 text-xs text-muted-foreground">
          This is a static preview order. Place a real order from the menu to send a live issue review to the staff dashboard.
        </p>
      ) : (
        <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Issue category">
            {CATEGORIES.map((c) => (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={category === c.value}
                onClick={() => setCategory(c.value)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-medium transition",
                  category === c.value
                    ? "border-cocoa bg-cocoa text-soft-white"
                    : "border-border bg-soft-white text-foreground hover:bg-muted",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>

          <label htmlFor="order-issue-message" className="sr-only">
            Describe the issue or review
          </label>
          <textarea
            id="order-issue-message"
            rows={3}
            maxLength={400}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="e.g., Paneer Tikka arrived cold, or extra naan is missing…"
            className="w-full resize-none rounded-xl bg-soft-white px-4 py-3 text-sm leading-relaxed ring-1 ring-border outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-cocoa"
          />

          {error ? (
            <p role="alert" className="text-xs font-medium text-terracotta-ink">
              {error}
            </p>
          ) : null}
          {submittedNotice ? (
            <p role="status" className="rounded-lg bg-sage/20 px-3 py-2 text-xs font-medium text-foreground">
              Thanks — we&apos;ve alerted the restaurant team. Watch this card for live updates.
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"
          >
            <Send className="size-4" aria-hidden />
            {submitting ? "Sending…" : "Report issue / review"}
          </button>
        </form>
      )}

      {issues.length > 0 ? (
        <ul className="flex flex-col gap-3 border-t border-border pt-4">
          {issues.map((issue) => {
            const meta = STATUS_META[issue.status];
            const Icon = meta.icon;
            const catLabel = CATEGORIES.find((c) => c.value === issue.category)?.label ?? issue.category;
            return (
              <li key={issue.id} className="flex flex-col gap-2 rounded-xl bg-soft-white p-3.5 ring-1 ring-border">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-cocoa">{catLabel}</span>
                  <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", meta.className)}>
                    <Icon className="size-3.5" aria-hidden />
                    {meta.label}
                  </span>
                </div>
                <p className="text-sm text-foreground">{issue.message}</p>
                {issue.resolutionNote ? (
                  <p className="rounded-lg bg-sage/15 px-3 py-2 text-xs leading-relaxed text-foreground">
                    <strong className="font-semibold">Staff update:</strong> {issue.resolutionNote}
                    {issue.resolvedBy ? <span className="text-muted-foreground"> — {issue.resolvedBy}</span> : null}
                  </p>
                ) : null}
                <time className="text-[11px] text-muted-foreground" dateTime={issue.updatedAt}>
                  Updated {formatTime(issue.updatedAt, locale)}
                </time>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
