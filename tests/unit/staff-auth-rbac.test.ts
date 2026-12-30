import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  allowedAdminHrefsForRole,
  authenticateDemoStaff,
  createDemoSessionCookieValue,
  defaultLandingForRole,
  safeNextAdminPath,
  verifyDemoSessionCookieValue,
} from "@/lib/staff-auth";

describe("Staff authentication and RBAC", () => {
  it("authenticates valid credentials and rejects invalid passwords or unknown emails", () => {
    const owner = authenticateDemoStaff("owner@saffronclay.demo", "Owner@SC2026!");
    expect(owner?.role).toBe("owner");
    expect(authenticateDemoStaff("kitchen@saffronclay.demo", "Kitchen@SC2026!")?.role).toBe("kitchen");
    expect(authenticateDemoStaff("cashier@saffronclay.demo", "Cashier@SC2026!")?.role).toBe("cashier");
    expect(authenticateDemoStaff("waiter@saffronclay.demo", "Waiter@SC2026!")?.role).toBe("waiter");
    expect(authenticateDemoStaff("manager@saffronclay.demo", "Manager@SC2026!")?.role).toBe("manager");

    expect(authenticateDemoStaff("owner@saffronclay.demo", "wrong-password")).toBeNull();
    expect(authenticateDemoStaff("attacker@example.com", "Owner@SC2026!")).toBeNull();
  });

  it("verifies signed session cookies and rejects tampered tokens", () => {
    const staff = authenticateDemoStaff("kitchen@saffronclay.demo", "Kitchen@SC2026!")!;
    const cookie = createDemoSessionCookieValue(staff);
    const verified = verifyDemoSessionCookieValue(cookie);
    expect(verified?.email).toBe("kitchen@saffronclay.demo");
    expect(verified?.role).toBe("kitchen");

    // Tamper signature
    expect(verifyDemoSessionCookieValue(`${cookie}x`)).toBeNull();
    // Tamper payload (role escalation attempt)
    const [, sig] = cookie.split(".");
    const forged = Buffer.from(
      JSON.stringify({ uid: "staff_kitchen", name: "Hacker", email: "x@y.z", role: "owner", exp: Date.now() + 60000 }),
    ).toString("base64url");
    expect(verifyDemoSessionCookieValue(`${forged}.${sig}`)).toBeNull();
  });

  it("restricts navigation and redirect targets by role and prevents open redirects", () => {
    const kitchenHrefs = allowedAdminHrefsForRole("kitchen");
    expect(kitchenHrefs).toContain("/admin/kitchen");
    expect(kitchenHrefs).not.toContain("/admin/billing");
    expect(kitchenHrefs).not.toContain("/admin/settings");
    expect(kitchenHrefs).not.toContain("/admin/qr-management");

    const cashierHrefs = allowedAdminHrefsForRole("cashier");
    expect(cashierHrefs).toContain("/admin/billing");
    expect(cashierHrefs).not.toContain("/admin/kitchen");
    expect(cashierHrefs).not.toContain("/admin/settings");

    const waiterHrefs = allowedAdminHrefsForRole("waiter");
    expect(waiterHrefs).toContain("/admin/tables");
    expect(waiterHrefs).not.toContain("/admin/billing");
    expect(waiterHrefs).not.toContain("/admin/settings");

    const ownerHrefs = allowedAdminHrefsForRole("owner");
    expect(ownerHrefs).toContain("/admin/settings");
    expect(ownerHrefs).toContain("/admin/billing");
    expect(ownerHrefs).toContain("/admin/qr-management");

    expect(defaultLandingForRole("kitchen")).toBe("/admin/kitchen");
    expect(defaultLandingForRole("cashier")).toBe("/admin/billing");
    expect(defaultLandingForRole("waiter")).toBe("/admin/tables");

    // Open-redirect and privilege-redirect protection
    expect(safeNextAdminPath("//evil.com/steal", "owner")).toBe("/admin");
    expect(safeNextAdminPath("https://evil.com", "owner")).toBe("/admin");
    expect(safeNextAdminPath("/admin/billing", "kitchen")).toBe("/admin/kitchen");
    expect(safeNextAdminPath("/admin/billing", "cashier")).toBe("/admin/billing");
  });
});
