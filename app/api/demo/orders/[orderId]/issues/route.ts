import { NextResponse } from "next/server";
import { z } from "zod";
import { operationsStore } from "@/lib/data/operations-store";
import { isLiveSupabaseDbEnabled, supabaseLive } from "@/lib/data/supabase-live";

const createIssueSchema = z.object({
  category: z.enum(["wrong-item", "missing-item", "delay", "quality", "allergy", "other"]),
  message: z.string().trim().min(3, "Please describe what went wrong (at least 3 characters).").max(400),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const { orderId } = await context.params;
  if (!orderId || orderId.length > 64) {
    return NextResponse.json({ error: "Invalid order ID." }, { status: 400 });
  }
  if (isLiveSupabaseDbEnabled()) {
    try {
      const issues = await supabaseLive.listIssues(orderId);
      return NextResponse.json({ issues }, { headers: { "Cache-Control": "no-store" } });
    } catch (err) {
      console.error("[GET issues]", err);
    }
  }
  const issues = operationsStore.listIssuesForOrder(orderId);
  return NextResponse.json({ issues }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const { orderId } = await context.params;
  if (!orderId || orderId.length > 64) {
    return NextResponse.json({ ok: false, message: "Invalid order ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid request payload." }, { status: 400 });
  }

  const parsed = createIssueSchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0]?.message ?? "Please check your message and try again.";
    return NextResponse.json({ ok: false, message: first }, { status: 400 });
  }

  if (isLiveSupabaseDbEnabled()) {
    try {
      const issue = await supabaseLive.reportIssue({
        orderId,
        category: parsed.data.category,
        message: parsed.data.message,
      });
      return NextResponse.json({ ok: true, issue }, { status: 201 });
    } catch (err) {
      return NextResponse.json(
        { ok: false, message: err instanceof Error ? err.message : "Order not found." },
        { status: 404 },
      );
    }
  }

  try {
    const issue = operationsStore.reportOrderIssue({
      orderId,
      category: parsed.data.category,
      message: parsed.data.message,
    });
    return NextResponse.json({ ok: true, issue }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "Order not found." },
      { status: 404 },
    );
  }
}
