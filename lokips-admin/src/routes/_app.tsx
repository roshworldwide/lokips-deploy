import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AppShell } from "@/components/shell";
import { SessionGate } from "@/components/session-gate";
import { parseAppSearch } from "@/lib/filters";

export const Route = createFileRoute("/_app")({
  validateSearch: parseAppSearch,
  component: function AppLayout() {
    return (
      <SessionGate>
        <AppShell>
          <Outlet />
        </AppShell>
      </SessionGate>
    );
  },
});
