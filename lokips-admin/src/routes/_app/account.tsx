import { createFileRoute } from "@tanstack/react-router";
import { AccountPage } from "@/pages/more";

export const Route = createFileRoute("/_app/account")({
  component: AccountPage,
});
