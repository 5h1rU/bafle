import { Router } from "@effect/ui";
import { BrowserHost } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import { TestClock } from "effect/testing";
import { afterEach, describe, expect, test } from "vite-plus/test";
import { App, type AppModel } from "../../src/ui/App.ts";
import { AppRoute } from "../../src/ui/routes.ts";
import { SHOWN_BY_BROWSER_ATTRIBUTE } from "../../src/view/shownByBrowser.ts";
import { allGenres, featured, fullAlbum, fullArtist, trending } from "../visual/catalog.ts";
import {
  Answer,
  type CatalogFake,
  type CatalogScript,
  makeFakes,
  withHeldClock,
} from "./layers.ts";

// THE SHELL, PLAYED

// The whole app mounted in the real document, over a Router on a history of
// its own (`Router.memoryHistory`), a catalog that answers as each test says
// and a clock that stands still until the test moves it: navigation rules 2
// (the history moves only when the screen does), 3 (the latest intention
// wins, and ten seconds from the tap is a failure), 4 (the sections asked
// ahead, one at a time) and 11 of "How it looks" (the connection lost and
// had again).

const ALBUM = `/album/${fullAlbum.id}`;
const ARTIST = `/artist/${fullArtist.id}`;

/** The app as a test drives it. */
type Played = Readonly<{
  container: HTMLElement;
  model: () => AppModel;
  history: ReturnType<typeof Router.memoryHistory>;
  catalog: CatalogFake;
  /** Presses the link to `path` on the page on screen or in the navigation, as a listener would. */
  press: (path: string) => Effect.Effect<void>;
  /** Moves the clock, and lets what that set off come to rest. */
  wait: (duration: `${number} millis` | `${number} seconds`) => Effect.Effect<void>;
  /** Lets what is under way come to rest, with the clock where it is. */
  rest: Effect.Effect<void>;
}>;

/** Real time, for what goes by it: the document, promises and the pictures. */
const realWait = (ms: number): Effect.Effect<void> =>
  Effect.promise(() => new Promise((resolve) => setTimeout(resolve, ms)));

/** A few frames of real time: enough for what a step set off to be drawn. */
const settle: Effect.Effect<void> = realWait(120);

/**
 * Mounts the app at `url`, the catalog answering as `script` says, and runs
 * `then` with it, under a clock that stands still until it is moved.
 */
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
      rest: settle,
    });
  }).pipe(
    Effect.scoped,
    Effect.provide(Layer.mergeAll(Router.memory({ routes: AppRoute, history }), fakes.layer)),
    withHeldClock,
    Effect.runPromise,
  );
};

const reads = (catalog: CatalogFake): ReadonlyArray<string> =>
  catalog.calls.map(({ read }) => read);

const homeAnswered: CatalogScript = { HomeFeed: [Answer.value(featured)] };

describe("the history moves only when the screen does (navigation rule 2)", () => {
  test("a tile's page on its way adds no entry; it adds one when it takes the screen", () =>
    played(
      "/",
      { ...homeAnswered, AlbumDetail: [Answer.later("1 second", Answer.value(fullAlbum))] },
      (app) =>
        Effect.gen(function* () {
          yield* app.press(ALBUM);
          expect(app.model().route._tag).toBe("Home");
          expect(app.model().awaiting._tag).toBe("Intention");
          expect(app.history.entries()).toEqual(["/"]);

          yield* app.wait("1 seconds");
          expect(app.model().route._tag).toBe("Album");
          expect(app.history.entries()).toEqual(["/", ALBUM]);
        }),
    ));

  test("taps that never get an answer leave the history as it was", () =>
    played("/", homeAnswered, (app) =>
      Effect.gen(function* () {
        yield* app.press(ALBUM);
        yield* app.press(ARTIST);
        expect(app.history.entries()).toEqual(["/"]);
        expect(app.model().route._tag).toBe("Home");
      }),
    ));
});

describe("a move through the history the browser drew itself (How it looks and installs, 4)", () => {
  const sayDrawnByBrowser = Effect.sync(() =>
    document.documentElement.setAttribute(SHOWN_BY_BROWSER_ATTRIBUTE, ""),
  );
  const isSaid = (): boolean => document.documentElement.hasAttribute(SHOWN_BY_BROWSER_ATTRIBUTE);

  afterEach(() => document.documentElement.removeAttribute(SHOWN_BY_BROWSER_ATTRIBUTE));

  test("is no longer said once the app has drawn the page it leads to", () =>
    played("/", { ...homeAnswered, AlbumDetail: [Answer.value(fullAlbum)] }, (app) =>
      Effect.gen(function* () {
        yield* app.press(ALBUM);
        expect(app.model().route._tag).toBe("Album");
        yield* sayDrawnByBrowser;
        app.history.go(-1);
        yield* app.rest;
        expect(app.model().route._tag).toBe("Home");
        expect(isSaid()).toBe(false);
      }),
    ));
});

describe("the latest intention wins (navigation rule 3)", () => {
  test("an answer for a page abandoned for another is dropped without a trace", () =>
    played(
      "/",
      {
        ...homeAnswered,
        AlbumDetail: [Answer.later("2 seconds", Answer.value(fullAlbum))],
        ArtistDetail: [Answer.later("1 second", Answer.value(fullArtist))],
      },
      (app) =>
        Effect.gen(function* () {
          yield* app.press(ALBUM);
          yield* app.press(ARTIST);
          yield* app.wait("1 seconds");
          expect(app.model().route._tag).toBe("Artist");
          yield* app.wait("1 seconds");
          expect(app.model().route._tag).toBe("Artist");
          expect(app.history.entries()).toEqual(["/", ARTIST]);
        }),
    ));

  test("a page with no answer ten seconds after the tap failed: its tile says so", () =>
    played("/", homeAnswered, (app) =>
      Effect.gen(function* () {
        yield* app.press(ALBUM);
        yield* app.wait("9999 millis");
        expect(app.model().awaiting._tag).toBe("Intention");
        expect(app.model().maybeFailedTile).toBeNull();
        yield* app.wait("1 millis");
        expect(app.model().awaiting._tag).toBe("Nothing");
        expect(app.model().maybeFailedTile).toBe(ALBUM);
        expect(app.model().route._tag).toBe("Home");
        expect(app.history.entries()).toEqual(["/"]);
      }),
    ));

  test("ten seconds from the tap also for a page whose call was already on its way, asked ahead", () =>
    played("/", { ...homeAnswered, NewMusic: [Answer.unanswered] }, (app) =>
      Effect.gen(function* () {
        // New is asked ahead as Home takes the screen, and never answered.
        expect(reads(app.catalog)).toEqual(["HomeFeed", "NewMusic"]);
        yield* app.wait("5 seconds");
        yield* app.press("/new");
        expect(app.model().awaiting._tag).toBe("Intention");
        // The call asked ahead runs out ten seconds after it was made: the
        // listener's own ten seconds are not up, so New is asked again.
        yield* app.wait("5 seconds");
        expect(app.model().awaiting._tag).toBe("Intention");
        expect(reads(app.catalog).filter((read) => read === "NewMusic")).toHaveLength(2);
        yield* app.wait("4999 millis");
        expect(app.model().awaiting._tag).toBe("Intention");
        yield* app.wait("1 millis");
        // A section takes the screen with its failure.
        expect(app.model().route._tag).toBe("New");
        expect(app.model().refused["/new"]).toBe("Unreachable");
      }),
    ));

  test("ten seconds from the tap for a page asked again while an abandoned call for it is on its way", () =>
    played("/", homeAnswered, (app) =>
      Effect.gen(function* () {
        yield* app.press(ALBUM);
        yield* app.wait("6 seconds");
        yield* app.press(ARTIST);
        yield* app.press(ALBUM);
        expect(app.model().awaiting._tag).toBe("Intention");
        yield* app.wait("9999 millis");
        expect(app.model().maybeFailedTile).toBeNull();
        yield* app.wait("1 millis");
        expect(app.model().maybeFailedTile).toBe(ALBUM);
      }),
    ));
});

describe("a first page that could not be reached", () => {
  test("is asked once as the app launches, and once when it is tried again", () =>
    played("/", { HomeFeed: [Answer.later("3 seconds", Answer.broken)] }, (app) =>
      Effect.gen(function* () {
        yield* app.wait("3 seconds");
        expect(app.model().launch).toBe("Launched");
        expect(app.model().refused["/"]).toBe("Unreachable");
        expect(reads(app.catalog)).toEqual(["HomeFeed"]);
        app.container.querySelector<HTMLElement>("#home-page button:not(#about-button)")?.click();
        yield* app.wait("3 seconds");
        expect(app.model().refused["/"]).toBe("Unreachable");
        expect(reads(app.catalog)).toEqual(["HomeFeed", "HomeFeed"]);
      }),
    ));

  test("is not waited for past ten seconds", () =>
    played("/", {}, (app) =>
      Effect.gen(function* () {
        yield* app.wait("9999 millis");
        expect(app.model().launch).toBe("Launching");
        yield* app.wait("1 millis");
        expect(app.model().launch).toBe("Launched");
        expect(app.model().refused["/"]).toBe("Unreachable");
        expect(reads(app.catalog)).toEqual(["HomeFeed"]);
      }),
    ));
});

describe("the sections asked ahead (navigation rule 4)", () => {
  test("are asked one at a time, once the first page has the screen", () =>
    played(
      "/",
      {
        ...homeAnswered,
        NewMusic: [Answer.later("1 second", Answer.value(trending))],
        GenreList: [Answer.value(allGenres)],
      },
      (app) =>
        Effect.gen(function* () {
          expect(reads(app.catalog)).toEqual(["HomeFeed", "NewMusic"]);
          yield* app.wait("1 seconds");
          expect(reads(app.catalog)).toEqual(["HomeFeed", "NewMusic", "GenreList", "StationList"]);
          expect(app.model().held["/new"]).toBe(true);
          expect(app.model().held["/genres"]).toBe(true);
        }),
    ));

  test("a section chosen while it is on its way takes the screen with the answer that was ahead of the listener", () =>
    played(
      "/",
      { ...homeAnswered, NewMusic: [Answer.later("1 second", Answer.value(trending))] },
      (app) =>
        Effect.gen(function* () {
          yield* app.press("/new");
          expect(app.model().route._tag).toBe("Home");
          yield* app.wait("1 seconds");
          expect(app.model().route._tag).toBe("New");
          expect(reads(app.catalog).filter((read) => read === "NewMusic")).toHaveLength(1);
        }),
    ));

  describe("for a listener whose browser says they are saving data", () => {
    const given: unknown = Reflect.get(navigator, "connection");
    const connection = typeof given === "object" && given !== null ? given : undefined;
    const saveData = Object.getOwnPropertyDescriptor(connection ?? {}, "saveData");

    afterEach(() => {
      if (connection === undefined) return;
      if (saveData === undefined) Reflect.deleteProperty(connection, "saveData");
      else Object.defineProperty(connection, "saveData", saveData);
    });

    test("nothing is asked ahead", () => {
      if (connection !== undefined) {
        Object.defineProperty(connection, "saveData", { value: true, configurable: true });
      }
      return played("/", homeAnswered, (app) =>
        Effect.gen(function* () {
          yield* app.wait("1 seconds");
          expect(reads(app.catalog)).toEqual(["HomeFeed"]);
        }),
      );
    });
  });
});

describe("the connection lost and had again (How it looks and installs, 11)", () => {
  const goOffline = Effect.sync(() => window.dispatchEvent(new Event("offline")));
  const goOnline = Effect.sync(() => window.dispatchEvent(new Event("online")));
  const noticeOf = (container: HTMLElement) =>
    container.querySelector("[data-stale-notice]")?.getAttribute("data-stale-notice");

  test("lost, the notice says so over what loaded earlier; had again, it goes", () =>
    played("/", homeAnswered, (app) =>
      Effect.gen(function* () {
        expect(noticeOf(app.container)).toBe("gone");
        yield* goOffline;
        yield* app.rest;
        expect(app.model().connection).toBe("Offline");
        expect(noticeOf(app.container)).toBe("shown");
        expect(app.container.querySelector("[data-stale-notice]")?.textContent).toContain(
          "You are offline. Showing what loaded earlier.",
        );
        yield* goOnline;
        yield* app.rest;
        expect(app.model().connection).toBe("Online");
        expect(noticeOf(app.container)).toBe("gone");
      }),
    ));

  test("had again, the page that could not be reached is asked again by itself", () =>
    played("/", { HomeFeed: [Answer.unanswered, Answer.value(featured)] }, (app) =>
      Effect.gen(function* () {
        yield* goOffline;
        yield* app.wait("10 seconds");
        expect(app.model().refused["/"]).toBe("Unreachable");
        // The page says it itself: no notice is laid over it.
        expect(noticeOf(app.container)).toBe("gone");
        yield* goOnline;
        yield* app.rest;
        expect(app.model().refused["/"]).toBeUndefined();
        expect(app.model().held["/"]).toBe(true);
        expect(app.container.querySelector("#home-editors-picks")).not.toBeNull();
      }),
    ));
});

describe("a section chosen whose ask failed (navigation rule 6)", () => {
  const tryAgainIn = (container: HTMLElement) =>
    Array.from(container.querySelectorAll<HTMLButtonElement>("#genres-page button")).find(
      (button) => button.textContent?.includes("Try again") === true,
    );

  test("takes the screen to say so, asks no more until the listener tries again, and then shows what came", () =>
    played(
      "/",
      {
        ...homeAnswered,
        // NOTE: New, asked ahead first, is never answered, so Genres is
        // asked only when it is chosen.
        GenreList: [Answer.unavailable, Answer.value(allGenres)],
      },
      (app) =>
        Effect.gen(function* () {
          yield* app.press("/genres");
          expect(app.model().route._tag).toBe("Genres");
          expect(reads(app.catalog).filter((read) => read === "GenreList")).toHaveLength(1);
          const tryAgain = tryAgainIn(app.container);
          expect(tryAgain).toBeDefined();
          yield* app.wait("1 seconds");
          expect(reads(app.catalog).filter((read) => read === "GenreList")).toHaveLength(1);
          tryAgain?.click();
          yield* app.rest;
          expect(reads(app.catalog).filter((read) => read === "GenreList")).toHaveLength(2);
          expect(app.model().held["/genres"]).toBe(true);
          expect(tryAgainIn(app.container)).toBeUndefined();
          expect(app.container.querySelectorAll("#genres-page [data-genre-tile]")).toHaveLength(
            allGenres.genres.length,
          );
        }),
    ));

  test("is not asked again ahead of them: they try again themselves", () =>
    played(
      "/",
      {
        ...homeAnswered,
        // NOTE: New, asked ahead first, holds Genres back until it comes.
        NewMusic: [Answer.later("1 second", Answer.value(trending))],
        GenreList: [Answer.unavailable, Answer.value(allGenres)],
      },
      (app) =>
        Effect.gen(function* () {
          yield* app.press("/genres");
          yield* app.wait("1 seconds");
          expect(app.model().held["/new"]).toBe(true);
          // Radio, after Genres, has been asked ahead since, and Genres has not.
          expect(reads(app.catalog)).toContain("StationList");
          expect(reads(app.catalog).filter((read) => read === "GenreList")).toHaveLength(1);
          expect(tryAgainIn(app.container)).toBeDefined();
        }),
    ));
});
