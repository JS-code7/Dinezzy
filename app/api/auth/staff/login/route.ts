import { NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ROLE_LABELS,
  STAFF_COOKIE_NAME,
  authenticateDemoStaff,
  createDemoSessionCookieValue,
  safeNextAdminPath,
} from "@/lib/staff-auth";
import type { MembershipRole } from "@/types";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid staff email address."),
  password: z.string().min(1, "Enter your password.").max(200),
  next: z.string().max(200).optional(),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid request payload." }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Please check your email and password.";
    return NextResponse.json({ ok: false, message: firstIssue }, { status: 400 });
  }

  const { email, password, next } = parsed.data;

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      return NextResponse.json(
        { ok: false, message: "Invalid email or password." },
        { status: 401 },
      );
    }

    const { data: membership } = await supabase
      .from("restaurant_memberships")
      .select("role, is_active")
      .eq("profile_id", data.user.id)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();

    if (!membership || !(membership.role in ROLE_LABELS)) {
      await supabase.auth.signOut();
      return NextResponse.json(
        { ok: false, message: "This account does not have active restaurant staff access." },
        { status: 403 },
      );
    }

    const role = membership.role as MembershipRole;
    return NextResponse.json({
      ok: true,
      redirectTo: safeNextAdminPath(next, role),
      staff: {
        email: data.user.email ?? email,
        role,
        roleLabel: ROLE_LABELS[role],
      },
    });
  }

  const staff = authenticateDemoStaff(email, password);
  if (!staff) {
    return NextResponse.json(
      { ok: false, message: "Invalid staff email or password." },
      { status: 401 },
    );
  }

  const cookieValue = createDemoSessionCookieValue(staff);
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const isHttps = forwardedProto === "https" || request.url.startsWith("https://");

  const response = NextResponse.json({
    ok: true,
    redirectTo: safeNextAdminPath(next, staff.role),
    staff: {
      name: staff.name,
      email: staff.email,
      role: staff.role,
      roleLabel: ROLE_LABELS[staff.role],
    },
  });

  response.cookies.set(STAFF_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 8 * 60 * 60,
    secure: isHttps,
  });

  return response;
}
