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
import { firstTrack, fullTrack, secondTrack, trending } from "./visual/catalog.ts";
import { Answer, makeFakes, makeHistoryFake, routerOver, withHeldClock } from "./layers.ts";

// Where each move through the browser's history lands
// (`src/services/HistoryMoves.ts`): the browser's Layer over the
// BrowserRouter on this page's own `window.history`, as `src/entry.ts`
// provides the two, and the fake, held to it. It reads each entry's position
// in the state the Router writes there, a format of the Router's own: these
// fail when it changes. Then the app on that history: Back closes the
// expanded player though the page behind it is its own (playback rule 4),
// which takes the listener's move and, once it is answered, one of the app's.

const first = AppRoute.Track({ params: { trackId: firstTrack.id } });
const second = AppRoute.Track({ params: { trackId: secondTrack.id } });

/** The Router and where its moves land, over the page's own history, as the entry provides them. */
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
        index: start + 2,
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

  it.live("is told by the browser's Layer, with the position the Router gave the entry", () =>
    isTold((by) => history.go(by)).pipe(Effect.provide(overBrowser)),
  );

  it.live("and so by the fake", () => {
    const fake = makeHistoryFake("/new");
    return isTold((by) => fake.go(by)).pipe(Effect.provide(routerOver(fake)));
  });

  it.live("has no position where the Router wrote no entry", () =>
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

describe("the expanded player on the browser's own history", () => {
  test("opened over the page of the track it goes on to, is closed by one Back", () => {
    const fakes = makeFakes({
      NewMusic: [Answer.value(trending)],
      TrackDetail: [({ trackId }) => Answer.value({ ...fullTrack, id: trackId })],
    });
    const container = document.createElement("div");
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
    return Effect.gen(function* () {
      document.body.append(container);
      yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
      const root = yield* BrowserHost.mountEffect(App, Router.props(AppRoute), container);
      yield* settled;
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
      expect(root.model()?.trail).toEqual([AppRoute.New()]);

      yield* press('[data-layout="island"] a');
      yield* press('[data-layout="expanded"] [aria-label^="Next track"]');
      expect(location.pathname).toBe(addressOf(second));
      expect(root.model()?.trail).toEqual([AppRoute.New(), second]);

      history.back();
      yield* settled;
      yield* settled;
      expect(document.querySelector('[data-layout="expanded"]')).toBeNull();
      expect(location.pathname).toBe("/new");
      expect(root.model()?.route).toEqual(AppRoute.New());
      expect(root.model()?.trail).toEqual([]);
      expect(document.activeElement?.closest(rowOf(secondTrack.id))).not.toBeNull();
    }).pipe(
      Effect.scoped,
      Effect.provide(Layer.mergeAll(overBrowser, MicrotaskScheduler, fakes.layer)),
      withHeldClock,
      Effect.runPromise,
    );
  });
});
