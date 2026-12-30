"use client";

import { CheckCircle2, Clock3, MessageSquareWarning } from "lucide-react";
import { useEffect, useState } from "react";
import { formatDateTime } from "@/lib/admin/format";
import type { ActionOutcome } from "@/lib/admin/handlers";
import { mergeIssuesWithLive, publishLiveIssue, subscribeLiveOrderBus } from "@/lib/live-order-bus";
import type { OrderIssue, OrderIssueStatus } from "@/lib/types";
import { Button } from "./button";
import { inputClass } from "./fields";
import { Card, EmptyRow } from "./page-header";
import { StatusBadge } from "./status-badge";
import { useToast } from "./toast";

const CATEGORY_LABEL: Record<OrderIssue["category"], string> = {
  "wrong-item": "Wrong item",
  "missing-item": "Missing item",
  delay: "Delay",
  quality: "Food quality",
  allergy: "Allergy / note",
  other: "Other",
};

const STATUS_BADGE: Record<OrderIssueStatus, { label: string; tone: "danger" | "warning" | "success" }> = {
  open: { label: "Open", tone: "danger" },
  "in-progress": { label: "In progress", tone: "warning" },
  resolved: { label: "Resolved", tone: "success" },
};

interface OrderIssuesPanelProps {
  initialIssues: OrderIssue[];
  onUpdateIssue: (
    issueId: string,
    status: OrderIssueStatus,
    resolutionNote?: string,
    snapshot?: OrderIssue,
  ) => Promise<ActionOutcome>;
}

export function OrderIssuesPanel({ initialIssues, onUpdateIssue }: OrderIssuesPanelProps) {
  const { notify } = useToast();
  const [issues, setIssues] = useState(initialIssues);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setIssues(mergeIssuesWithLive(initialIssues));
    sync();
    return subscribeLiveOrderBus((msg) => {
      if (msg.kind === "issue") sync();
    });
  }, [initialIssues]);

  const openCount = issues.filter((i) => i.status !== "resolved").length;

  async function applyUpdate(issue: OrderIssue, status: OrderIssueStatus) {
    setBusyId(issue.id);
    const note = (notes[issue.id] ?? issue.resolutionNote ?? "").trim();
    const updatedIssue: OrderIssue = {
      ...issue,
      status,
      resolutionNote: note || issue.resolutionNote,
      resolvedBy: issue.resolvedBy ?? "Staff",
      updatedAt: new Date().toISOString(),
    };
    publishLiveIssue(updatedIssue);
    setIssues((list) => mergeIssuesWithLive([updatedIssue, ...list.filter((x) => x.id !== issue.id)]));

    const res = await onUpdateIssue(issue.id, status, note || undefined, issue);
    setBusyId(null);
    if (!res.ok) {
      notify(res.message);
      return;
    }
    notify(
      status === "resolved"
        ? `Issue on ${issue.orderNumber} marked resolved — guest notified live.`
        : `Issue on ${issue.orderNumber} marked in progress.`,
      "success",
    );
  }

  return (
    <Card
      title={`Guest issues & reviews${openCount > 0 ? ` (${openCount} open)` : ""}`}
      description="Issues reported by guests from their live order tracking timeline"
    >
      {issues.length === 0 ? (
        <EmptyRow>No guest issues reported yet. When a guest flags something from Order Tracking, it appears here immediately.</EmptyRow>
      ) : (
        <ul className="flex flex-col gap-3">
          {issues.map((issue) => {
            const badge = STATUS_BADGE[issue.status];
            return (
              <li key={issue.id} className="flex flex-col gap-3 rounded-xl border border-border bg-soft-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <MessageSquareWarning className="size-4 text-cocoa" aria-hidden />
                    <span className="font-semibold">{issue.orderNumber}</span>
                    <span className="text-muted-foreground">· Table {issue.tableLabel}</span>
                    <span className="text-muted-foreground">· {issue.customerName}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                      {CATEGORY_LABEL[issue.category]}
                    </span>
                  </div>
                  <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                </div>

                <p className="text-sm leading-relaxed text-foreground">{issue.message}</p>
                <p className="text-xs text-muted-foreground">Reported {formatDateTime(issue.createdAt)}</p>

                {issue.status !== "resolved" ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      aria-label={`Resolution note for ${issue.orderNumber}`}
                      value={notes[issue.id] ?? issue.resolutionNote ?? ""}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [issue.id]: e.target.value }))}
                      placeholder="Reply to guest (e.g., Fresh plate on the way to your table)"
                      className={inputClass}
                    />
                    <div className="flex shrink-0 gap-2">
                      {issue.status === "open" ? (
                        <Button
                          size="sm"
                          disabled={busyId === issue.id}
                          onClick={() => void applyUpdate(issue, "in-progress")}
                        >
                          <Clock3 className="size-4" aria-hidden /> Start resolving
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={busyId === issue.id}
                        onClick={() => void applyUpdate(issue, "resolved")}
                      >
                        <CheckCircle2 className="size-4" aria-hidden /> Mark resolved
                      </Button>
                    </div>
                  </div>
                ) : issue.resolutionNote ? (
                  <p className="rounded-lg bg-sage/15 px-3 py-2 text-xs text-foreground">
                    <strong className="font-semibold">Resolved note:</strong> {issue.resolutionNote}
                    {issue.resolvedBy ? <span className="text-muted-foreground"> — {issue.resolvedBy}</span> : null}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
