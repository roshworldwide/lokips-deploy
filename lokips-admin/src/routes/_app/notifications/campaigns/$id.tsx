import { createFileRoute } from "@tanstack/react-router";
import { CampaignPage } from "@/pages/campaign";

export const Route = createFileRoute("/_app/notifications/campaigns/$id")({
  component: CampaignPage,
});
