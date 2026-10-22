import { createFileRoute } from "@tanstack/react-router";
import { EngagementPage } from "@/pages/engagement";

export const Route = createFileRoute("/_app/engagement")({
  component: EngagementPage,
});
