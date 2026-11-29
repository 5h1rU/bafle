import { Router } from "@effect/ui";
import { BrowserHost } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import { TestClock } from "effect/testing";
import { describe, expect, test } from "vite-plus/test";
import { App, type AppModel } from "../src/App.ts";
import { AppRoute } from "../src/routes.ts";
import type { DocumentGesturesFake } from "../src/services/DocumentGestures.ts";
import { SEARCH_FIELD_ID } from "../src/view/documentIds.ts";
import { found, trending } from "./visual/catalog.ts";
import {
  Answer,
  type CatalogFake,
  type CatalogScript,
  makeFakes,
  withHeldClock,
} from "./layers.ts";

// SEARCH, PLAYED

// Navigation rule 8 in the real document: the whole app over a Router on a
// history of its own, a catalog that answers as each test says, and a clock
// that stands still until the test moves it, so that the typing pause is
// the test's to end. What the listener types goes through the URL, which
// keeps one entry for Search however much is typed; a new term keeps the
// results of the one before, dimmed, until the catalog answers it; a term
// searched before shows its results at once and is asked again behind
// them once the typing pauses; and Search is found as it was left.

/** The app as a test drives it. */
type Played = Readonly<{
  container: HTMLElement;
  model: () => AppModel;
  history: ReturnType<typeof Router.memoryHistory>;
  catalog: CatalogFake;
  gestures: DocumentGesturesFake;
  /** Types `text` into Search's field, all of it at once, as the browser says it. */
  type: (text: string) => Effect.Effect<void>;
  /** Presses the link to `path` on the page on screen or in the navigation. */
  press: (path: string) => Effect.Effect<void>;
  /** Moves the clock, and lets what that set off come to rest. */
  wait: (duration: `${number} millis`) => Effect.Effect<void>;
}>;

/** A few frames of real time: enough for what a step set off to be drawn. */
const settle: Effect.Effect<void> = Effect.promise(
  () => new Promise((resolve) => setTimeout(resolve, 120)),
);

const played = (
  url: string,
  script: CatalogScript,
  then: (app: Played) => Effect.Effect<void, unknown, TestClock.TestClock | Scope.Scope>,
): Promise<void> => {
  const fakes = makeFakes(script);
  const history = Router.memoryHistory(url);
  return Effect.gen(function* () {
    const container = document.createElement("div");
    document.body.append(container);
    yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
    const root = yield* BrowserHost.mountEffect(App, Router.props(AppRoute), container);
    const model = (): AppModel => {
      const current = root.model();
      if (current === undefined) throw new Error("The app has no Model");
      return current;
    };
    yield* settle;
    yield* then({
      container,
      model,
      history,
      catalog: fakes.catalog,
      gestures: fakes.gestures,
      type: (text) =>
        Effect.andThen(
          Effect.sync(() => {
            const field = container.querySelector<HTMLInputElement>(`#${SEARCH_FIELD_ID}`);
            if (field === null) throw new Error("Search's field is not on screen");
            field.value = text;
            field.dispatchEvent(new Event("input", { bubbles: true }));
          }),
          settle,
        ),
      press: (path) =>
        Effect.andThen(
          Effect.sync(() => {
            const link = Array.from(container.querySelectorAll<HTMLAnchorElement>("a[href]")).find(
              (each) => each.getAttribute("href") === path && each.closest("[inert]") === null,
            );
            if (link === undefined) throw new Error(`Nothing on screen links to ${path}`);
            link.click();
          }),
          settle,
        ),
      wait: (duration) => Effect.andThen(TestClock.adjust(duration), settle),
    });
  }).pipe(
    Effect.scoped,
    Effect.provide(Layer.mergeAll(Router.memory({ routes: AppRoute, history }), fakes.layer)),
    withHeldClock,
    Effect.runPromise,
  );
};

/** The terms the catalog was asked to search for, in order. */
const searched = (catalog: CatalogFake): ReadonlyArray<unknown> =>
  catalog.calls.filter(({ read }) => read === "CatalogSearch").map(({ args }) => args);

/** What Search shows of itself: where its field stands, and its results, if any. */
const searchPage = (container: HTMLElement) => {
  const page = container.querySelector("#search-page");
  const results = page?.querySelector("section[aria-label='Results']");
  return {
    field: page?.getAttribute("data-field"),
    text: container.querySelector<HTMLInputElement>(`#${SEARCH_FIELD_ID}`)?.value,
    dimmed: results?.classList.contains("opacity-60") ?? false,
    busy: results?.getAttribute("aria-busy"),
    topResult: page?.querySelector("a[data-artist-tile] .text-balance")?.textContent,
  };
};

/** What every search after the first finds: the same, with another artist found first. */
const foundOther = { ...found, artists: found.artists.slice(1) };

const daftArtist = found.artists[0]?.name;
const otherArtist = foundOther.artists[0]?.name;

/** "daft" answered with `found`, and every later search with `foundOther`. */
const daftThenOthers: CatalogScript = {
  CatalogSearch: [Answer.value(found), Answer.value(foundOther)],
  NewMusic: [Answer.value(trending)],
};

describe("typing in Search (navigation rule 8)", () => {
  test("goes through the URL, in Search's own entry, and asks once the typing pauses", () =>
    played("/search?q=daft", daftThenOthers, (app) =>
      Effect.gen(function* () {
        expect(searchPage(app.container)).toMatchObject({ field: "docked", dimmed: false });
        expect(searched(app.catalog)).toEqual([{ term: "daft" }]);

        yield* app.type("d");
        yield* app.type("da");
        yield* app.type("dap");
        expect(app.history.entries()).toEqual(["/search?q=dap"]);
        expect(app.model().route).toEqual(AppRoute.Search({ search: { q: "dap" } }));
        expect(app.model().maybeSearchText).toBe("dap");
        // Rule 8: the results of the term before stay, dimmed and busy, while the new one waits.
        expect(searchPage(app.container)).toMatchObject({
          field: "docked",
          text: "dap",
          dimmed: true,
          busy: "true",
          topResult: daftArtist,
        });
        expect(searched(app.catalog)).toEqual([{ term: "daft" }]);

        yield* app.wait("300 millis");
        expect(searched(app.catalog)).toEqual([{ term: "daft" }, { term: "dap" }]);
        expect(searchPage(app.container)).toMatchObject({ dimmed: false, busy: "false" });
        expect(app.model().held["/search?q=dap"]).toBe(true);
      }),
    ));

  test("asks once the typing has paused for 300 ms, and not a moment before", () =>
    played("/search?q=daft", daftThenOthers, (app) =>
      Effect.gen(function* () {
        yield* app.type("dap");
        yield* app.wait("299 millis");
        expect(searched(app.catalog)).toEqual([{ term: "daft" }]);
        yield* app.wait("1 millis");
        expect(searched(app.catalog)).toEqual([{ term: "daft" }, { term: "dap" }]);
      }),
    ));

  test("writes a space in the address as %20, and reads a + as one too", () =>
    played("/search?q=daft+punk", daftThenOthers, (app) =>
      Effect.gen(function* () {
        expect(searchPage(app.container).text).toBe("daft punk");
        expect(searched(app.catalog)).toEqual([{ term: "daft punk" }]);
        yield* app.type("daft punk live");
        expect(app.history.entries()).toEqual(["/search?q=daft%20punk%20live"]);
        expect(app.model().route).toEqual(AppRoute.Search({ search: { q: "daft punk live" } }));
      }),
    ));

  test("shows what a term searched before found at once, and asks it again behind it", () =>
    played("/search?q=daft", daftThenOthers, (app) =>
      Effect.gen(function* () {
        yield* app.type("dap");
        yield* app.wait("300 millis");
        expect(searchPage(app.container).topResult).toBe(otherArtist);

        yield* app.type("daft");
        expect(searchPage(app.container)).toMatchObject({
          dimmed: false,
          topResult: daftArtist,
        });
        expect(searched(app.catalog)).toEqual([{ term: "daft" }, { term: "dap" }]);

        yield* app.wait("300 millis");
        expect(searched(app.catalog)).toEqual([
          { term: "daft" },
          { term: "dap" },
          { term: "daft" },
        ]);
      }),
    ));

  test("emptied, takes the term from the URL, and the field goes back to the middle", () =>
    played("/search?q=daft", daftThenOthers, (app) =>
      Effect.gen(function* () {
        yield* Effect.sync(() =>
          app.container
            .querySelector<HTMLButtonElement>("button[aria-label='Clear search']")
            ?.click(),
        );
        yield* settle;
        expect(app.history.entries()).toEqual(["/search"]);
        expect(searchPage(app.container)).toMatchObject({ field: "centered", text: "" });
        expect(document.activeElement?.id).toBe(SEARCH_FIELD_ID);
      }),
    ));

  test("a finger dragging the page takes the focus from the field", () =>
    played("/search?q=daft", daftThenOthers, (app) =>
      Effect.gen(function* () {
        expect(document.activeElement?.id).toBe(SEARCH_FIELD_ID);
        app.gestures.dragUnderSearchField();
        yield* settle;
        expect(document.activeElement?.id).not.toBe(SEARCH_FIELD_ID);
      }),
    ));
});

describe("Search left and come back to (navigation rule 8)", () => {
  test("keeps what its field held, and the navigation's Search leads back to it", () =>
    played("/search?q=daft", daftThenOthers, (app) =>
      Effect.gen(function* () {
        yield* app.type("dap");
        yield* app.wait("300 millis");
        yield* app.press("/new");
        expect(app.model().route._tag).toBe("New");
        expect(app.model().maybeSearchText).toBe("dap");

        yield* app.press("/search?q=dap");
        expect(app.model().route).toEqual(AppRoute.Search({ search: { q: "dap" } }));
        expect(searchPage(app.container)).toMatchObject({
          field: "docked",
          text: "dap",
          topResult: otherArtist,
        });
      }),
    ));

  test("emptied before it was left, is found empty", () =>
    played("/search?q=daft", daftThenOthers, (app) =>
      Effect.gen(function* () {
        yield* app.type("");
        yield* app.press("/new");
        expect(app.model().maybeSearchText).toBeNull();
        yield* app.press("/search");
        expect(searchPage(app.container)).toMatchObject({ field: "centered", text: "" });
      }),
    ));
});
