import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { NAV_LINKS } from "@/lib/site";

export interface LegalSection {
  id: string;
  title: string;
  body: React.ReactNode;
}

interface LegalDocProps {
  eyebrow: string;
  title: string;
  effective: string;
  intro: string;
  sections: LegalSection[];
  contact?: React.ReactNode;
  currentPath: string;
}

export default function LegalDoc({
  eyebrow,
  title,
  effective,
  intro,
  sections,
  contact,
  currentPath,
}: LegalDocProps) {
  return (
    <>
      {/* Hero */}
      <section className="border-b border-border bg-gradient-to-b from-accent/40 to-background">
        <div className="mx-auto max-w-7xl px-6 pt-16 pb-12 md:pt-20 md:pb-16">
          <nav className="mb-10 flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Link to="/" className="hover:text-primary">About</Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="text-foreground">{eyebrow}</span>
          </nav>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
            {eyebrow}
          </p>
          <h1 className="mt-4 font-[Newsreader] text-3xl font-bold leading-[1.08] tracking-tight md:text-7xl">
            {title}
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground md:text-lg">
            {intro}
          </p>
          <p className="mt-8 inline-flex items-center gap-2 rounded-full border border-border bg-background px-4 py-2 font-mono text-xs">
            <span className="h-2 w-2 rounded-full bg-primary" />
            Effective: {effective}
          </p>
        </div>
      </section>

      {/* Body with sticky TOC */}
      <section className="mx-auto max-w-7xl px-6 py-12 md:py-20">
        <div className="grid gap-12 lg:grid-cols-[260px_1fr]">
          <aside className="lg:sticky lg:top-24 lg:h-fit">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
              Contents
            </p>
            <ol className="mt-4 space-y-2 text-sm">
              {sections.map((s, i) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById(s.id);
                      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className="flex gap-3 rounded-md px-2 py-1.5 leading-snug text-muted-foreground transition-colors hover:bg-accent hover:text-primary text-left w-full"
                  >
                    <span className="font-mono text-xs text-primary/70">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span>{s.title}</span>
                  </button>
                </li>
              ))}
            </ol>

            <div className="mt-10 rounded-2xl border border-border bg-accent/40 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Other documents
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                {NAV_LINKS.filter((l) => l.to !== currentPath).map((l) => (
                  <li key={l.to}>
                    <Link to={l.to} className="text-foreground hover:text-primary">
                      {l.label} →
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </aside>

          <article className="prose-legal max-w-3xl">
            {sections.map((s, i) => (
              <section
                key={s.id}
                id={s.id}
                className="scroll-mt-24 border-b border-border py-10 first:pt-0"
              >
                <p className="font-mono text-xs text-primary">
                  {String(i + 1).padStart(2, "0")}
                </p>
                <h2 className="mt-2 font-[Newsreader] text-2xl font-bold leading-tight md:text-4xl">
                  {s.title}
                </h2>
                <div className="mt-5 space-y-4 text-base leading-[1.75] text-foreground/85">
                  {s.body}
                </div>
              </section>
            ))}

            {contact && (
              <section className="mt-10 rounded-3xl border border-border bg-accent/40 p-6 md:p-8">
                {contact}
              </section>
            )}
          </article>
        </div>
      </section>
    </>
  );
}
