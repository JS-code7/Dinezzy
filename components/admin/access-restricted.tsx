import Link from "next/link";
import { ShieldAlert } from "lucide-react";

interface AccessRestrictedProps {
  roleLabel: string;
  requiredArea: string;
  homeHref: string;
}

export function AccessRestricted({ roleLabel, requiredArea, homeHref }: AccessRestrictedProps) {
  return (
    <section className="mx-auto flex w-full max-w-lg flex-col items-center gap-4 rounded-2xl border border-border bg-card p-8 text-center shadow-soft">
      <span className="flex size-12 items-center justify-center rounded-full bg-terracotta/15 text-terracotta-ink">
        <ShieldAlert className="size-6" aria-hidden />
      </span>
      <h1 className="font-serif text-2xl text-foreground">Access restricted</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Your signed-in role (<strong className="font-medium text-foreground">{roleLabel}</strong>) does not have permission to open{" "}
        <strong className="font-medium text-foreground">{requiredArea}</strong>.
      </p>
      <Link
        href={homeHref}
        className="mt-2 inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"
      >
        Return to your workspace
      </Link>
    </section>
  );
}
