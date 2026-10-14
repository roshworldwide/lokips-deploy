# Corporate View — `corporateview.lokips.com/`

**Last verified:** 2026-09-27 · Vite + React + Tailwind v4, 67 files

The public-facing side of **Corporate View** — Lokips' résumé / professional
profile feature. Backed by `backend/src/routes/professional.routes.ts` and the
`user_professional` table.

```
src/App.tsx        the page (single-file JSX by design — see below)
src/ats.ts         ATS résumé scoring  (+ ats.test.ts)
src/logos.ts       company logos       (+ logos.test.ts)
api/jaggu-ai.ts    serverless AI endpoint
api/profile-meta.ts serverless per-profile meta tags
```

## It's a Lovable "Lite-mode" scaffold — conventions differ

`AGENTS.md` here documents a deliberately unusual setup wired for the Lovable
visual editor via `lovable-tagger` (`data-lov-*` attributes anchor edits to JSX
elements). Its rules, which override normal instincts:

- **Write the page as JSX in `src/App.tsx`**, mounted from `src/main.tsx`.
- **`index.html` is a thin shell.** Don't inline page markup there —
  `componentTagger` cannot tag raw HTML, so anything you put in `index.html`
  becomes invisible to the editor.
- **Do not create `tailwind.config.ts`.** Tailwind v4 via `@tailwindcss/vite`;
  register custom colours in `@theme inline` inside `src/index.css` **before**
  their `bg-*` / `text-*` / `border-*` utilities become valid.

Ignoring these doesn't break the build — it breaks the visual editor, quietly.

## Build it

```bash
cd corporateview.lokips.com
pnpm install
pnpm dev      # vite --host 0.0.0.0
pnpm build
```

## Real logic worth knowing

Unlike the other satellites, this one has actual tested logic:
`src/ats.ts` (ATS résumé scoring) and `src/logos.ts`, each with a colocated
`.test.ts`. **Run those tests when you touch either.**

`api/profile-meta.ts` generates per-profile meta tags — conceptually the same
job the root [edge.md](edge.md) middleware does for the main app, but
independently implemented. If you change how profiles are shared, check both.

## Gotchas

- **Build artefacts and QA scratch are committed here.** `s.tgz`, `qa_downloads/`,
  `qa_renders/`, `qa_services/`, and `lokips-corporate-view-jaggu-ai.pdf` are all
  tracked. They're clutter, not inputs — but confirm with the owner before
  deleting, since the PDF may be a spec (compare the root tools PDF, which *is* a
  real input).
- **`api/jaggu-ai.ts`** is an AI endpoint with a project-specific name and no
  documentation here. Read it before changing; its provider and key handling are
  not covered by the main backend's `env.ts`.
- Depends on the main API for professional-profile data, so it **is** exposed to
  backend contract changes — unlike the other satellites. See
  [backend.md](backend.md) (`professional.routes.ts`, 634 lines).
- `netlify.toml` (2026-10-14) holds the build + SPA fallback. **`api/profile-meta.ts`
  and `api/jaggu-ai.ts` are still Vercel functions (`@vercel/node`) and do nothing
  on Netlify** — port to `netlify/functions/` before cutover or `/@user` previews
  and Jaggu AI are lost.

## Related

[backend.md](backend.md) for `professional.routes.ts` and the résumé pipeline ·
[edge.md](edge.md) for the parallel meta-tag implementation.
