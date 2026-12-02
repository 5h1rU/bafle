import { Component, Query, UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { AsyncResult } from "effect/reactivity";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { describe, expect, onTestFinished, test } from "vite-plus/test";

// Spike 5g (`EFFECT_UI_MIGRATION.md`, step 5): navigation rule 8 on Effect
// UI's own cache. A debounced query entry at a term whose result is cached
// and never stale by age (`staleTime: "Infinity"`) shows that result at once,
// with no wait for the debounce and no fetch, because the debounce applies
// only to args that would fetch (`effect/src/ui/internal/queryRun.ts:485-523`,
// `wouldFetch` at `:515-523`). The tree is mounted with the real
// `BrowserHost` in the real browser, on real timers.

/** How long the entry waits for the term to hold still. */
const DEBOUNCE = 300;

/** How long the fake catalog takes to answer. */
const ANSWER = 100;

/** Enough to be sure nothing more is coming after a term holds still. */
const SETTLED = DEBOUNCE + ANSWER + 200;

/** What a search finds for a term: two songs named after it. */
const songsOf = (term: string): ReadonlyArray<string> => [`${term} one`, `${term} two`];

/**
 * A search box over a query `SearchCatalog` kept for `staleTime`, and the
 * calls its fetcher was asked, each with the moment it was asked.
 *
 * NOTE: `"Infinity"` is a `Duration.Input` (`effect/src/Duration.ts:203-210`),
 * and the definition takes it: `nonNegative` gives `Infinity` milliseconds
 * (`effect/src/ui/Query.ts:2584-2596`), so an entry is never stale by age
 * (`Query.ts:5394`, `now() - settledAt >= staleMs`).
 */
const searchBoxKeptFor = (staleTime: Duration.Input) => {
  const calls: Array<{ readonly term: string; readonly at: number }> = [];

  class SearchCatalog extends Query.Service<SearchCatalog>()("spike/SearchCatalog", {
    args: { term: Schema.String },
    success: Schema.Array(Schema.String),
    staleTime,
    idleTimeToLive: "Infinity",
  }) {
    static readonly layer = this.toLayer(({ term }) =>
      Effect.sync(() => calls.push({ term, at: performance.now() })).pipe(
        Effect.andThen(Effect.sleep(Duration.millis(ANSWER))),
        Effect.as(songsOf(term)),
      ),
    );
  }

  const SearchBoxMessage = UiSchema.TaggedEnum({
    UpdatedTerm: { term: Schema.String },
  });

  const SearchBox = Html.component({
    name: "SearchBox",
    props: Schema.Struct({}),
    model: Schema.Struct({ term: Schema.String }),
    message: SearchBoxMessage,
    queries: {
      results: {
        query: SearchCatalog,
        // An empty field asks nothing, so the first term typed is a change
        // of args after mount, and waits for the debounce as typing does.
        args: ({ model }) => (model.term === "" ? undefined : { term: model.term }),
        debounce: `${DEBOUNCE} millis`,
      },
    },
  }).make({
    init: () => ({ term: "" }),
    update: ($, message) =>
      SearchBoxMessage.match(message, {
        UpdatedTerm: ({ term }) => $.evolve({ term }),
      }),
    view: (h, model) =>
      h.section(
        h.input
          .attrs({ type: "search", "aria-label": "Search" })
          .value(model.term)
          .on("input", ({ value }) => SearchBoxMessage.UpdatedTerm({ term: value })),
        AsyncResult.match(h.queries.results, {
          onInitial: ({ waiting }) =>
            h.p
              .attrs({ "data-state": "Initial", "aria-busy": waiting ? "true" : "false" })
              .children("…"),
          onFailure: () => h.p.attr("data-state", "Failure").children("Couldn't search"),
          onSuccess: ({ value, waiting }) =>
            h.ul
              .attrs({ "data-state": "Success", "aria-busy": waiting ? "true" : "false" })
              .children(value.map((song) => h.li.key(song).children(song))),
        }),
      ),
  });

  // NOTE: provided on the component, as the app's pages provide their
  // queries, so the fetcher lives as long as the tree. Provided to the mount
  // Effect instead (`Effect.provide`), its Layer is closed as soon as the
  // mount returns (`closeBuild`, `effect/src/ui/Query.ts:2909-2916`), and
  // the cache then never runs the fetcher.
  return { calls, SearchBox: SearchBox.pipe(Component.provide(SearchCatalog.layer)) };
};

/** What the box shows: the result's state, whether it is busy, and the songs listed. */
interface Shown {
  readonly state: string | null;
  readonly busy: string | null;
  readonly songs: ReadonlyArray<string>;
}

const mounted = async (staleTime: Duration.Input) => {
  const { calls, SearchBox } = searchBoxKeptFor(staleTime);
  const container = document.createElement("div");
  document.body.append(container);
  const scope = Effect.runSync(Scope.make());
  onTestFinished(async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void));
    container.remove();
  });
  await Effect.runPromise(
    BrowserHost.mountEffect(SearchBox, {}, container).pipe(Scope.provide(scope)),
  );

  const shown = (): Shown => {
    const result = container.querySelector("[data-state]");
    return {
      state: result?.getAttribute("data-state") ?? null,
      busy: result?.getAttribute("aria-busy") ?? null,
      songs: Array.from(container.querySelectorAll("li"), (li) => li.textContent),
    };
  };

  /** Types `term` into the field, as the browser sends it, and says when. */
  const type = (term: string): number => {
    const input = container.querySelector("input");
    if (input === null) throw new Error("the search box has no field");
    input.value = term;
    const at = performance.now();
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return at;
  };

  return { calls, shown, type };
};

/** Two frames: whatever a message drew is on the page by then. */
const nextFrames = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const termsAsked = (calls: ReadonlyArray<{ readonly term: string }>) =>
  calls.map(({ term }) => term);

const success = (term: string): Shown => ({
  state: "Success",
  busy: "false",
  songs: songsOf(term),
});

/**
 * Types "daft" and waits for its answer, then "punk" and waits for its
 * answer, checking rule 8's first half on the way: the first term shows
 * Initial until the debounce and the fetch are through, and the second keeps
 * the first's results, busy, while it loads.
 */
const searchedDaftThenPunk = async (box: Awaited<ReturnType<typeof mounted>>) => {
  await nextFrames();
  expect(box.shown()).toEqual({ state: "Initial", busy: "false", songs: [] });

  const typedDaft = box.type("daft");
  await nextFrames();
  // No result stored for "daft": Initial, waiting, and nothing asked yet.
  expect(box.shown()).toEqual({ state: "Initial", busy: "true", songs: [] });
  await pause(DEBOUNCE / 2);
  expect(box.calls).toEqual([]);
  expect(box.shown()).toEqual({ state: "Initial", busy: "true", songs: [] });

  await expect.poll(box.shown, { timeout: SETTLED * 2, interval: 10 }).toEqual(success("daft"));
  const answeredDaft = performance.now();
  expect(termsAsked(box.calls)).toEqual(["daft"]);
  // Asked only once the term held still for the debounce, and shown only
  // once the catalog answered.
  expect(box.calls[0]!.at - typedDaft).toBeGreaterThanOrEqual(DEBOUNCE - 5);
  expect(answeredDaft - typedDaft).toBeGreaterThanOrEqual(DEBOUNCE + ANSWER - 5);

  box.type("punk");
  await nextFrames();
  // Rule 8: the previous results stay while the new term loads, marked busy.
  expect(box.shown()).toEqual({ state: "Success", busy: "true", songs: songsOf("daft") });
  await pause(DEBOUNCE / 2);
  expect(box.shown()).toEqual({ state: "Success", busy: "true", songs: songsOf("daft") });
  await expect.poll(box.shown, { timeout: SETTLED * 2, interval: 10 }).toEqual(success("punk"));
  expect(termsAsked(box.calls)).toEqual(["daft", "punk"]);
};

/**
 * Goes back to "daft" and holds that its results are on the page in the
 * frames that follow the keystroke, long before the debounce could end, and
 * that nothing is asked of the catalog then or after.
 */
const wentBackToDaftAtOnce = async (box: Awaited<ReturnType<typeof mounted>>) => {
  box.type("daft");
  await nextFrames();
  expect(box.shown()).toEqual(success("daft"));
  await pause(SETTLED);
  expect(box.shown()).toEqual(success("daft"));
  expect(termsAsked(box.calls)).toEqual(["daft", "punk"]);
};

describe("spike 5g: a term searched before, under a debounced query kept for good", () => {
  test('with staleTime "Infinity", a term searched before shows its results at once, and is not asked again', async () => {
    const box = await mounted("Infinity");
    await searchedDaftThenPunk(box);
    await wentBackToDaftAtOnce(box);
  });

  // The same check over an entry that is stale as soon as it settles: it
  // fails, so the check above holds because the entry is fresh, and would
  // catch a snapshot whose debounce stopped skipping fresh entries.
  test.fails("with staleTime 0, the same check fails", async () => {
    const box = await mounted(0);
    await searchedDaftThenPunk(box);
    await wentBackToDaftAtOnce(box);
  });

  // What a stale entry does instead: going back waits for the debounce
  // behind the last results shown, busy, and asks the catalog again.
  test("with staleTime 0, going back to a term waits for the debounce and asks again", async () => {
    const box = await mounted(0);
    await searchedDaftThenPunk(box);
    const typedDaft = box.type("daft");
    await nextFrames();
    expect(box.shown()).toEqual({ state: "Success", busy: "true", songs: songsOf("punk") });
    await expect.poll(box.shown, { timeout: SETTLED * 2, interval: 10 }).toEqual(success("daft"));
    expect(termsAsked(box.calls)).toEqual(["daft", "punk", "daft"]);
    expect(box.calls[2]!.at - typedDaft).toBeGreaterThanOrEqual(DEBOUNCE - 5);
  });
});
