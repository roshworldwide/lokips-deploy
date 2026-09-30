# `stanhartley.com/` — not part of Lokips

**Last verified:** 2026-09-27 · Plain static HTML, 23 files

**This is the founder's personal website. It is not a Lokips product surface.**
It happens to live in this monorepo; nothing in Lokips depends on it and it
depends on nothing in Lokips.

```
index.html  contact.html  services.html  team.html
assets/  favicon.ico  robots.txt  sitemap.xml
```

No `package.json`, no build step, no framework. Four hand-written pages.

## Why it's documented here

Only so that the next person who finds it knows to leave it alone. It's the kind
of directory someone "tidies up" into the main app's conventions, or mistakes for
a Lokips marketing page and edits accordingly.

## Rules

- **Don't touch it as part of a Lokips change.** It should never appear in the
  same commit as a `src/` or `backend/` change.
- **Don't apply Lokips conventions to it** — not the design system, not Tailwind,
  not the shared components, not the CSP in the root `vercel.json`.
- **Don't delete it** without asking the owner. It's someone's live personal site,
  whatever its filing looks like.
- The context rule in [`../CLAUDE.md`](../CLAUDE.md) still applies if you do change
  it deliberately: update this file.

## Consider

Extracting it to its own repository would remove a standing source of confusion.
That's an owner decision, not a cleanup task — the user is the founder, so ask
rather than assume.
