import { Link, NavLink, useLocation } from "react-router-dom";
import { useEffect, useState, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { Menu, X, ArrowUpRight } from "lucide-react";
import { NAV_LINKS, ROUTES, SITE } from "@/lib/site";
const LOKIPS_LOGO = "https://skyagent-artifacts.skywork.ai/router/agent/2026-05-20/prod_agent_8bd59e16-9b5c-438f-9cae-37e1b2bfc2e6/WhatsApp%20Image%202026-05-20%20at%204.14.33%20PM_5f7c76854cf04a90868dd39b84bb0d7c.jpeg";
function LokipsMark({
  className = ""
}: {
  className?: string;
}) {
  return <img src={LOKIPS_LOGO} alt="Lokips logo" className={`${className} rounded-full object-cover`} loading="eager" decoding="async" />;
}
function MobileMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = useCallback((e: React.TouchEvent) => {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  }, []);
  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (!touchStart.current) return;
    const t = e.touches[0];
    const dx = t.clientX - touchStart.current.x;
    const dy = t.clientY - touchStart.current.y;
    if (dx < -60 && Math.abs(dy) < 80) onClose();
  }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", handler); document.body.style.overflow = ""; };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(<div className="fixed inset-0 z-[9999]" onTouchStart={onTouchStart} onTouchMove={onTouchMove}>
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="absolute right-0 top-0 h-full w-[85%] max-w-xs shadow-2xl overflow-y-auto" style={{ backgroundColor: "#ffffff", transform: "translateX(0)" }}>
        <div className="flex h-16 items-center justify-between border-b border-border px-6" style={{ backgroundColor: "#ffffff" }}>
          <span className="font-sans text-sm font-semibold text-muted-foreground">Menu</span>
          <button onClick={onClose} aria-label="Close menu" className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border">
            <X className="h-4 w-4" />
          </button>
        </div>
        <nav className="px-4 py-6" style={{ backgroundColor: "#ffffff" }}>
          <ul className="space-y-1">
            {NAV_LINKS.map(l => <li key={l.to}>
                <Link to={l.to} onClick={onClose} className="block rounded-xl px-4 py-3.5 text-base font-medium text-foreground hover:bg-accent">
                  {l.label}
                </Link>
              </li>)}
          </ul>
          <div className="mt-8 border-t border-border pt-6">
            <a href="https://lokips.com" target="_blank" rel="noreferrer" onClick={onClose} className="flex items-center justify-between gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground">
              <span>Visit lokips.com</span>
              <ArrowUpRight className="h-4 w-4" />
            </a>
          </div>
          {/* @section: mobile-menu-contact */}
          <div className="mt-8 space-y-1 border-t border-border pt-6">
            <p className="px-4 pb-2 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Contact</p>
            {[
              SITE.contact.support,
              SITE.contact.corporateSupport,
              SITE.contact.hrOffice,
              SITE.contact.services,
              SITE.contact.grievance,
            ].map((email) => (
              <a key={email} href={`mailto:${email}`} className="block break-all rounded-xl px-4 py-3 text-xs font-mono text-foreground/80 hover:bg-accent">
                {email}
              </a>
            ))}
          </div>
        </nav>
      </div>
    </div>, document.body);
}
function Header() {
  const [open, setOpen] = useState(false);
  return <header className="sticky top-0 z-40 w-full border-b border-border bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        <Link to={ROUTES.about} className="flex items-center gap-2.5">
          <LokipsMark className="h-7 w-7" />
          <div className="flex items-baseline gap-1.5">
            <span className="font-sans text-lg font-bold tracking-tight">Lokips</span>
            <span className="hidden text-sm text-muted-foreground sm:inline">about</span>
          </div>
        </Link>
        <nav className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map(l => <NavLink key={l.to} to={l.to} end={l.to === "/"} className={({
          isActive
        }: { isActive: boolean }) => `rounded-full px-4 py-2 text-sm font-medium transition-colors ${isActive ? "bg-accent text-primary" : "text-foreground/80 hover:bg-accent hover:text-foreground"}`}>
              {l.label}
            </NavLink>)}
        </nav>
        <div className="hidden items-center gap-3 md:flex">
          <a href="https://lokips.com" target="_blank" rel="noreferrer" className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-transform hover:-translate-y-px">
            Visit lokips.com
          </a>
        </div>
        <button aria-label="Toggle menu" onClick={() => setOpen(true)} className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border md:hidden">
          <Menu className="h-5 w-5" />
        </button>
      </div>
      <MobileMenu open={open} onClose={() => setOpen(false)} />
    </header>;
}
function Footer() {
  return <footer className="border-t border-border bg-background">
      <div className="mx-auto max-w-7xl px-6 py-16">
        <div className="grid grid-cols-2 gap-8 sm:gap-10 md:grid-cols-5">
          <div className="col-span-2">
            <Link to={ROUTES.about} className="flex items-center gap-2">
              <LokipsMark className="h-7 w-7" />
              <span className="font-sans text-lg font-bold tracking-tight">Lokips</span>
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">AI Directory & Networking Platfrom</p>
            
          </div>
          <div>
            <h4 className="text-sm font-semibold text-foreground">About</h4>
            <ul className="mt-4 space-y-3 text-sm">
              <li>
                <a href="https://lokips.com" target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-primary">
                  lokips.com
                </a>
              </li>
              <li>
                <a href="https://education.lokips.com" target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-primary">
                  Lokips Education
                </a>
              </li>
              <li>
                <a href="https://articles.lokips.com" target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-primary">
                  Lokips Articles
                </a>
              </li>
              {/* @section: about-developer-help-link */}
              <li>
                <a href="https://developerhelp.lokips.com" target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-primary">
                  Developer Help
                </a>
              </li>
              {/* @section: about-corporate-view-link */}
              <li>
                <a href="https://corporateview.lokips.com" target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-primary">
                  Corporate View
                </a>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-foreground">Legal</h4>
            <ul className="mt-4 space-y-3 text-sm">
              <li>
                <Link to={ROUTES.terms} className="text-muted-foreground hover:text-primary">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link to={ROUTES.privacy} className="text-muted-foreground hover:text-primary">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to={ROUTES.community} className="text-muted-foreground hover:text-primary">
                  Community Guidelines
                </Link>
              </li>
            </ul>
          </div>
          {/* @section: footer-contact */}
          <div>
            <h4 className="text-sm font-semibold text-foreground">Contact</h4>
            <ul className="mt-4 space-y-3 font-mono text-xs">
              {[
                SITE.contact.support,
                SITE.contact.corporateSupport,
                SITE.contact.hrOffice,
                SITE.contact.services,
                SITE.contact.grievance,
              ].map((email) => (
                <li key={email}>
                  <a href={`mailto:${email}`} className="break-all text-muted-foreground hover:text-primary">
                    {email}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="mt-12 flex flex-col items-start justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <p>© 2026 Lokips. All rights reserved.</p>
          <p className="font-mono">Effective: {SITE.effectiveDate}</p>
        </div>
      </div>
    </footer>;
}
export default function Layout({
  children
}: {
  children: React.ReactNode;
}) {
  const {
    pathname
  } = useLocation();
  useEffect(() => {
    window.scrollTo({
      top: 0,
      behavior: "auto"
    });
  }, [pathname]);
  return <div className="flex min-h-screen flex-col bg-background text-foreground antialiased">
      <Header />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>;
}