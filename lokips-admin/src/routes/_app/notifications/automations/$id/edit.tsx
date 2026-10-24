import { createFileRoute } from "@tanstack/react-router";
import { AutomationEditPage } from "@/pages/automation";

export const Route = createFileRoute("/_app/notifications/automations/$id/edit")({
  component: AutomationEditPage,
});
