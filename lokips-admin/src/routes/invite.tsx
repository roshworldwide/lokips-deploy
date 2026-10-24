import { createFileRoute } from "@tanstack/react-router";
import { InvitePage } from "@/pages/invite";

/**
 * Top level, NOT under `_app` (spec 10.5): there is no session yet, so the
 * signed-in layout's gate would bounce the invitee to /login and the link
 * would never work.
 */
export const Route = createFileRoute("/invite")({
  validateSearch: (search: Record<string, unknown>): { token?: string } => ({
    token: typeof search.token === "string" && search.token ? search.token : undefined,
  }),
  component: InvitePage,
});
