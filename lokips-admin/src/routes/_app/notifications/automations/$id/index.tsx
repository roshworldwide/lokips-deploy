import { createFileRoute } from "@tanstack/react-router";
import { AutomationDetailPage } from "@/pages/automation";

export const Route = createFileRoute("/_app/notifications/automations/$id/")({
  component: AutomationDetailPage,
});
