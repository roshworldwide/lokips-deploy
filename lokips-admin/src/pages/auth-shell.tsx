import type { ReactNode } from "react";
import { isMockMode } from "@/api/client";
import { MockBanner } from "@/components/kit";
import { LokipsMark } from "@/components/lokips-mark";

/**
 * The frame shared by every page outside the signed-in layout: login, invite,
 * forgot and reset.
 *
 * Extracted rather than copied into each one. These four screens are the only
 * place a person sees before they have a session, and four slightly different
 * headers is how "Lokips Admin" ends up rendered three different ways.
 */
export function AuthShell({ title, subtitle, children }: {
  title?: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-bg">
      {isMockMode() ? <MockBanner /> : null}
      <div className="mx-auto flex min-h-[calc(100dvh-2rem)] max-w-md flex-col justify-center px-4 py-10">
        <div className="mb-6 flex items-center gap-3">
          <LokipsMark className="size-12" />
          <div>
            <div className="text-xl font-semibold">{title ?? "Lokips Admin"}</div>
            <div className="text-sm text-muted">{subtitle ?? "Internal"}</div>
          </div>
        </div>
        <div className="rounded-xl border border-line bg-card p-4">{children}</div>
      </div>
    </div>
  );
}
