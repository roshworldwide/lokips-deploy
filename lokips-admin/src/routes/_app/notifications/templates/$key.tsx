import { createFileRoute } from "@tanstack/react-router";
import { TemplateEditPage } from "@/pages/template-edit";

export const Route = createFileRoute("/_app/notifications/templates/$key")({
  component: TemplateEditPage,
});
