import { createFileRoute } from "@tanstack/react-router";
import { Shell } from "@/components/lokips/shell";
import { DropsProvider } from "@/lib/drops/store";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <DropsProvider>
      <Shell />
    </DropsProvider>
  );
}
