// MOVING THE STATE INTO THE ACCOUNT
//
// Run once, from the machine that deployed the stages until now: it copies
// every stage of the two stacks (`Bafle` and `BafleBlog`) from where this
// machine kept them (`.alchemy/state`) into Alchemy's state store in the
// Cloudflare account, which the stacks read from `Cloudflare.state()` on.
// Without it the first deploy that reads the store finds no stage, and makes
// every resource again under new names: Workers, KV namespaces and Durable
// Objects with nothing in them.
//
// NOTE: Alchemy has `alchemy state migrate` for this, and in 2.0.0-beta.87
// the Cloudflare store does not take it ("does not replace another store").
// This does what it would, by the store's own API.
//
//   pnpm exec alchemy state bootstrap   # makes the store, keeps its token
//   node scripts/move-state.ts          # says what it would copy
//   node scripts/move-state.ts --yes    # copies it
//
// A stage the store has already is left as it is there, and said so: it is
// never overwritten. `.alchemy/state` is left as it was, and is the way back.

import * as NodeServices from "@effect/platform-node/NodeServices";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { makeHttpStateStore, makeLocalState } from "alchemy/State";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** The stacks whose stages are moved: the app's and the blog's. */
const STACKS = ["Bafle", "BafleBlog"];

/** The store `Cloudflare.state()` names when it is given no name. */
const STORE = "alchemy-state-store";

const write = process.argv.includes("--yes");

/**
 * Where `alchemy state bootstrap` keeps the store's address and token, for
 * the profile in use.
 */
const credentials = () => {
  const home = process.env["ALCHEMY_HOME"] || join(homedir(), ".alchemy");
  const profile = process.env["ALCHEMY_PROFILE"] || "default";
  const file = join(home, "profiles", profile, "state-stores", "cloudflare.json");
  const kept: { stores?: Record<string, { url: string; authToken: string }> } = JSON.parse(
    readFileSync(file, "utf8"),
  );
  const store = kept.stores?.[STORE];
  if (store === undefined) {
    throw new Error(`${file} has no '${STORE}'. Run \`pnpm exec alchemy state bootstrap\` first.`);
  }
  return store;
};

const program = Effect.gen(function* () {
  const { url, authToken } = credentials();
  const local = yield* makeLocalState();
  const account = yield* makeHttpStateStore({ url, authToken, id: "cloudflare-http" });
  yield* Console.log(`From .alchemy/state into ${url}`);

  for (const stack of STACKS) {
    for (const stage of yield* local.listStages(stack)) {
      const resources = yield* local.list({ stack, stage });
      const there = yield* account.list({ stack, stage });
      if (there.length > 0) {
        yield* Console.log(`${stack}/${stage}: in the store already, left as it is there`);
        continue;
      }
      yield* Console.log(`${stack}/${stage}: ${resources.length} resources`);
      if (!write) continue;
      for (const fqn of resources) {
        const value = yield* local.get({ stack, stage, fqn });
        if (value !== undefined) yield* account.set({ stack, stage, fqn, value });
      }
      const output = yield* local.getOutput({ stack, stage });
      if (output !== undefined) yield* account.setOutput({ stack, stage, value: output });
    }
  }

  yield* Console.log(write ? "Moved." : "Nothing was written: run it again with --yes.");
});

NodeRuntime.runMain(
  program.pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, FetchHttpClient.layer))),
);
