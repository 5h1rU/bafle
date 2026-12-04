import { Router } from "effect/ui";
import { BrowserHost, BrowserRouter } from "effect/ui/html";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { afterEach, beforeEach, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { App } from "../src/App.ts";
import { AppRoute, addressOf } from "../src/routes.ts";
import { MicrotaskScheduler } from "../src/scheduler.ts";
import { HistoryMoves, type Landing, landings, layer } from "../src/services/HistoryMoves.ts";
import * as NavigationHistory from "../src/services/NavigationHistory.ts";
import { firstTrack, fullTrack, secondTrack, trending } from "./visual/catalog.ts";
import { Answer, makeFakes, makeHistoryFake, routerOver, withHeldClock } from "./layers.ts";

// Where each move through the browser's history lands
// (`src/services/HistoryMoves.ts`), told three ways and held to one account:
// over the page's own Navigation API (`src/services/NavigationHistory.ts`),
// over the BrowserRouter on its `window.history`, which `src/entry.ts` gives
// a browser with no Navigation API, and by the fake. Over `window.history`
// each entry's position is read in the state the Router writes there, a
// format of the Router's own: those fail when it changes. Over the
// Navigation API it is the browser's own word. Then the app on each history:
// Back closes the expanded player though the page behind it is its own
// (playback rule 4), which takes the listener's move and, once it is
// answered, one of the app's.

const first = AppRoute.Track({ params: { trackId: firstTrack.id } });
const second = AppRoute.Track({ params: { trackId: secondTrack.id } });

/** The Router and where its moves land, over the page's Navigation API, as the entry provides them. */
const overNavigation = NavigationHistory.layer;

/** The same over `window.history`, as the entry provides them where there is no Navigation API. */
const overBrowser = Layer.provideMerge(
  layer,
  BrowserRouter.layer({ routes: AppRoute, scroll: false, focus: false, announce: false }),
);

/** Real time for the browser to make a move and say so. */
const settled = Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 250)));

let address = "";
let state: unknown = null;

// NOTE: an entry of the test's own, so that a move back never leaves the page
// that runs it. The address is put back after, and the entries stay.
beforeEach(async () => {
  address = `${location.pathname}${location.search}${location.hash}`;
  state = history.state;
  history.pushState(null, "", "/new");
  await page.viewport(390, 844);
});

afterEach(async () => {
  history.replaceState(state, "", address);
  await page.viewport(414, 896);
});

describe("where a move through the history lands", () => {
  const isTold = (go: (by: number) => void) =>
    Effect.gen(function* () {
      const router = yield* Router.Router;
      const { position } = yield* HistoryMoves;
      const told: Array<Landing> = [];
      yield* Effect.forkScoped(
        Stream.runForEach(landings, (landing) => Effect.sync(() => told.push(landing))),
      );
      yield* settled;
      const start = yield* position;
      // NOTE: the Router counts the entries it wrote, from the one it started
      // on. Over `window.history` that count is the position; over the
      // Navigation API the position is the browser's, which counts every
      // entry of the tab.
      const counted = router.location().index;
      const move = (by: number) =>
        Effect.andThen(
          Effect.sync(() => go(by)),
          settled,
        );
      const newMusic = AppRoute.New();

      // The app's own push and replace are no moves.
      yield* router.push(second);
      yield* router.push(first);
      yield* router.replace(second);
      yield* settled;
      expect(told).toEqual([]);
      expect(yield* position).toBe(start + 2);

      // Between two entries of one address: the Router delivers the same
      // place again, with the entry's index, and no position of its own.
      const standing = router.location();
      yield* move(-1);
      yield* move(1);
      expect(router.location()).toMatchObject({
        route: standing.route,
        url: standing.url,
        action: "pop",
        index: counted + 2,
      });
      expect(told).toEqual([
        { route: second, at: start + 1 },
        { route: second, at: start + 2 },
      ]);

      // Any other, over however many entries, each as the Router has it by then.
      yield* move(-2);
      expect(router.location().url).toBe("/new");
      yield* move(1);
      expect(told.slice(2)).toEqual([
        { route: newMusic, at: start },
        { route: second, at: start + 1 },
      ]);
      expect(yield* position).toBe(start + 1);

      // A push takes the place of what was ahead, and its entry's position.
      yield* router.push(first);
      yield* settled;
      yield* move(-1);
      yield* move(1);
      expect(told.at(-1)).toEqual({ route: first, at: start + 2 });
    }).pipe(Effect.scoped);

  it.live("is told over the Navigation API, with the position the browser gives the entry", () =>
    isTold((by) => history.go(by)).pipe(Effect.provide(overNavigation)),
  );

  it.live("and whichever way the move is asked for, by its distance or by the entry's key", () =>
    isTold((by) => {
      const entry = navigation.entries()[(navigation.currentEntry?.index ?? 0) + by];
      if (entry !== undefined) void navigation.traverseTo(entry.key).finished;
    }).pipe(Effect.provide(overNavigation)),
  );

  it.live("is told over `window.history`, with the position the Router gave the entry", () =>
    isTold((by) => history.go(by)).pipe(Effect.provide(overBrowser)),
  );

  it.live("and so by the fake", () => {
    const fake = makeHistoryFake("/new");
    return isTold((by) => fake.go(by)).pipe(Effect.provide(routerOver(fake)));
  });

  /** The pages the history says are round the entry, after two pushes and a move back. */
  const roundTheEntry = Effect.gen(function* () {
    const router = yield* Router.Router;
    const { around } = yield* HistoryMoves;
    yield* settled;
    yield* router.push(first);
    yield* router.push(second);
    yield* router.back;
    yield* settled;
    return yield* around;
  }).pipe(Effect.scoped);

  it.live("says the pages round the entry, over the Navigation API", () =>
    Effect.gen(function* () {
      const { behind, ahead } = yield* roundTheEntry;
      // NOTE: behind are the entries every test of this page left too.
      expect(behind.at(-1)).toEqual(AppRoute.New());
      expect(ahead).toEqual([second]);
    }).pipe(Effect.provide(overNavigation)),
  );

  it.live("and so by the fake", () => {
    const fake = makeHistoryFake("/new");
    return Effect.gen(function* () {
      expect(yield* roundTheEntry).toEqual({ behind: [AppRoute.New()], ahead: [second] });
    }).pipe(Effect.provide(routerOver(fake)));
  });

  it.live("says none over `window.history`, which knows of one entry alone", () =>
    Effect.gen(function* () {
      expect(yield* roundTheEntry).toEqual({ behind: [], ahead: [] });
    }).pipe(Effect.provide(overBrowser)),
  );

  it.live("has a position where the Router wrote no entry, over the Navigation API", () =>
    Effect.gen(function* () {
      const router = yield* Router.Router;
      const { position } = yield* HistoryMoves;
      const told: Array<Landing> = [];
      yield* Effect.forkScoped(
        Stream.runForEach(landings, (landing) => Effect.sync(() => told.push(landing))),
      );
      yield* settled;
      yield* router.push(first);
      const at = yield* position;
      // A fragment set by hand: an entry of the browser's, one further on, said to be added there.
      location.hash = "part";
      yield* settled;
      expect(told).toEqual([{ route: first, at: at + 1, added: true }]);
      history.back();
      yield* settled;
      expect(told.at(-1)).toEqual({ route: first, at });
      // An entry someone else wrote the old way is no move, and has its position too.
      history.pushState({ other: true }, "", "/radio");
      yield* settled;
      expect(told).toHaveLength(2);
      expect(yield* position).toBe(at + 1);
      history.back();
      yield* settled;
      expect(told.at(-1)).toEqual({ route: first, at });
    }).pipe(Effect.scoped, Effect.provide(overNavigation)),
  );

  it.live("has no position where the Router wrote no entry, over `window.history`", () =>
    Effect.gen(function* () {
      const router = yield* Router.Router;
      const told: Array<Landing> = [];
      yield* Effect.forkScoped(
        Stream.runForEach(landings, (landing) => Effect.sync(() => told.push(landing))),
      );
      yield* settled;
      yield* router.push(first);
      history.replaceState({ other: true }, "");
      yield* router.push(second);
      history.back();
      yield* settled;
      // The Router writes the entry it leaves, so its own state is there again.
      expect(told).toEqual([{ route: first, at: 1 }]);
      history.replaceState({ other: true }, "");
      window.dispatchEvent(new PopStateEvent("popstate"));
      yield* settled;
      expect(told.at(-1)).toEqual({ route: first, at: null });
    }).pipe(Effect.scoped, Effect.provide(overBrowser)),
  );
});

/** The entry the browser is at and what the history says is round it, as the entry of the app gives them to the shell. */
const shellProps = Effect.gen(function* () {
  const { route } = yield* Router.props(AppRoute);
  const moves = yield* HistoryMoves;
  const initialPosition = yield* moves.position;
  const { behind, ahead } = yield* moves.around;
  return { route, initialPosition, initialTrail: behind, initialAhead: ahead };
});

const press = (selector: string) =>
  Effect.andThen(
    Effect.sync(() => {
      const pressed = document.querySelector(selector);
      if (!(pressed instanceof HTMLElement)) throw new Error(`Nothing at ${selector}`);
      pressed.click();
    }),
    settled,
  );

const rowOf = (id: string) => `#new-page [data-track="${CSS.escape(id)}"]`;

/** The app on New, mounted as the entry mounts it, over fakes of its own, until the scope ends. */
const mounted = Effect.gen(function* () {
  const container = document.createElement("div");
  document.body.append(container);
  yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
  const root = yield* BrowserHost.mountEffect(App, shellProps, container);
  yield* settled;
  return root;
});

const fakesOfNew = () =>
  makeFakes({
    NewMusic: [Answer.value(trending)],
    TrackDetail: [({ trackId }) => Answer.value({ ...fullTrack, id: trackId })],
  });

describe.each([
  { history: "the Navigation API", over: overNavigation, knows: true },
  { history: "`window.history`", over: overBrowser, knows: false },
])("the expanded player on the browser's own history, over $history", ({ over, knows }) => {
  /**
   * The player opened over the page of the second track while it holds the
   * first, and gone on to the second: the page behind it is its own.
   */
  const overItsOwnPage = (fakes: ReturnType<typeof fakesOfNew>) =>
    Effect.gen(function* () {
      const root = yield* mounted;
      // NOTE: what is behind New is what the tests of this page left, where
      // the history says: New's own place in the trail is what is held to.
      const before = root.model()?.trail ?? [];
      yield* press(`${rowOf(firstTrack.id)} [data-row-play]`);
      fakes.engine.say({ phase: "Sounding", maybeDurationSeconds: Option.some(214) });
      yield* settled;
      yield* press(`${rowOf(secondTrack.id)} [aria-haspopup="menu"]`);
      yield* press('[role="menuitem"]:last-of-type');
      expect(location.pathname).toBe(addressOf(second));
      yield* press('[data-layout="island"] a');
      expect(location.pathname).toBe(addressOf(first));

      // An ordinary Back, and what is behind is still known.
      history.back();
      yield* settled;
      expect(location.pathname).toBe(addressOf(second));
      expect(root.model()?.trail).toEqual([...before, AppRoute.New()]);

      yield* press('[data-layout="island"] a');
      yield* press('[data-layout="expanded"] [aria-label^="Next track"]');
      expect(location.pathname).toBe(addressOf(second));
      expect(root.model()?.trail).toEqual([...before, AppRoute.New(), second]);
      return { root, before };
    });

  const isOnNew = ({ root, before }: Effect.Success<ReturnType<typeof overItsOwnPage>>): void => {
    expect(document.querySelector('[data-layout="expanded"]')).toBeNull();
    expect(location.pathname).toBe("/new");
    expect(root.model()?.route).toEqual(AppRoute.New());
    expect(root.model()?.trail).toEqual(before);
    expect(document.activeElement?.closest(rowOf(secondTrack.id))).not.toBeNull();
  };

  const playedOver = <A>(
    fakes: ReturnType<typeof fakesOfNew>,
    play: Effect.Effect<A, unknown, Effect.Services<typeof mounted> | HistoryMoves>,
  ) =>
    play.pipe(
      Effect.scoped,
      Effect.provide(Layer.mergeAll(over, MicrotaskScheduler, fakes.layer)),
      withHeldClock,
      Effect.runPromise,
    );

  test("opened over the page of the track it goes on to, is closed by one Back", () => {
    const fakes = fakesOfNew();
    return playedOver(
      fakes,
      Effect.gen(function* () {
        const app = yield* overItsOwnPage(fakes);
        history.back();
        yield* settled;
        yield* settled;
        isOnNew(app);
      }),
    );
  });

  test("and by its handle in one move, over the entry of its own page", () => {
    const fakes = fakesOfNew();
    return playedOver(
      fakes,
      Effect.gen(function* () {
        const app = yield* overItsOwnPage(fakes);
        const told: Array<Landing> = [];
        yield* Effect.forkScoped(
          Stream.runForEach(landings, (landing) => Effect.sync(() => told.push(landing))),
        );
        yield* settled;
        const at = app.root.model()?.at ?? 0;
        yield* press('[data-layout="expanded"] [aria-label="Close the player"]');
        yield* settled;
        isOnNew(app);
        expect(told).toEqual([{ route: AppRoute.New(), at: at - 2 }]);
      }),
    );
  });

  test(`loaded again in the middle of the history, the app ${knows ? "knows" : "knows nothing of"} the pages round its entry`, () => {
    const fakes = fakesOfNew();
    return playedOver(
      fakes,
      Effect.gen(function* () {
        // The first time: New, then a track's page, and back.
        const { trail, at } = yield* Effect.gen(function* () {
          const root = yield* mounted;
          yield* press(`${rowOf(secondTrack.id)} [aria-haspopup="menu"]`);
          yield* press('[role="menuitem"]:last-of-type');
          expect(location.pathname).toBe(addressOf(second));
          history.back();
          yield* settled;
          expect(root.model()?.ahead).toEqual([second]);
          return { trail: root.model()?.trail ?? [], at: root.model()?.at };
        }).pipe(Effect.scoped);

        // Again, as after a reload: nothing of the first is left but the history.
        const root = yield* mounted;
        expect(root.model()?.route).toEqual(AppRoute.New());
        expect(root.model()?.at).toBe(at);
        expect(root.model()?.ahead).toEqual(knows ? [second] : []);
        expect(root.model()?.trail).toEqual(knows ? trail : []);

        // Forward is to a page it knows, where the history said.
        history.forward();
        yield* settled;
        expect(root.model()?.route).toEqual(second);
        expect(root.model()?.trail.at(-1)).toEqual(AppRoute.New());
        expect(root.model()?.trail).toEqual(knows ? [...trail, AppRoute.New()] : [AppRoute.New()]);
      }),
    );
  });
});
