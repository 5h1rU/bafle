import * as Config from "effect/Config";
import * as Effect from "effect/Effect";

// RELEASES
//
// What a deploy ships is named by git, with `git describe --tags --match
// "v*"`: on a commit that was released it is the version's tag itself
// (`v1.4.0`), and on any other it is the last release, how many commits came
// after it and the commit (`v1.4.0-3-g1a2b3c4`). The deploy scripts put that
// name in `BAFLE_RELEASE` (package.json), and every Worker of the two stacks
// carries it on the version Cloudflare keeps of each upload, as the version's
// tag, with a message beside it. Both are seen in the dashboard (the Worker's
// Deployments) and in `wrangler versions list`, which is how a version that
// is live is told from the one before it, and what a rollback names.
//
// A version is cut by the Release workflow and nowhere else
// (`.github/workflows/release.yml`), and production ships nothing but a
// version (`.github/workflows/deploy.yml`).

/**
 * The release a deploy ships, as `git describe` names it. Empty when nothing
 * names it (`alchemy dev`, or `alchemy deploy` run by itself), and then the
 * version Cloudflare keeps carries no tag and no message.
 */
export const BAFLE_RELEASE = Config.String("BAFLE_RELEASE").pipe(Config.withDefault(""));

/**
 * What is said of the release beside its tag: in CI, the workflow and who ran
 * it. When it is empty the message is the release's own name.
 */
export const BAFLE_RELEASE_MESSAGE = Config.String("BAFLE_RELEASE_MESSAGE").pipe(
  Config.withDefault(""),
);

/** What Cloudflare keeps of a version's message, at most, in bytes. */
const MESSAGE_BYTES = 100;

/** `text`, cut where it fits in `bytes` of UTF-8 and never inside a character. */
const fitted = (text: string, bytes: number): string => {
  const encoder = new TextEncoder();
  let fit = "";
  for (const character of text) {
    if (encoder.encode(fit + character).length > bytes) break;
    fit += character;
  }
  return fit;
};

/**
 * The annotations of the version a deploy uploads (a Worker's `version`, with
 * no `traffic`, which leaves the deploy at 100%), or nothing when no release
 * is named.
 *
 * NOTE: it is read where the Worker's props are, which Alchemy resolves as it
 * deploys and again as the Worker starts: there the environment names no
 * release, and the default keeps the read from failing.
 */
export const release: Effect.Effect<
  { readonly tag: string; readonly message: string } | undefined,
  Config.ConfigError
> = Effect.gen(function* () {
  const tag = (yield* BAFLE_RELEASE).trim();
  if (tag === "") return undefined;
  const message = (yield* BAFLE_RELEASE_MESSAGE).trim();
  return { tag, message: fitted(message === "" ? `Bafle ${tag}` : message, MESSAGE_BYTES) };
});
