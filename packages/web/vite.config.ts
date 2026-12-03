import { DevToolsVite } from "@effect/ui-devtools/node";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite-plus";

/**
 * Effect UI's devtools server, beside `vp dev` and nowhere else: the plugin
 * leaves a build and the tests alone. It keeps a copy of the app's message
 * log and answers an agent's questions about it over MCP, at the address
 * `.mcp.json` names. The page learns that address from a `<meta>` tag the
 * plugin adds, which `DevTools.layer` reads (`DevLog` in `src/entry.ts`).
 *
 * NOTE: the panel is on: the entry provides it (`DevLog`). What is off here
 * is the plugin's own way of adding it, and its hot reload. Both reach a
 * root through what `BrowserHost.mount` does round it, and the shell is
 * mounted with `Renderer.mount` (`src/entry.ts`, "The host"). Left on, the
 * overlay would be attached to no root and then put away by the entry's, and
 * hot reload would add to every component's module a handler that finds no
 * root to redraw and reloads the page, as Vite does already.
 */
const devTools = DevToolsVite.plugin({ overlay: false, hot: false });

// The app as it is deployed, and as `alchemy dev` serves it: `index.html`,
// whose script is `src/entry.ts`.
export default defineConfig({
  plugins: [tailwindcss(), devTools],
  // The release the build is of, as the deploy scripts name it with `git
  // describe` (`BAFLE_RELEASE`, package.json), so that what the app sends
  // says which release it came from (`src/telemetry.ts`). It is written into
  // the script, so each release is a script of its own; empty while the app
  // is worked on and in the tests.
  define: { "import.meta.env.BAFLE_RELEASE": JSON.stringify(process.env["BAFLE_RELEASE"] ?? "") },
  // NOTE: one copy of Effect must be served, the one Effect UI (`effect/ui`)
  // and the devtools import with the app. Nothing is excluded from
  // pre-bundling, so the scan from this entry finds every bare import of
  // Effect, the app's and the framework's, and all of them go to the one
  // pre-bundle.
  optimizeDeps: { entries: ["src/entry.ts"] },
});
