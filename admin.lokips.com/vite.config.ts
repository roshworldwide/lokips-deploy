import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";

// Lokips Admin — TanStack Start, deployed to Netlify.
// The only runtime config is VITE_LOKIPS_API_URL (see .env.example).
export default defineConfig(({ command, isPreview }) => ({
  server: { port: 5173 },
  preview: { port: 4173 },
  resolve: { tsconfigPaths: true },
  plugins: [
    tailwindcss(),
    tanstackStart(),
    ...(command === "build" || isPreview ? [nitro({ preset: "netlify" })] : []),
    viteReact(),
  ],
}));
