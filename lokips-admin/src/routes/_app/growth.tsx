import { createFileRoute } from "@tanstack/react-router";
import { GrowthPage } from "@/pages/growth";

export const Route = createFileRoute("/_app/growth")({
  component: GrowthPage,
});
