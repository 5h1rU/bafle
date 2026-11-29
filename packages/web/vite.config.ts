import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite-plus";

// The app as it is deployed, and as `alchemy dev` serves it: `index.html`,
// whose script is the Effect UI entry. The Foldkit app is no longer built.
// Its tests still are, and what they need is in `vitest.config.ts`.
export default defineConfig({
  plugins: [tailwindcss()],
  // NOTE: one copy of Effect must be served, the one `@effect/ui` and
  // `@effect/ui-kit` import with the app. Nothing is excluded from
  // pre-bundling, so the scan from this entry finds every bare import of
  // Effect, the app's and the framework's, and all of them go to the one
  // pre-bundle.
  optimizeDeps: { entries: ["src/ui/entry.ts"] },
});
