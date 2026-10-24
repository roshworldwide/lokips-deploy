import { createFileRoute } from "@tanstack/react-router";
import { RevenuePage } from "@/pages/revenue";

export const Route = createFileRoute("/_app/revenue")({
  component: RevenuePage,
});
