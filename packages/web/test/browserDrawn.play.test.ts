import { Renderer, Router } from "effect/ui";
import { BrowserHost, BrowserRouter } from "effect/ui/html";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Scope from "effect/Scope";
import { TestClock } from "effect/testing";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { App, type AppModel } from "../src/App.ts";
import { AppRoute } from "../src/routes.ts";
import { SCROLL_ENDS_AFTER } from "../src/services/DocumentGestures.ts";
import * as HistoryMoves from "../src/services/HistoryMoves.ts";
import * as NavigationHistory from "../src/services/NavigationHistory.ts";
import { holdWhatBrowserDrew, isShownByBrowser } from "../src/view/shownByBrowser.ts";
import { makeViewTransition } from "../src/viewTransitions.ts";
import { firstTrack, fullAlbum } from "./visual/catalog.ts";
import { type Fakes, makeFakes, withHeldClock } from "./layers.ts";

import "../src/styles.css";

// A MOVE THE BROWSER DREW ITSELF, PLAYED

// The whole app over the Router the entry gives it, on this page's own
// history, with the entry's listener and its hook for view transitions: after
// a swipe from the screen's edge nothing is set moving, by a view transition,
// by the style sheet or by script, and what holds it is let go whether or not
// the app is told of the move ("How it looks and installs", 4).
//
// NOTE: no browser a test drives draws such a move, so each is said as one
// says it: the address and its state are the entry's already, and then comes
// a `popstate` that says the browser drew it.

const ALBUM = `/album/${fullAlbum.id}`;

type Entry = Readonly<{ url: string; state: unknown }>;

type Played = Readonly<{
  model: () => AppModel;
  fakes: Fakes;
  /** Presses what `selector` finds on the page on screen, as a script would. */
  click: (selector: string) => Effect.Effect<void>;
  rest: Effect.Effect<void>;
}>;

const entryNow = (): Entry => ({
  url: `${location.pathname}${location.search}${location.hash}`,
  state: history.state,
});

/** A move to `entry`, which the browser drew itself when `drawn` says so. */
const moveTo = ({ url, state }: Entry, drawn: boolean): void => {
  history.replaceState(state, "", url);
  window.dispatchEvent(new PopStateEvent("popstate", { state, hasUAVisualTransition: drawn }));
};

const swipeTo = (entry: Entry): void => moveTo(entry, true);

const settle: Effect.Effect<void> = Effect.promise(async () => {
  await new Promise((resolve) => setTimeout(resolve, 250));
  await document.activeViewTransition?.finished;
});

const frames = (count: number): Effect.Effect<void> =>
  Effect.promise(async () => {
    for (let frame = 0; frame < count; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  });

/** Keeps every frame asked for from now on, as Safari does after a swipe, until what it returns is called. */
const keepFramesBack = (): (() => void) => {
  const kept: Array<FrameRequestCallback> = [];
  const asked = vi.spyOn(window, "requestAnimationFrame").mockImplementation((frame) => {
    kept.push(frame);
    return 0;
  });
  return () => {
    asked.mockRestore();
    kept.forEach((frame) => requestAnimationFrame(frame));
  };
};

// What was set moving, by each of the three ways there are.
let viewTransitions = 0;
let styled: Array<string> = [];
let scripted: Array<string> = [];

const nothingMoved = { viewTransitions: 0, styled: [], scripted: [] };
const moved = () => ({ viewTransitions, styled, scripted });
const forgetMoved = (): void => {
  viewTransitions = 0;
  styled = [];
  scripted = [];
};

const hearStyled = (event: TransitionEvent): void => {
  styled.push(event.propertyName);
};

let opened: Entry = { url: "", state: null };
let stopHolding: () => void = () => undefined;

beforeEach(async () => {
  await page.viewport(390, 844);
  opened = entryNow();
  stopHolding = holdWhatBrowserDrew();
  forgetMoved();
  document.addEventListener("transitionrun", hearStyled, { capture: true });
  const start = document.startViewTransition.bind(document);
  vi.spyOn(document, "startViewTransition").mockImplementation((options) => {
    viewTransitions += 1;
    return start(options);
  });
  const animate = Element.prototype.animate;
  vi.spyOn(Element.prototype, "animate").mockImplementation(function (
    this: Element,
    keyframes,
    options,
  ) {
    if (this.closest('[data-layout="island"]') !== null) scripted.push(this.tagName);
    return animate.call(this, keyframes, options);
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  document.removeEventListener("transitionrun", hearStyled, { capture: true });
  stopHolding();
  history.replaceState(opened.state, "", opened.url);
  await page.viewport(414, 896);
});

const shellHost = Layer.provideMerge(
  Layer.effect(
    Renderer.Renderer,
    Effect.map(Renderer.Renderer, ({ host }) => ({
      host: { ...host, viewTransition: makeViewTransition() },
    })),
  ),
  BrowserHost.layer(),
);

/** The Router the entry gives the app, and beside it the moves it says nothing of. */
const historyOfPage = Layer.provideMerge(
  HistoryMoves.layer,
  BrowserRouter.layer({ routes: AppRoute, scroll: false, focus: false, announce: false }),
);

/** The entry the browser is at, as the entry of the app gives it to the shell. */
const shellProps = Effect.all({
  route: Effect.map(Router.props(AppRoute), ({ route }) => route),
  initialPosition: Effect.flatMap(HistoryMoves.HistoryMoves, ({ position }) => position),
});

/** Mounts the app at `url` as the entry does, over fakes of its own and the history given, and runs `then` with it. */
const played = (
  url: string,
  then: (app: Played) => Effect.Effect<void, unknown, TestClock.TestClock | Scope.Scope>,
  historyUnder: typeof historyOfPage = historyOfPage,
): Promise<void> => {
  history.replaceState(null, "", url);
  const fakes = makeFakes();
  return Effect.gen(function* () {
    const container = document.createElement("div");
    document.body.append(container);
    yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
    const root = yield* Renderer.mount(App, shellProps, container);
    yield* settle;
    yield* then({
      fakes,
      model: () => {
        const current = root.model();
        if (current === undefined) throw new Error("The app has no Model");
        return current;
      },
      click: (selector) =>
        Effect.andThen(
          Effect.sync(() => {
            const found = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
              (each) => each.closest("[inert]") === null,
            );
            if (found === undefined) throw new Error(`Nothing on screen at ${selector}`);
            found.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
            found.click();
          }),
          settle,
        ),
      rest: settle,
    });
  }).pipe(
    Effect.scoped,
    Effect.provide(Layer.mergeAll(shellHost, historyUnder, fakes.layer)),
    withHeldClock,
    Effect.runPromise,
  );
};

/** Plays New's first track, so there is an island. */
const playFirst = (app: Played): Effect.Effect<void> =>
  Effect.andThen(
    app.click(`#new-page [data-track="${CSS.escape(firstTrack.id)}"] [data-row-play]`),
    Effect.andThen(
      Effect.sync(() =>
        app.fakes.engine.say({
          phase: "Sounding",
          maybeDurationSeconds: Option.some(214),
          positionSeconds: 4,
        }),
      ),
      app.rest,
    ),
  );

/** Scrolls the album on screen down, far enough for the navigation to draw back for the island. */
const goDownAlbum = (app: Played): Effect.Effect<void, never, TestClock.TestClock> =>
  Effect.gen(function* () {
    yield* TestClock.adjust(SCROLL_ENDS_AFTER);
    yield* app.rest;
    for (const top of [100, 400]) {
      yield* Effect.sync(() => app.fakes.gestures.scroll("album-page", top));
      yield* app.rest;
    }
  });

describe("the page it leads to", () => {
  test("is simply there when the app holds it, and moves when the browser drew nothing", () =>
    played("/", (app) =>
      Effect.gen(function* () {
        const home = entryNow();
        yield* app.click('a[href="/new"]');
        const music = entryNow();

        forgetMoved();
        yield* Effect.sync(() => moveTo(home, false));
        yield* app.rest;
        expect(app.model().route._tag).toBe("Home");
        expect(viewTransitions).toBe(1);
        expect(styled).not.toEqual([]);

        forgetMoved();
        yield* Effect.sync(() => swipeTo(music));
        expect(isShownByBrowser()).toBe(true);
        yield* app.rest;
        expect(app.model().route._tag).toBe("New");
        expect(moved()).toEqual(nothingMoved);
        expect(isShownByBrowser()).toBe(false);
      }),
    ));

  test("is simply there when it is answered before the browser draws again", () => {
    history.replaceState(null, "", ALBUM);
    const album = entryNow();
    return played("/new", (app) =>
      Effect.gen(function* () {
        forgetMoved();
        const giveFrames = keepFramesBack();
        yield* Effect.sync(() => swipeTo(album));
        // The shell is told where it landed a microtask later, in the same task.
        yield* Effect.promise(() => Promise.resolve());
        expect(app.model().awaiting._tag).toBe("Arrival");
        yield* app.rest;
        expect(app.model().route._tag).toBe("Album");
        expect(isShownByBrowser()).toBe(true);
        yield* Effect.sync(giveFrames);
        yield* app.rest;
        expect(moved()).toEqual(nothingMoved);
        expect(isShownByBrowser()).toBe(false);
      }),
    );
  });

  // NOTE: how far down the page gone back to stands is read off the document
  // two frames after it is drawn (`MeasureReturnedPage`), and what the
  // navigation does for it comes after that, so it is held that long. The
  // album is opened by its tile each time: gone forward to, it would have no
  // page behind it that the app knows of, and nothing would be measured.
  test("has the navigation and the island as it was left with, and neither is seen to go there", () =>
    played("/new", (app) =>
      Effect.gen(function* () {
        yield* playFirst(app);
        const music = entryNow();
        const leaveDrawnBack = Effect.gen(function* () {
          yield* app.click(`a[href="${ALBUM}"]`);
          yield* goDownAlbum(app);
          expect(app.model().navigation).toBe("Minimized");
          expect(app.model().trail).toEqual([AppRoute.New()]);
          yield* Effect.sync(forgetMoved);
        });

        yield* leaveDrawnBack;
        yield* Effect.sync(() => moveTo(music, false));
        yield* app.rest;
        expect(app.model().navigation).toBe("Open");
        expect(styled).not.toEqual([]);
        expect(scripted).not.toEqual([]);

        yield* leaveDrawnBack;
        yield* Effect.sync(() => swipeTo(music));
        expect(app.model().navigation).toBe("Minimized");
        yield* app.rest;
        expect(app.model().navigation).toBe("Open");
        expect(moved()).toEqual(nothingMoved);
      }),
    ));
});

describe("the page ahead, gone forward to", () => {
  // NOTE: it is found as it was left, scrolled down, and measured as a page
  // gone back to is: the navigation draws back for it, and the island with it.
  test("has the navigation and the island as it was left with, and neither is seen to go there", () =>
    played("/new", (app) =>
      Effect.gen(function* () {
        yield* playFirst(app);
        const music = entryNow();
        yield* app.click(`a[href="${ALBUM}"]`);
        const album = entryNow();
        yield* Effect.sync(() => document.getElementById("album-page")?.scrollTo({ top: 150 }));
        yield* goDownAlbum(app);
        expect(app.model().navigation).toBe("Minimized");

        const goBack = Effect.gen(function* () {
          yield* Effect.sync(() => moveTo(music, false));
          yield* app.rest;
          expect(app.model().navigation).toBe("Open");
          yield* Effect.sync(forgetMoved);
        });

        yield* goBack;
        yield* Effect.sync(() => moveTo(album, false));
        yield* app.rest;
        expect(document.getElementById("album-page")?.scrollTop).toBe(150);
        expect(app.model().navigation).toBe("Minimized");
        expect(styled).not.toEqual([]);
        expect(scripted).not.toEqual([]);

        yield* goBack;
        yield* Effect.sync(() => swipeTo(album));
        yield* app.rest;
        expect(document.getElementById("album-page")?.scrollTop).toBe(150);
        expect(app.model().navigation).toBe("Minimized");
        expect(moved()).toEqual(nothingMoved);
      }),
    ));
});

describe("a move the app is never told of", () => {
  /** What was said is let go in a few frames, and what the listener does next is seen. */
  const isLetGo = (app: Played, next: string): Effect.Effect<void> =>
    Effect.gen(function* () {
      expect(isShownByBrowser()).toBe(true);
      yield* frames(5);
      expect(isShownByBrowser()).toBe(false);
      forgetMoved();
      yield* app.click(next);
      expect(viewTransitions).toBe(1);
    });

  test("to the same address with another fragment holds nothing that comes after it", () =>
    played("/", (app) =>
      Effect.gen(function* () {
        yield* Effect.sync(() => swipeTo({ url: "/#part", state: history.state }));
        expect(app.model().route._tag).toBe("Home");
        yield* isLetGo(app, 'a[href="/new"]');
      }),
    ));

  // NOTE: the address is all the Router goes by. Where the history has two
  // entries of one address side by side, it says nothing of going from one to
  // the other.
  test("between two entries of one address holds nothing that comes after it", () =>
    played("/new", (app) =>
      Effect.gen(function* () {
        const first = entryNow();
        yield* Effect.sync(() => history.pushState(first.state, "", first.url));
        yield* Effect.sync(() => swipeTo(first));
        expect(app.model().route._tag).toBe("New");
        yield* isLetGo(app, 'a[href="/"]');
      }),
    ));
});

describe("what holds a move the browser drew", () => {
  test("is not said of a move it did not draw", () => {
    moveTo(entryNow(), false);
    expect(isShownByBrowser()).toBe(false);
  });

  test("is said for as long as the browser draws nothing, however long that is", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const giveFrames = keepFramesBack();
    swipeTo(entryNow());
    vi.advanceTimersByTime(10_000);
    vi.useRealTimers();
    expect(isShownByBrowser()).toBe(true);
    giveFrames();
    await Effect.runPromise(frames(5));
    expect(isShownByBrowser()).toBe(false);
  });

  test("counts from the latest move, so one just made is not let go with the one before", async () => {
    swipeTo(entryNow());
    await Effect.runPromise(frames(2));
    swipeTo(entryNow());
    await Effect.runPromise(frames(2));
    expect(isShownByBrowser()).toBe(true);
    await Effect.runPromise(frames(3));
    expect(isShownByBrowser()).toBe(false);
  });
});

// NOTE: over the Navigation API the Router hears of a move from the browser
// itself and not from a `popstate`, so one cannot be said to it by hand: the
// move is made for real, and the browser's word that it drew it is put in its
// mouth, on the `navigate` that comes before the move and the `popstate` that
// comes after.
describe("over the Navigation API", () => {
  const sayBrowserDrew = (): void => {
    vi.spyOn(NavigateEvent.prototype, "hasUAVisualTransition", "get").mockReturnValue(true);
    vi.spyOn(PopStateEvent.prototype, "hasUAVisualTransition", "get").mockReturnValue(true);
  };

  test("a move the browser drew is held before the Router hears of it, and sets nothing moving", () =>
    played(
      "/",
      (app) =>
        Effect.gen(function* () {
          yield* app.click('a[href="/new"]');
          expect(app.model().route._tag).toBe("New");

          forgetMoved();
          yield* Effect.sync(() => history.back());
          yield* app.rest;
          expect(app.model().route._tag).toBe("Home");
          expect(viewTransitions).toBe(1);
          expect(styled).not.toEqual([]);

          // NOTE: heard after the Router's own listener, which was there first.
          const heldAsMade: Array<boolean> = [];
          const note = (): void => {
            heldAsMade.push(isShownByBrowser());
          };
          navigation.addEventListener("currententrychange", note);
          yield* Effect.addFinalizer(() =>
            Effect.sync(() => navigation.removeEventListener("currententrychange", note)),
          );

          forgetMoved();
          sayBrowserDrew();
          yield* Effect.sync(() => history.forward());
          yield* app.rest;
          expect(heldAsMade).toEqual([true]);
          expect(app.model().route._tag).toBe("New");
          expect(moved()).toEqual(nothingMoved);
          expect(isShownByBrowser()).toBe(false);
        }),
      NavigationHistory.layer,
    ));
});
