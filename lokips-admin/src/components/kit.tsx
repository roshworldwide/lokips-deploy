import { useEffect, useId, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, X } from "lucide-react";
import type { DeltaInfo } from "@/lib/format";
import { formatInr, formatInrShort } from "@/lib/format";
import { cn } from "@/lib/cn";
import { getSimulateErrors, setSimulateErrors, subscribeSimulateErrors } from "@/api/mock/delay";

export function Button({
  variant = "primary",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "outline" | "danger" }) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" && "bg-primary text-primary-ink",
        variant === "ghost" && "bg-transparent text-ink hover:bg-primary-soft",
        variant === "outline" && "border border-line bg-card text-ink hover:bg-primary-soft",
        variant === "danger" && "bg-down text-primary-ink",
        className,
      )}
      {...props}
    />
  );
}

export function Switch({
  checked,
  label,
  onChange,
  disabled,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-11 w-16 shrink-0 items-center rounded-full border px-1 transition disabled:opacity-50",
        checked ? "border-primary bg-primary" : "border-line bg-switch-off",
      )}
    >
      <span
        className={cn(
          "h-7 w-7 rounded-full shadow-sm transition",
          checked ? "translate-x-6 bg-card" : "translate-x-0 bg-switch-knob",
        )}
      />
    </button>
  );
}

export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-ink">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export const inputClass =
  "min-h-11 w-full rounded-xl border border-line bg-card px-3 text-sm text-ink outline-none";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-line", className)} />;
}

export function SkeletonStack() {
  return (
    <div className="grid gap-3">
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
      <Skeleton className="h-40" />
    </div>
  );
}

export function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-card px-4 py-10 text-center text-sm text-muted">
      {text}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-xl border border-line bg-card px-4 py-8 text-center">
      <p className="text-sm text-ink">{message}</p>
      <Button className="mt-4" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("min-w-0 max-w-full rounded-xl border border-line bg-card p-4", className)}>{children}</section>;
}

export function Delta({ delta }: { delta: DeltaInfo | null }) {
  if (!delta) return null;
  const Icon = delta.direction === "up" ? ArrowUpRight : delta.direction === "down" ? ArrowDownRight : ArrowRight;
  const tone =
    delta.direction === "up" ? "text-up" : delta.direction === "down" ? "text-down" : "text-muted";
  const word = delta.direction === "up" ? "Up" : delta.direction === "down" ? "Down" : "Flat";
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-semibold", tone)}>
      <Icon className="size-3.5" aria-hidden="true" />
      <span className="num" aria-label={`${word} ${delta.text}`}>
        {delta.text}
      </span>
    </span>
  );
}

export function Money({ paise, className }: { paise: number; className?: string }) {
  const exact = formatInr(paise);
  const short = formatInrShort(paise);
  const [open, setOpen] = useState(false);
  if (short === exact) return <span className={cn("num", className)}>{exact}</span>;
  return (
    <button
      type="button"
      className={cn("num min-h-11 text-left font-semibold", className)}
      aria-pressed={open}
      aria-label={open ? exact : `${short}. Tap for the exact figure ${exact}`}
      onClick={() => setOpen((value) => !value)}
    >
      {open ? exact : short}
    </button>
  );
}

export function Dialog({
  open,
  title,
  children,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md rounded-xl border border-line bg-card p-4 shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>
          <button type="button" aria-label="Close" className="grid size-11 place-items-center rounded-xl" onClick={onClose}>
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Sheet({
  open,
  title,
  children,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[85dvh] w-full overflow-auto rounded-t-2xl border border-line bg-card p-4 shadow-lg sm:max-w-lg sm:rounded-xl sm:mb-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>
          <button type="button" aria-label="Close" className="grid size-11 place-items-center rounded-xl" onClick={onClose}>
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function MockBanner() {
  const on = useSyncExternalStore(subscribeSimulateErrors, getSimulateErrors, () => false);
  return (
    <div className="sticky top-0 z-40 flex items-center justify-center gap-3 border-b border-banner-line bg-banner px-3 py-1.5 text-xs font-medium text-banner-ink">
      <span>Sample data. Not connected to Lokips.</span>
      <label className="flex min-h-8 items-center gap-1.5">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={on}
          onChange={(event) => setSimulateErrors(event.target.checked)}
        />
        Simulate errors
      </label>
    </div>
  );
}
