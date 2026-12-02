import { Command, Query, UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { AsyncResult } from "effect/reactivity";
import * as Scheduler from "effect/Scheduler";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import { afterEach, describe, expect, test } from "vite-plus/test";

// Spike 5f (EFFECT_UI_MIGRATION.md, step 5; navigation rule 1): a page
// mounted after `OpenPage` has awaited its query's `get` takes the screen
// with its data, and is never seen in its Initial state, not for a frame and
// not for one mutation of the document. Without that wait the same page shows
// its Initial state first, which is what this test is held to fail on.

// QUERY

/** How long the fake catalog takes to answer, long enough to span many frames. */
const DELAY_MS = 120;

/** What the fake catalog answers for a page. */
const pageText = (id: string): string => `page ${id}`;

/** What the page draws while its query is Initial. */
const LOADING = "loading";

/** How many times the fake catalog was asked, and for what. */
let fetched: Array<string> = [];

/**
 * A page of the fake catalog, by its id.
 *
 * NOTE: `staleTime: "Infinity"`, so that the page's own watch of the entry,
 * which `get` has already filled, never asks again (`effect/src/ui/Query.ts:375-378`).
 */
class GetPage extends Query.Service<GetPage>()("spikes/GetPage", {
  args: { id: Schema.String },
  success: Schema.String,
  staleTime: "Infinity",
}) {}

/** The fake catalog: it counts each question and answers after `DELAY_MS`. */
const FakeCatalog = GetPage.toLayer(({ id }) =>
  Effect.sync(() => {
    fetched.push(id);
  }).pipe(
    Effect.andThen(
      Effect.promise(
        () =>
          new Promise<string>((resolve) => {
            setTimeout(() => resolve(pageText(id)), DELAY_MS);
          }),
      ),
    ),
  ),
);

// PAGE

const PageProps = Schema.Struct({ id: Schema.String });

/** A page that declares the query entry it shows, as every page of the app will. */
const Page = Html.component({
  name: "Page",
  props: PageProps,
  model: Schema.Struct({}),
  message: Schema.Never,
  queries: { page: { query: GetPage, args: ({ props }) => ({ id: props.id }) } },
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.section.attr("data-page", h.props.id).children(
      AsyncResult.match(h.queries.page, {
        onInitial: () => LOADING,
        onFailure: () => "failed",
        onSuccess: ({ value }) => value,
      }),
    ),
});

// ROOT

/** What `GetPage.peek` gave for an id: the result's tag, and the value of a Success. */
const Peeked = Schema.Struct({
  id: Schema.String,
  tag: Schema.String,
  value: Schema.NullOr(Schema.String),
});

const RootMessage = UiSchema.TaggedEnum({
  ClickedOpen: { id: Schema.String },
  SucceededOpenPage: { id: Schema.String },
  ClickedPeek: { id: Schema.String },
  CompletedPeekPage: { peeked: Peeked },
});
type RootMessage = typeof RootMessage.Type;

/**
 * Waits for the page's data before the page is mounted, as the shell's
 * `OpenPage` will (`EFFECT_UI_MIGRATION.md`, "The components").
 *
 * NOTE: a `Command.Service`, since `get` requires the query's own service
 * (its fetcher) beside the cache, and `Command.make` may require framework
 * services only (`effect/src/ui/Command.ts:1227-1241`). The fetcher is captured as
 * the Layer is built; the cache is a framework service of every Command body
 * (`effect/src/ui/Command.ts:321-354`), so it is the mount's own, the one the page's
 * `queries` entry watches.
 */
class OpenPage extends Command.Service<OpenPage>()("spikes/OpenPage", {
  args: { id: Schema.String },
  success: RootMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const context = yield* Effect.context<GetPage>();
      return ({ id }) =>
        GetPage.get({ id }).pipe(
          Effect.provide(context),
          Effect.as(RootMessage.SucceededOpenPage({ id })),
        );
    }),
  );
}

/** Reads the cache's entry for a page without asking the catalog. */
const PeekPage = Command.make("spikes/PeekPage", { args: { id: Schema.String } }, ({ id }) =>
  GetPage.peek({ id }).pipe(
    Effect.map((result) =>
      RootMessage.CompletedPeekPage({
        peeked: {
          id,
          tag: result._tag,
          value: AsyncResult.isSuccess(result) ? result.value : null,
        },
      }),
    ),
  ),
);

const RootProps = Schema.Struct({
  /** Whether the page is mounted only once `OpenPage` has its data, or at the click. */
  waits: Schema.Boolean,
});

const RootModel = Schema.Struct({
  opened: Schema.NullOr(Schema.String),
  peeked: Schema.Array(Peeked),
});

const Root = Html.component({
  name: "Root",
  props: RootProps,
  model: RootModel,
  message: RootMessage,
  restore: false,
}).make({
  init: () => ({ opened: null, peeked: [] }),
  update: ($, message: RootMessage) =>
    RootMessage.match(message, {
      ClickedOpen: ({ id }) =>
        $.props.waits ? $.run(OpenPage.make({ id })) : $.evolve({ opened: id }),
      SucceededOpenPage: ({ id }) => $.evolve({ opened: id }),
      ClickedPeek: ({ id }) => $.run(PeekPage.make({ id })),
      CompletedPeekPage: ({ peeked }) => $.evolve({ peeked: (all) => [...all, peeked] }),
    }),
  view: (h, model) =>
    h.main.children(
      h.button
        .attr("data-open", "a")
        .on("click", RootMessage.ClickedOpen({ id: "a" }))
        .children("Open"),
      h.button
        .attr("data-peek", "a")
        .on("click", RootMessage.ClickedPeek({ id: "a" }))
        .children("Peek a"),
      h.button
        .attr("data-peek", "b")
        .on("click", RootMessage.ClickedPeek({ id: "b" }))
        .children("Peek b"),
      model.opened === null
        ? h.p("The list")
        : Page(h, { key: model.opened, props: { id: model.opened } }),
    ),
});

// WATCHING THE DOCUMENT

/**
 * Every text of the page the document ever held, in order: each one a
 * mutation added, removed or overwrote, and the page's text after each batch
 * of mutations and at each animation frame. A text that was in the document
 * only between two mutations of one task is still here, since the node that
 * held it is in the record that took it away (`removedNodes`, or a text
 * node's `oldValue`).
 */
interface Trace {
  readonly texts: Array<string>;
  readonly stop: () => void;
}

const pageTextsOf = (node: Node): Array<string> => {
  if (node instanceof Element) {
    const pages = node.matches("[data-page]")
      ? [node]
      : Array.from(node.querySelectorAll("[data-page]"));
    return pages.map((page) => page.textContent ?? "");
  }
  return node.parentElement?.closest("[data-page]") === null ? [] : [node.textContent ?? ""];
};

const watch = (container: HTMLElement): Trace => {
  const texts: Array<string> = [];
  const note = (text: string) => {
    if (texts.at(-1) !== text) texts.push(text);
  };
  const noteNow = () => {
    const page = container.querySelector("[data-page]");
    if (page !== null) note(page.textContent ?? "");
  };
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "characterData") {
        if (record.target.parentElement?.closest("[data-page]") != null && record.oldValue !== null)
          note(record.oldValue);
        continue;
      }
      if (record.target instanceof Element && record.target.closest("[data-page]") !== null) {
        // A change inside the page: what its node held before, and after.
        for (const removed of Array.from(record.removedNodes)) {
          if (removed.textContent !== null && removed.textContent !== "") note(removed.textContent);
        }
      }
      for (const added of Array.from(record.addedNodes)) pageTextsOf(added).forEach(note);
      for (const removed of Array.from(record.removedNodes)) pageTextsOf(removed).forEach(note);
    }
    noteNow();
  });
  observer.observe(container, {
    subtree: true,
    childList: true,
    characterData: true,
    characterDataOldValue: true,
  });
  let frame = requestAnimationFrame(function onFrame() {
    noteNow();
    frame = requestAnimationFrame(onFrame);
  });
  return {
    texts,
    stop: () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    },
  };
};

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

const button = (container: HTMLElement, selector: string): HTMLButtonElement => {
  const found = container.querySelector(selector);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`no ${selector}`);
  return found;
};

const pageOf = (container: HTMLElement): string | null =>
  container.querySelector("[data-page]")?.textContent ?? null;

/** Mounts the root, clicks Open with the document watched, and gives what was seen. */
const openWatched = (waits: boolean) =>
  Effect.gen(function* () {
    const container = document.createElement("div");
    document.body.append(container);
    yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
    const root = yield* BrowserHost.mountEffect(Root, { waits }, container);
    yield* Effect.promise(() => until(() => container.querySelector("[data-open]") !== null));
    const trace = watch(container);
    yield* Effect.addFinalizer(() => Effect.sync(trace.stop));
    button(container, "[data-open]").click();
    yield* Effect.promise(() => until(() => pageOf(container) === pageText("a")));
    // A few more frames, so a later Initial would be seen too.
    yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 100)));
    return { container, root, texts: [...trace.texts] };
  });

/** How many tasks the microtask scheduler was given, so a case can tell it was used. */
let microtaskRuns = 0;

/**
 * The scheduler the app is mounted with (`MicrotaskScheduler` in
 * `src/scheduler.ts`): a Command's body runs in a microtask of the task that
 * issued it. Written again here so that it can count its runs.
 */
const microtaskScheduler = new Scheduler.MixedScheduler("async", (task) => {
  microtaskRuns += 1;
  let pending = true;
  queueMicrotask(() => {
    if (pending) task();
  });
  return () => {
    pending = false;
  };
});

/**
 * Each scheduler the mount may run Commands on: `BrowserHost`'s own, when
 * the caller provides none (`effect/src/ui/html/BrowserHost.ts:620-625`), and the
 * app's.
 */
const SCHEDULERS = [
  { name: "HtmlScheduler", scheduler: Layer.empty, usesMicrotasks: false },
  {
    name: "the app's microtask scheduler",
    scheduler: Layer.succeed(Scheduler.Scheduler, microtaskScheduler),
    usesMicrotasks: true,
  },
];

const catalogLayer = Layer.mergeAll(FakeCatalog, OpenPage.layer.pipe(Layer.provide(FakeCatalog)));

const runOn =
  (scheduler: Layer.Layer<never>) =>
  <A>(effect: Effect.Effect<A, never, GetPage | OpenPage | Scope.Scope>): Promise<A> =>
    Effect.runPromise(
      effect.pipe(Effect.scoped, Effect.provide(Layer.merge(catalogLayer, scheduler))),
    );

/** What the plan relies on: the page's first appearance shows its value, and nothing else is ever seen. */
const expectPaintedWithData = (texts: ReadonlyArray<string>): void => {
  expect(texts[0]).toBe(pageText("a"));
  expect(texts).not.toContain(LOADING);
};

afterEach(() => {
  fetched = [];
});

describe.each(SCHEDULERS)("on $name", ({ scheduler, usesMicrotasks }) => {
  const run = runOn(scheduler);

  describe("a page mounted after OpenPage's get", () => {
    test("takes the screen with its data, never with its Initial state", async () => {
      const runsBefore = microtaskRuns;
      const { texts } = await run(openWatched(true));
      expect(texts).toEqual([pageText("a")]);
      expectPaintedWithData(texts);
      // The page's own watch joined what `get` stored: the catalog was asked once.
      expect(fetched).toEqual(["a"]);
      // The mount ran its Commands on the scheduler this case names.
      expect(microtaskRuns > runsBefore).toBe(usesMicrotasks);
    });

    test("peek reads the stored Success without asking again, and an entry never asked as Initial", async () => {
      await run(
        Effect.gen(function* () {
          const { container, root } = yield* openWatched(true);
          expect(fetched).toEqual(["a"]);
          button(container, '[data-peek="a"]').click();
          button(container, '[data-peek="b"]').click();
          yield* Effect.promise(() => until(() => (root.model()?.peeked.length ?? 0) === 2));
          expect(root.model()?.peeked).toEqual([
            { id: "a", tag: "Success", value: pageText("a") },
            { id: "b", tag: "Initial", value: null },
          ]);
          // Neither peek asked the catalog, not even for the entry it had not got.
          yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, DELAY_MS * 2)));
          expect(fetched).toEqual(["a"]);
        }),
      );
    });
  });

  describe("a page mounted at the click, before its data", () => {
    test("shows its Initial state first", async () => {
      const { texts } = await run(openWatched(false));
      expect(texts).toEqual([LOADING, pageText("a")]);
      expect(fetched).toEqual(["a"]);
    });

    // The assertion the first test makes, held against this configuration:
    // it fails, so the watch of the document can see an Initial state.
    test.fails("is not painted with its data", async () => {
      const { texts } = await run(openWatched(false));
      expectPaintedWithData(texts);
    });
  });
});
