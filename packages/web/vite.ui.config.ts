import tailwindcss from "@tailwindcss/vite";
import { type Connect, type Plugin, defineConfig } from "vite-plus";

// The Effect UI app, built and served beside the Foldkit app until the switch
// (`EFFECT_UI_MIGRATION.md`, step 19): its own page (`index-ui.html`), its own
// output (`dist-ui`) and its own port, with the one style sheet and the one
// `public/` both apps draw from. `vite.config.ts` stays the Foldkit app's,
// and the deploy's.

/** The page every address of the app is answered with. */
const PAGE = "/index-ui.html";

/**
 * Answers with the Effect UI app's page wherever Vite would answer with
 * `index.html`, the Foldkit app's, which stands beside it in the same root.
 *
 * NOTE: Vite's own fallback decides what is a page (any address that names
 * no file, for a request that takes HTML), and rewrites it to `/index.html`;
 * a middleware a plugin returns runs right after it and before the page is
 * read, in the dev server as in the preview, so it only has to say which
 * page that is.
 */
const servesPage = (): Plugin => {
  const toPage: Connect.NextHandleFunction = (request, _response, next) => {
    if (request.url === "/index.html") request.url = PAGE;
    next();
  };
  return {
    name: "bafle:serves-ui-page",
    configureServer: (server) => () => server.middlewares.use(toPage),
    configurePreviewServer: (server) => () => server.middlewares.use(toPage),
  };
};

/**
 * Where the Api is answered while the app is served here: the app Worker
 * that `pnpm dev` (`alchemy dev`) runs, which forwards `/api` to Bafle over
 * its service binding as the deployed one does (`src/worker.ts`). The app
 * asks `/api` on its own origin (`CatalogConnection` in `src/ui/entry.ts`),
 * and nothing here answers it: Vite's own fallback passes a POST on to a
 * 404. So `pnpm dev:ui`, and the preview of `build:ui`, need `pnpm dev`
 * running beside them, and send `/api` to it.
 *
 * NOTE: `alchemy dev` serves on 1337, and on the next port free when that
 * one is taken; it says which as it starts, and `BAFLE_DEV_APP` names it
 * then (`BAFLE_DEV_APP=http://localhost:1338 pnpm dev:ui`).
 */
const DEV_APP = process.env["BAFLE_DEV_APP"] ?? "http://localhost:1337";

/** `/api` and what is under it, sent on to the app Worker under its own name. */
const API_PROXY = { "/api": { target: DEV_APP, changeOrigin: true } };

export default defineConfig({
  plugins: [tailwindcss(), servesPage()],
  // NOTE: the Foldkit app's dev server is 1337 under `pnpm dev`, and 5173
  // under Vite alone; its preview is 4173.
  server: { port: 5183, strictPort: true, proxy: API_PROXY },
  preview: { port: 4183, strictPort: true, proxy: API_PROXY },
  // NOTE: one copy of Effect must be served, the one `@effect/ui` and
  // `@effect/ui-kit` import with the app (`pnpm why effect` names one,
  // 4.1.7). Nothing is excluded from pre-bundling here, so the scan from this
  // entry finds every bare import of Effect, the app's and the framework's,
  // and all of them go to the one pre-bundle. The Foldkit plugin excludes
  // `foldkit`, whose imports the scan then never sees, which is why
  // `vite.config.ts` lists Effect's barrels by hand; this app has no such
  // plugin.
  optimizeDeps: { entries: ["src/ui/entry.ts"] },
  // NOTE: a pre-bundle of its own. Both configs would otherwise write theirs
  // to `node_modules/.vite`, and they hash apart (their plugins differ), so
  // whichever server started second bundled again over the other's files,
  // under a Foldkit dev server still serving from them.
  cacheDir: "node_modules/.vite-ui",
  build: {
    outDir: "dist-ui",
    rolldownOptions: { input: "index-ui.html" },
  },
});
