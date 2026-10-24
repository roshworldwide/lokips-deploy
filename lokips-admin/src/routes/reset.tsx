import { createFileRoute } from "@tanstack/react-router";
import { ResetPage } from "@/pages/reset";

export const Route = createFileRoute("/reset")({
  validateSearch: (search: Record<string, unknown>): { token?: string } => ({
    token: typeof search.token === "string" && search.token ? search.token : undefined,
  }),
  component: ResetPage,
});
