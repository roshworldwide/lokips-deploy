import { createFileRoute } from "@tanstack/react-router";
import { NewAutomationPage } from "@/pages/automation";

export const Route = createFileRoute("/_app/notifications/automations/new")({
  component: NewAutomationPage,
});
