import { createFileRoute } from "@tanstack/react-router";
import { TeamPage } from "@/pages/more";

export const Route = createFileRoute("/_app/team")({
  component: TeamPage,
});
