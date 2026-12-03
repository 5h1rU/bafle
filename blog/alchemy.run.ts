import * as Cloudflare from "@alchemy.run/cloudflare";
import { release } from "@bafle/server/Release";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";

// THE BLOG, A STACK OF ITS OWN
//
// What is written about Bafle is published at blog.bafle.app, apart from the
// app: `blog/site` is served as it is, with no build and no Worker script.
//
// It is another origin because the app's service worker answers every
// navigation of bafle.app and keeps what comes back as the app's shell, and
// the app's manifest claims every address there for the installed app. An
// article under bafle.app/blog would be kept as the shell by whoever read it.
//
// It is another stack so that an article is published by itself: a deploy of
// `alchemy.run.ts` ships the app's two Workers from the working tree, and this
// one ships neither (`pnpm deploy:blog`).

export default Alchemy.Stack(
  "BafleBlog",
  {
    providers: Cloudflare.providers(),
    // Kept in the account, as the app's is (`alchemy.run.ts`).
    state: Cloudflare.state(),
  },
  Effect.gen(function* () {
    const stage = yield* Alchemy.Stage;
    // The release the deploy ships, as the app's Workers carry it: an
    // article is published from any commit of main, so this is most often
    // the last version and the commits since (`git describe`).
    const version = yield* release;
    const blog = yield* Cloudflare.Worker("Blog", {
      // An article is a folder with its own `index.html` and the files it
      // names beside it, by relative addresses: it is read at its folder's
      // address with the slash, where the one without it is redirected to.
      // The root leads to the latest article (`blog/site/_redirects`).
      assets: { directory: "blog/site" },
      // Production (`--stage prod`) is served at blog.bafle.app, in the zone
      // the app's domain is in. Every other stage keeps its workers.dev
      // address, as the app's does.
      domain: stage === "prod" ? "blog.bafle.app" : null,
      // Beside the app's `alchemy dev`, which takes 1337 and the one after.
      dev: { port: 4321 },
      version,
    });
    return { blog: blog.url.as<string>() };
  }),
);
