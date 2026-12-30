import { NextResponse } from "next/server";
import { demoRestaurant } from "@/lib/data/demo-data";
import { operationsStore } from "@/lib/data/operations-store";
import { readOrderFromCookie } from "@/lib/data/signed-demo-state";

export async function GET(
  _req: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const { orderId } = await context.params;
  const order =
    operationsStore.getCustomerOrder(demoRestaurant.slug, orderId) ??
    (await readOrderFromCookie(demoRestaurant.slug, orderId));
  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }
  return NextResponse.json({ order }, { headers: { "Cache-Control": "no-store" } });
}
