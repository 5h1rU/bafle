import { Component } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import { AsyncResult } from "effect/reactivity";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { expect, onTestFinished, test } from "vite-plus/test";
import { CatalogQueries } from "../../src/ui/queries/catalogLayer.ts";
import { HomeFeed } from "../../src/ui/queries/HomeFeed.ts";
import { album } from "./catalogFixtures.ts";
import { WorkingCatalog, connectedTo } from "./catalogServer.ts";

// The catalog's queries reach the client the way the entry gives it
// (`src/ui/entry.ts`): the client is a platform Layer provided to the
// mount's Layer for the life of the app, and the queries a domain Layer the
// component that shows them provides (`Component.provide`), as the shell
// will (step 11). A component mounted so shows what the catalog answered.

/** A page that shows the titles of the albums Home recommends. */
const HomeTitles = Html.component({
  name: "HomeTitles",
  props: Schema.Struct({}),
  model: Schema.Struct({}),
  message: Schema.Never,
  queries: { home: { query: HomeFeed, args: () => ({}) } },
})
  .make({
    init: () => ({}),
    update: ($) => $.model,
    view: (h) =>
      h.section.attr("data-home", "").children(
        AsyncResult.match(h.queries.home, {
          onInitial: () => "waiting",
          onFailure: () => "failed",
          onSuccess: ({ value }) => value.albums.map(({ title }) => title).join(", "),
        }),
      ),
  })
  .pipe(Component.provide(CatalogQueries));

/** Resolves once `ready` holds, checked every frame, or rejects after `timeout` ms. */
const until = (ready: () => boolean, timeout = 3000): Promise<void> =>
  new Promise((resolve, reject) => {
    const started = performance.now();
    const check = () => {
      if (ready()) resolve();
      else if (performance.now() - started > timeout) reject(new Error("timed out"));
      else requestAnimationFrame(check);
    };
    check();
  });

test("a page that declares a catalog query shows what the client the entry provides answered", async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const scope = Effect.runSync(Scope.make());
  onTestFinished(async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void));
    container.remove();
  });
  // NOTE: as the entry mounts the app, `Layer.provide` on the mount's Layer,
  // built for as long as the test's Scope is open (spike 5a): provided to
  // the mount's Effect instead, the client would be closed as the mount
  // returned.
  const Main = BrowserHost.mount(HomeTitles, {}, container).pipe(
    Layer.provide(connectedTo(WorkingCatalog)),
  );
  await Effect.runPromise(Layer.buildWithScope(Main, scope));
  const shown = () => container.querySelector("[data-home]")?.textContent ?? null;
  await until(() => shown() !== "waiting" && shown() !== null);
  expect(shown()).toBe(album.title);
});
