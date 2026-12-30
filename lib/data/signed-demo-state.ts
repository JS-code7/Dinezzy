import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { Order } from "@/lib/types";

const ORDER_COOKIE_NAME = "mynu_recent_orders";
const MAX_STORED_ORDERS = 3;

function getCookieSecret(): string {
  if (process.env.STAFF_SESSION_SECRET && process.env.STAFF_SESSION_SECRET.length >= 16) {
    return process.env.STAFF_SESSION_SECRET;
  }
  const seed = [
    process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "dinezzy-local",
    process.env.VERCEL_GIT_REPO_ID ?? "mynu-dinezzy",
    "mynu-signed-state-v1",
  ].join(":");
  return createHash("sha256").update(seed).digest("hex");
}

function hmac(value: string): string {
  return createHmac("sha256", getCookieSecret()).update(value).digest("base64url").slice(0, 22);
}

export function signTableTokenPayload(payload: {
  r: string; // restaurantSlug
  t: string; // tableId
  l: string; // tableLabel
  g: number; // guestCount
  z: string; // zone
  c: number; // capacity
  i: number; // issuedAt epoch sec
}): string {
  const b64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `s.${b64}.${hmac(b64)}`;
}

export function verifyTableTokenPayload(token: string): {
  r: string;
  t: string;
  l: string;
  g: number;
  z: string;
  c: number;
  i: number;
} | null {
  if (!token.startsWith("s.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const b64 = parts[1]!;
  const sig = parts[2]!;
  const expected = hmac(b64);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(b64, "base64url").toString("utf8")) as {
      r?: string;
      t?: string;
      l?: string;
      g?: number;
      z?: string;
      c?: number;
      i?: number;
    };
    if (!parsed.r || !parsed.t || !parsed.l || typeof parsed.g !== "number") return null;
    // Expire after 12 hours
    if (typeof parsed.i === "number" && Date.now() / 1000 - parsed.i > 12 * 3600) return null;
    return {
      r: parsed.r,
      t: parsed.t,
      l: parsed.l,
      g: parsed.g,
      z: parsed.z ?? "Main hall",
      c: parsed.c ?? parsed.g,
      i: parsed.i ?? Math.floor(Date.now() / 1000),
    };
  } catch {
    return null;
  }
}

export async function saveOrderToCookie(order: Order): Promise<void> {
  try {
    const jar = await cookies();
    const existing = await readOrdersFromCookie();
    const next = [order, ...existing.filter((o) => o.id !== order.id)].slice(0, MAX_STORED_ORDERS);
    const b64 = Buffer.from(JSON.stringify(next), "utf8").toString("base64url");
    if (b64.length > 3600) return; // stay safely under browser 4KB cookie limit
    const signed = `${b64}.${hmac(b64)}`;
    jar.set(ORDER_COOKIE_NAME, signed, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 6 * 60 * 60,
      secure: process.env.VERCEL_ENV === "production",
    });
  } catch {
    // Non-fatal: same-instance operationsStore still serves the order.
  }
}

export async function readOrdersFromCookie(): Promise<Order[]> {
  try {
    const jar = await cookies();
    const raw = jar.get(ORDER_COOKIE_NAME)?.value;
    if (!raw || !raw.includes(".")) return [];
    const [b64, sig] = raw.split(".");
    if (!b64 || !sig) return [];
    const expected = hmac(b64);
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return [];
    const parsed = JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
    return Array.isArray(parsed) ? (parsed as Order[]) : [];
  } catch {
    return [];
  }
}

export async function readOrderFromCookie(slug: string, orderId: string): Promise<Order | null> {
  const all = await readOrdersFromCookie();
  return all.find((o) => o.restaurantSlug === slug && o.id === orderId) ?? null;
}
