import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { STAFF_COOKIE_NAME } from "@/lib/staff-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST() {
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createSupabaseServerClient();
      await supabase.auth.signOut();
    } catch {
      // Proceed to clear cookie regardless.
    }
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(STAFF_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
