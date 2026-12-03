import * as Axiom from "@alchemy.run/axiom";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as DomainCloudflare from "@alchemy.run/domain/Cloudflare";
import BafleWorker from "@bafle/server/BafleWorker";
import { release } from "@bafle/server/Release";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export default Alchemy.Stack(
  "Bafle",
  {
    // Axiom's are asked for its credentials only by a stage that sends its
    // telemetry there (one `AXIOM_TELEMETRY` names, in the server's `Telemetry`).
    providers: Layer.mergeAll(
      Cloudflare.providers(),
      DomainCloudflare.providers(),
      Axiom.providers(),
    ),
    // Every stage's state is kept in the account, in Alchemy's state store
    // (a Worker with a Durable Object, `alchemy-state-store`, where the
    // account's other stacks keep theirs, each under its name), so that CI and
    // this machine deploy the same stages and see what the other did. It was
    // kept on this machine (`.alchemy/state`) until 2026-12-03, and moved
    // by `scripts/move-state.ts`.
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    const bafle = yield* BafleWorker;
    // The release this deploy ships, on the version of each Worker
    // (`packages/server/src/Release.ts`).
    const version = yield* release;
    // The player, built with Vite. Its Worker serves the build and forwards
    // /api to Bafle, so the app and the Api share one origin.
    //
    // NOTE: the app is Effect UI's. `Foldkit` is the name of Alchemy's
    // resource, which builds any Vite app and needs nothing of Foldkit; it
    // stays until Alchemy releases `Website.EffectUI`, which takes its place.
    const app = yield* Cloudflare.Website.Foldkit("BafleApp", {
      rootDir: "packages/web",
      main: "src/worker.ts",
      env: { BAFLE: bafle },
      version,
      // Production (`--stage prod`) is served at bafle.app, a zone of the
      // same Cloudflare account: the custom domain brings its own DNS record
      // and certificate, and www only redirects to it. A hostname serves one
      // Worker, so every other stage detaches any domain (`null`) and keeps
      // its workers.dev address. `alchemy dev` ignores this.
      domain: stage === "prod" ? { name: "bafle.app", redirects: ["www.bafle.app"] } : null,
      assets: {
        runWorkerFirst: ["/api", "/api/*"],
        // The app has its own routes (/new, /search): a path with no file
        // behind it serves index.html, and the app's router takes it from there.
        notFoundHandling: "single-page-application",
      },
    });
    return { api: bafle.url.as<string>(), app: app.url.as<string>() };
  }),
);
