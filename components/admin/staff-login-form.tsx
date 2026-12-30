"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { useState, type FormEvent } from "react";

interface StaffLoginFormProps {
  restaurantName: string;
  logoUrl: string;
  nextPath?: string;
  demoMode: boolean;
}

export function StaffLoginForm({ restaurantName, logoUrl, nextPath, demoMode }: StaffLoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/auth/staff/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, next: nextPath }),
      });
      const json = (await response.json()) as { ok?: boolean; message?: string; redirectTo?: string };
      if (!response.ok || !json.ok) {
        setError(json.message ?? "Invalid email or password.");
        setPending(false);
        return;
      }
      router.replace(json.redirectTo ?? "/admin");
      router.refresh();
    } catch {
      setError("Could not reach the authentication server. Please try again.");
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-5 py-10">
      <div className="w-full max-w-md rounded-3xl bg-soft-white p-7 shadow-plate ring-1 ring-border sm:p-9">
        <div className="flex flex-col items-center gap-3 text-center">
          <Image
            src={logoUrl}
            alt={`${restaurantName} logo`}
            width={64}
            height={64}
            priority
            className="size-16 rounded-full object-cover shadow-soft ring-2 ring-border"
          />
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cocoa">{restaurantName}</p>
          <h1 className="font-serif text-3xl leading-tight text-foreground">Staff Sign In</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Restricted access for authorized restaurant staff only.
          </p>
        </div>

        {demoMode ? (
          <div className="mt-5 rounded-xl bg-honey/15 px-3.5 py-2.5 text-center text-xs text-foreground ring-1 ring-honey/35">
            Local role-based authentication active. Connect Supabase Auth in <code>.env.local</code> for production accounts.
          </div>
        ) : null}

        <form onSubmit={(e) => void onSubmit(e)} className="mt-6 flex flex-col gap-4">
          {error ? (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl bg-terracotta/12 px-3.5 py-3 text-sm text-terracotta-ink ring-1 ring-terracotta/30">
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="staff-email" className="text-sm font-medium text-foreground">
              Staff email
            </label>
            <input
              id="staff-email"
              name="email"
              type="email"
              required
              autoComplete="username"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@saffronclay.demo"
              className="min-h-12 w-full rounded-xl bg-card px-4 text-sm ring-1 ring-border outline-none transition placeholder:text-muted-foreground focus:ring-2 focus:ring-cocoa"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="staff-password" className="text-sm font-medium text-foreground">
              Password
            </label>
            <div className="relative">
              <input
                id="staff-password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="min-h-12 w-full rounded-xl bg-card pr-12 pl-4 text-sm ring-1 ring-border outline-none transition placeholder:text-muted-foreground focus:ring-2 focus:ring-cocoa"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute top-1/2 right-2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={pending}
            className="mt-2 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 text-base font-medium text-primary-foreground shadow-soft transition hover:bg-primary/90 disabled:opacity-70"
          >
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Lock className="size-4" aria-hidden />}
            {pending ? "Signing in…" : "Sign in to workspace"}
          </button>
        </form>

        <div className="mt-6 flex items-center justify-between border-t border-border pt-4 text-xs text-muted-foreground">
          <Link href="/" className="inline-flex items-center gap-1.5 font-medium text-foreground hover:text-cocoa">
            <ArrowLeft className="size-3.5" aria-hidden />
            Customer dining
          </Link>
          <span>Role-protected access</span>
        </div>
      </div>
    </main>
  );
}
