import { createFileRoute } from "@tanstack/react-router";
import { NewCampaignPage } from "@/pages/campaign";

export const Route = createFileRoute("/_app/notifications/campaigns/new")({
  component: NewCampaignPage,
});
