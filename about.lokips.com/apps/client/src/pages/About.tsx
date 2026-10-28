import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { ROUTES, SITE } from "@/lib/site";

export default function About() {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-border">
        <div
          className="absolute inset-0 -z-10 opacity-60"
          style={{
            background:
              "radial-gradient(60% 50% at 50% 0%, color-mix(in srgb, var(--primary) 14%, transparent), transparent 70%)",
          }}
        />
        <div className="mx-auto max-w-7xl px-6 pt-24 pb-28 md:pt-32 md:pb-36">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-1.5 w-12 rounded-full bg-primary" />
            <p className="font-mono text-xs uppercase tracking-[0.22em] text-primary">
              About
            </p>
          </div>
          {/* @section: hero-title */}
          <h1 className="mt-8 max-w-5xl font-[Newsreader] text-4xl font-bold leading-[1.05] tracking-tight md:text-[88px] md:leading-[0.96]">
            Microblogging &amp; AI Platform
          </h1>
          <div className="mt-8 max-w-2xl text-lg leading-relaxed text-muted-foreground md:text-xl">
            <p className="font-semibold text-foreground">
              Lokips – Microblogging &amp; AI Platform
            </p>
            <p className="mt-3">
              Lokips is a Microblogging &amp; AI platform owned by Stan Hartley , where
              Users Can Post , Connect with people , Browse &amp; Upload AI tools at Web
              Network , An integrated AI Platform.
            </p>
          </div>
        </div>
      </section>

      {/* @section: what-is-lokips */}
      <section id="mission" className="border-b border-border">
        <div className="mx-auto grid max-w-7xl gap-12 px-6 py-24 md:grid-cols-12 md:gap-16">
          <div className="md:col-span-4">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
              01 — What is Lokips?
            </p>
          </div>
          <div className="md:col-span-8">
            <h2 className="font-[Newsreader] text-3xl font-bold leading-tight md:text-5xl">
              Lokips – Microblogging &amp; AI Platform
            </h2>
            <p className="mt-6 text-lg leading-relaxed text-foreground/85 md:text-xl">
              Lokips is a Microblogging &amp; AI platform owned by Stan Hartley , where
              Users Can Post , Connect with people , Browse &amp; Upload AI tools at Web
              Network , An integrated AI Platform.
            </p>

            <div className="mt-10 space-y-7">
              <div className="flex gap-4">
                <span className="mt-1 text-xl font-bold text-primary" aria-hidden="true">•</span>
                <div>
                  <h3 className="text-lg font-bold text-foreground md:text-xl">
                    Web Network (AI Platform)
                  </h3>
                  <p className="mt-2 text-base leading-relaxed text-foreground/80 md:text-lg">
                    Search any query in natural language. Get AI insights, step-by-step
                    guidance, and ranked AI tools &amp; projects that help you build faster.
                  </p>
                </div>
              </div>

              <div className="flex gap-4">
                <span className="mt-1 text-xl font-bold text-primary" aria-hidden="true">•</span>
                <div>
                  <h3 className="text-lg font-bold text-foreground md:text-xl">
                    Upload &amp; Collaborate
                  </h3>
                  <p className="mt-2 text-base leading-relaxed text-foreground/80 md:text-lg">
                    Upload your AI tools or projects privately, invite collaborators,
                    get feedback, and publish them on the Web Network when ready.
                  </p>
                </div>
              </div>
            </div>

            <p className="mt-10 text-lg font-semibold text-foreground md:text-xl">
              Lokips provide Services including:
            </p>
            <div className="mt-6 space-y-7">
              <div className="flex gap-4">
                <span className="mt-1 text-xl font-bold text-primary" aria-hidden="true">•</span>
                <div>
                  <h3 className="text-lg font-bold text-foreground md:text-xl">
                    Developer Help
                  </h3>
                  <p className="mt-2 text-base leading-relaxed text-foreground/80 md:text-lg">
                    Get quick help within 15 mins when you’re stuck while building
                    projects — without waiting days for freelancers.
                  </p>
                </div>
              </div>

              <div className="flex gap-4">
                <span className="mt-1 text-xl font-bold text-primary" aria-hidden="true">•</span>
                <div>
                  <h3 className="text-lg font-bold text-foreground md:text-xl">
                    Startup up consultation:
                  </h3>
                  <p className="mt-2 text-base leading-relaxed text-foreground/80 md:text-lg">
                    Consultant services to Early stage founders on growth , audits &amp;
                    Compliances.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Mission — dark callout */}
      <section className="border-b border-border bg-foreground text-background">
        <div className="mx-auto max-w-7xl px-6 py-24">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
            02 — Core Mission
          </p>
          <h2 className="mt-4 font-[Newsreader] text-3xl font-bold leading-tight md:text-6xl">
            Empower adoption of technology in every aspect of day-to-day life of
            humans.
          </h2>
        </div>
      </section>

      {/* @section: web-network */}
      <section className="border-b border-border">
        <div className="mx-auto grid max-w-7xl gap-10 px-6 py-24 md:grid-cols-12 md:gap-16">
          <div className="md:col-span-4">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
              03 — Web Network
            </p>
            <h2 className="mt-4 font-[Newsreader] text-3xl font-bold leading-tight md:text-5xl">
              AI-powered tool discovery for every task.
            </h2>
          </div>
          <div className="md:col-span-8">
            <div className="space-y-5 text-base leading-relaxed text-foreground/80 md:text-lg">
              <p>
                Lokips Web Network is an AI-powered tool discovery feature that
                helps users find the right AI tools for any task.
              </p>
              <p>
                Unlike traditional directories, Web Network understands natural
                language queries and delivers three things: a clear AI Insight
                explaining the request, a practical step-by-step guide on how to
                achieve the goal, and a ranked list of relevant AI tools and projects.
              </p>
              <p>
                Creators and developers can upload their own AI tools and projects,
                collaborate with others, receive feedback, and earn through
                impression-based revenue sharing.
              </p>
              <p>
                Whether you want to build something with AI or discover the best
                tools available, Lokips Web Network acts as a smart AI search engine
                and collaborative workspace for the entire AI ecosystem.
              </p>
            </div>
            <a
              href="https://www.lokips.com"
              target="_blank"
              rel="noreferrer"
              className="mt-8 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5"
            >
              Web Network
              <ArrowRight className="h-4 w-4" />
            </a>
          </div>
        </div>
      </section>

      {/* @section: developer-help */}
      <section className="border-b border-border bg-accent/30">
        <div className="mx-auto grid max-w-7xl gap-10 px-6 py-24 md:grid-cols-12 md:gap-16">
          <div className="md:col-span-4">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
              04 — Developer Help
            </p>
            <h2 className="mt-4 font-[Newsreader] text-3xl font-bold leading-tight md:text-5xl">
              Developer Help is Lokips’ instant developer consultation service.
            </h2>
          </div>
          <div className="md:col-span-8">
            <div className="space-y-5 text-base leading-relaxed text-foreground/80 md:text-lg">
              <p>
                When you’re stuck with bugs, errors, version issues, or any technical
                problem while building, or you want to build a project , app or website
                and don’t have technical knowledge, you can connect with an expert
                developer within minutes — starting at just ₹199.
              </p>
              <p>
                Unlike freelancers who take days to respond or agencies that charge
                high fees, Developer Help gives you fast, affordable, and practical
                solution so you can keep building without delays , help non technical
                founders throughout the project building untill launched.
              </p>
            </div>
            <a
              href="https://developerhelp.lokips.com"
              target="_blank"
              rel="noreferrer"
              className="mt-8 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5"
            >
              Developer Help
              <ArrowRight className="h-4 w-4" />
            </a>
          </div>
        </div>
      </section>

      {/* Resources / Legal cards */}
      <section className="border-b border-border">
        <div className="mx-auto max-w-7xl px-6 py-24">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
            05 — Resources
          </p>
          <h2 className="mt-3 max-w-3xl font-[Newsreader] text-3xl font-bold leading-tight md:text-5xl">
            Read the fine print.
          </h2>
          <div className="mt-10 grid gap-5 md:gap-6 md:grid-cols-3">
            {[
              {
                to: ROUTES.terms,
                tag: "Document",
                title: "Terms of Service",
                body: "The agreement that governs your use of Lokips — accounts, microblogging, AI tools, services, advertising, and revenue sharing.",
              },
              {
                to: ROUTES.privacy,
                tag: "Document",
                title: "Privacy Policy",
                body: "How we collect, use, and safeguard your information — plus your rights under the DPDP Act, 2023.",
              },
              {
                to: ROUTES.community,
                tag: "Document",
                title: "Community Guidelines",
                body: "The rules that keep Lokips safe, respectful, and productive for builders, creators, and companies.",
              },
            ].map((c) => (
              <Link
                key={c.to}
                to={c.to}
                className="group flex h-full flex-col justify-between rounded-3xl border border-border bg-background p-6 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-[0_20px_60px_-30px_color-mix(in_srgb,var(--primary)_50%,transparent)] md:p-8"
              >
                <div>
                  <p className="font-mono text-xs uppercase tracking-[0.18em] text-primary">
                    {c.tag}
                  </p>
                  <h3 className="mt-4 font-[Newsreader] text-2xl font-bold leading-snug">
                    {c.title}
                  </h3>
                  <p className="mt-3 text-base leading-relaxed text-muted-foreground">
                    {c.body}
                  </p>
                </div>
                <span className="mt-8 inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
                  Read document
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Contact CTA */}
      <section className="bg-foreground text-background">
        <div className="mx-auto flex max-w-7xl flex-col gap-10 px-6 py-24 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
              Get in touch
            </p>
            <h2 className="mt-3 font-[Newsreader] text-3xl font-bold leading-tight md:text-6xl">
              Questions, partnerships, or press?
            </h2>
            <p className="mt-6 text-base text-background/80 md:text-lg">
              Reach the right team directly. We respond within one business day.
            </p>
          </div>
          {/* @section: get-in-touch-emails */}
          <div className="grid w-full grid-cols-1 gap-3 font-mono md:grid-cols-2 lg:max-w-3xl lg:grid-cols-2">
            {[
              ["Support", SITE.contact.support],
              ["Corporate Support", SITE.contact.corporateSupport],
              ["HR Office", SITE.contact.hrOffice],
              ["Services", SITE.contact.services],
              ["Grievance", SITE.contact.grievance],
            ].map(([label, email]) => (
              <a
                key={email}
                href={`mailto:${email}`}
                className="group flex min-w-0 flex-col gap-1 rounded-full border border-background/20 bg-background/5 px-4 py-3 transition-colors hover:border-primary"
              >
                <span className="text-[10px] uppercase tracking-wide text-background/50 group-hover:text-primary/70">
                  {label as string}
                </span>
                <span className="break-all text-xs text-background/90 group-hover:text-primary">
                  {email as string}
                  <span className="ml-1.5 inline-block transition-transform group-hover:translate-x-0.5">→</span>
                </span>
              </a>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
