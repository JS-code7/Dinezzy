import "server-only";

import { createHash, createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { ADMIN_NAV } from "@/lib/admin/nav";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { roleHasPermission, type Permission } from "@/services/rbac";
import type { MembershipRole } from "@/types";

export const STAFF_COOKIE_NAME = "mynu_staff_session";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

export interface AuthenticatedStaff {
  userId: string;
  name: string;
  email: string;
  role: MembershipRole;
  restaurantId?: string;
  source: "supabase" | "demo";
}

interface DemoAccount {
  userId: string;
  name: string;
  email: string;
  role: MembershipRole;
  /** Format: "<hex-salt>:<hex-scrypt-64byte-hash>" — never store plaintext passwords in code. */
  passwordHash: string;
}

const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    userId: "staff_owner",
    name: "Meera Kapoor",
    email: "owner@saffronclay.demo",
    role: "owner",
    passwordHash:
      "f735f67bd33cb0abd238d84d5d601867:5700234589382c7b16bd561ccdbecb48793b935fb8a6b6162b9caf9ed8644063135ae2924b5f89979495598e4a5ff47b366669a4c62d3b6aa1283252ac018f1c",
  },
  {
    userId: "staff_manager",
    name: "Dev Malhotra",
    email: "manager@saffronclay.demo",
    role: "manager",
    passwordHash:
      "19c9b65048bbd83f609ef2632bfbd1b5:2f3e717067858311629ba8477959ac8ed4ba3ef4ab06682c52172d6e854dc41118c42ea2aa180e8bad78a7c7119fd7bfc4ad4e47e2da50493c727f56c6245cfa",
  },
  {
    userId: "staff_kitchen",
    name: "Tomas D'Souza",
    email: "kitchen@saffronclay.demo",
    role: "kitchen",
    passwordHash:
      "063fd9ae7d0097cb8fa574e43c2eef9f:3f94a8f6dcf4b58ed96d7ac69b5547c4701d4c0c5cdb46228cee62fcf0eab214c2eea54192e5fb73a213a6a5848efda5d5318bc3620f75db950c1e7833f15d5c",
  },
  {
    userId: "staff_cashier",
    name: "Asha Iyer",
    email: "cashier@saffronclay.demo",
    role: "cashier",
    passwordHash:
      "df43370f97bfe3a4aa797776ebc60667:fc660c0a14737fa4ec439dcd13ed122618e13f4936c3544ae8058f0d59000bf77bc24981a4df8532bfd93ed7b30d609b10d701be8aaad218804c8494a5105175",
  },
  {
    userId: "staff_waiter",
    name: "Nikhil Verma",
    email: "waiter@saffronclay.demo",
    role: "waiter",
    passwordHash:
      "b9d71e5e9d2352eaefbec63c89423f57:cfa8249cb869141dcd0cf02eca34d7113f8ca27efbb2fd190df0893f56406e59783a7d0fe88615b5a40bd6bad696f908b89aa87b4ce06a38ef3e7feb013dc1cb",
  },
];

export const ROLE_LABELS: Record<MembershipRole, string> = {
  owner: "Owner",
  admin: "Admin",
  manager: "Manager",
  kitchen: "Kitchen Staff",
  cashier: "Cashier",
  waiter: "Waiter",
};

export const ADMIN_ROUTE_PERMISSIONS: Record<string, Permission> = {
  "/admin": "dashboard:read",
  "/admin/tables": "tables:read",
  "/admin/orders": "orders:read",
  "/admin/menu": "menu:read",
  "/admin/kitchen": "kitchen:read",
  "/admin/billing": "billing:read",
  "/admin/inventory": "inventory:read",
  "/admin/ai-insights": "ai_insights:read",
  "/admin/customers": "reports:read",
  "/admin/reports": "reports:read",
  "/admin/qr-management": "qr:manage",
  "/admin/settings": "settings:read",
};

export function allowedAdminHrefsForRole(role: MembershipRole): string[] {
  return ADMIN_NAV.map((item) => item.href).filter((href) => {
    const required = ADMIN_ROUTE_PERMISSIONS[href];
    return required ? roleHasPermission(role, required) : false;
  });
}

export function defaultLandingForRole(role: MembershipRole): string {
  switch (role) {
    case "kitchen":
      return "/admin/kitchen";
    case "cashier":
      return "/admin/billing";
    case "waiter":
      return "/admin/tables";
    default:
      return "/admin";
  }
}

export function safeNextAdminPath(nextPath: string | null | undefined, role: MembershipRole): string {
  if (typeof nextPath === "string" && nextPath.startsWith("/admin") && !nextPath.startsWith("//") && nextPath !== "/admin/login") {
    const base = nextPath.split("?")[0] ?? "/admin";
    const required = ADMIN_ROUTE_PERMISSIONS[base];
    if (!required || roleHasPermission(role, required)) {
      return nextPath;
    }
  }
  return defaultLandingForRole(role);
}

function getSessionSecret(): string {
  if (process.env.STAFF_SESSION_SECRET && process.env.STAFF_SESSION_SECRET.length >= 16) {
    return process.env.STAFF_SESSION_SECRET;
  }
  // Stable server-only HMAC key so signed HttpOnly sessions remain valid across
  // Vercel serverless instances and server restarts when STAFF_SESSION_SECRET is unset.
  // Set STAFF_SESSION_SECRET in Vercel/local env vars to override in production.
  const seed = [
    process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "dinezzy-local",
    process.env.VERCEL_GIT_REPO_ID ?? "mynu-dinezzy",
    DEMO_ACCOUNTS[0]!.passwordHash,
  ].join(":");
  return createHash("sha256").update(seed).digest("hex");
}

function signPayload(payloadB64: string): string {
  return createHmac("sha256", getSessionSecret()).update(payloadB64).digest("base64url");
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hexHash] = stored.split(":");
  if (!salt || !hexHash) return false;
  const expected = Buffer.from(hexHash, "hex");
  const actual = scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export function authenticateDemoStaff(email: string, password: string): AuthenticatedStaff | null {
  const normalized = email.trim().toLowerCase();
  const account = DEMO_ACCOUNTS.find((a) => a.email.toLowerCase() === normalized);
  if (!account) return null;
  if (!verifyPassword(password, account.passwordHash)) return null;
  return {
    userId: account.userId,
    name: account.name,
    email: account.email,
    role: account.role,
    source: "demo",
  };
}

interface SignedPayload {
  uid: string;
  name: string;
  email: string;
  role: MembershipRole;
  exp: number;
}

export function createDemoSessionCookieValue(staff: AuthenticatedStaff): string {
  const payload: SignedPayload = {
    uid: staff.userId,
    name: staff.name,
    email: staff.email,
    role: staff.role,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const b64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(b64);
  return `${b64}.${sig}`;
}

export function verifyDemoSessionCookieValue(raw: string | undefined): AuthenticatedStaff | null {
  if (!raw || !raw.includes(".")) return null;
  const [b64, sig] = raw.split(".");
  if (!b64 || !sig) return null;
  const expectedSig = signPayload(b64);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(b64, "base64url").toString("utf8")) as SignedPayload;
    if (!parsed || typeof parsed.exp !== "number" || parsed.exp < Date.now()) return null;
    if (!(parsed.role in ROLE_LABELS)) return null;
    return {
      userId: parsed.uid,
      name: parsed.name,
      email: parsed.email,
      role: parsed.role,
      source: "demo",
    };
  } catch {
    return null;
  }
}

export async function getCurrentStaff(): Promise<AuthenticatedStaff | null> {
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (error || !user) return null;

      const { data: membership } = await supabase
        .from("restaurant_memberships")
        .select("restaurant_id, role, is_active")
        .eq("profile_id", user.id)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();

      if (!membership) return null;
      const role = membership.role as MembershipRole;
      if (!(role in ROLE_LABELS)) return null;

      const displayName =
        (typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name.trim()) ||
        user.email?.split("@")[0] ||
        "Staff";

      return {
        userId: user.id,
        name: displayName,
        email: user.email ?? "",
        role,
        restaurantId: membership.restaurant_id as string,
        source: "supabase",
      };
    } catch {
      return null;
    }
  }

  const jar = await cookies();
  return verifyDemoSessionCookieValue(jar.get(STAFF_COOKIE_NAME)?.value);
}

export type StaffAccessResult =
  | { ok: true; staff: AuthenticatedStaff }
  | { ok: false; code: "unauthenticated" | "forbidden"; message: string };

export async function requireStaffAccess(permission: Permission): Promise<StaffAccessResult> {
  const staff = await getCurrentStaff();
  if (!staff) {
    return {
      ok: false,
      code: "unauthenticated",
      message: "Please sign in with an authorized staff account.",
    };
  }
  if (!roleHasPermission(staff.role, permission)) {
    return {
      ok: false,
      code: "forbidden",
      message: `Your role (${ROLE_LABELS[staff.role]}) does not have permission for this action.`,
    };
  }
  return { ok: true, staff };
}
