import { Router } from "effect/ui";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { AppRoute } from "../routes.ts";
import { channel, fromEvent } from "./streams.ts";

// HISTORY MOVES

// Where each move through the browser's history lands, which takes more than
// the Router says. It tells of an address, and one address can be behind and
// ahead at once, so Back cannot be told from Forward by it. Of a move between
// two entries of one address it delivers the same place again (`popped` in
// `effect/src/ui/Router.ts`), though other pages are behind it then.

/**
 * The entry the browser landed on: its page, and its position, which is how
 * many entries were added before it. Over `window.history` an entry the
 * Router did not write has none (an address given a `#` by hand); over the
 * Navigation API every entry has one.
 */
export type Landing = Readonly<{
  route: AppRoute;
  at: number | null;
  /**
   * Whether the entry is one just added where the browser was, in the place
   * of all that was ahead, and not one it went back or forward to: a
   * fragment set by hand adds one. Only a history that tells the two apart
   * says so.
   */
  added?: boolean;
}>;

/**
 * The pages of the entries round the one the browser is at, as far as the
 * history itself can say: those right behind it, the nearest last, and those
 * right ahead, the nearest first.
 */
export type Around = Readonly<{
  behind: ReadonlyArray<AppRoute>;
  ahead: ReadonlyArray<AppRoute>;
}>;

const NOTHING_AROUND: Around = { behind: [], ahead: [] };

/**
 * The pages at the addresses round an entry, each list as far as it goes
 * unbroken from that entry: an address that is no page of the app's ends it,
 * since what is past it is not right behind or right ahead.
 */
export const pagesAround = (
  behind: ReadonlyArray<string>,
  ahead: ReadonlyArray<string>,
): Around => {
  const unbroken = (addresses: ReadonlyArray<string>): ReadonlyArray<AppRoute> => {
    const pages: Array<AppRoute> = [];
    for (const address of addresses) {
      const maybeRoute = AppRoute.parse(address);
      if (Option.isNone(maybeRoute)) break;
      pages.push(maybeRoute.value);
    }
    return pages;
  };
  return { behind: unbroken(behind.toReversed()).toReversed(), ahead: unbroken(ahead) };
};

export class HistoryMoves extends Context.Service<
  HistoryMoves,
  {
    /** The position of the entry the browser is at now. */
    readonly position: Effect.Effect<number>;
    /**
     * The pages round that entry, for the shell to start from when the app
     * is loaded again in the middle of a history (navigation rule 9). A
     * history that cannot say knows of none.
     */
    readonly around: Effect.Effect<Around>;
    /**
     * Moves to the entry at a position, over however many entries. Where the
     * history has a key for each entry it goes to that very entry, wherever
     * the browser has got to by then; where it has not, it goes the distance
     * there is from where the browser is now.
     */
    readonly goTo: (at: number) => Effect.Effect<void>;
    /** Where each move lands, Back, Forward or the app's own, once the Router has heard of it. */
    readonly landings: Stream.Stream<Landing>;
  }
>()("bafle/HistoryMoves") {}

/** Where each move through the history lands, told as it is made. */
export const landings: Stream.Stream<Landing, never, HistoryMoves> = Stream.unwrap(
  Effect.map(HistoryMoves, (moves) => moves.landings),
);

// NOTE: the Router keeps the position in each entry's own state, where a
// reload finds it again (`stateKey` and `EntryState` in
// `effect/src/ui/Router.ts`). Its `Location` says an `index` too, but that
// is 0 for an entry the Router did not write, which has no position here. The
// format is its own, and is read here and nowhere else. An entry it cannot
// be read from has no position, and what is round it is forgotten rather
// than trusted (`retraced` in `App.ts`). `test/historyMoves.test.ts` fails
// when the format changes.
const EntryState = Schema.Struct({
  "effect/ui": Schema.Struct({ index: Schema.Number }),
});

const positionIn = (state: unknown): Option.Option<number> =>
  Option.map(Schema.decodeUnknownOption(EntryState)(state), ({ "effect/ui": { index } }) => index);

/** The position the Router takes an entry to be at: the first, when it did not write the entry. */
export const FIRST_POSITION = 0;

const landingOn = (url: string, state: unknown): Option.Option<Landing> =>
  Option.map(AppRoute.parse(url), (route) => ({
    route,
    at: Option.getOrNull(positionIn(state)),
  }));

const positionNow = (state: unknown): number =>
  Option.getOrElse(positionIn(state), () => FIRST_POSITION);

// THE BROWSER, OVER `window.history`

/**
 * The moves through the page's own history, over the BrowserRouter: for a
 * browser with no Navigation API. One that has it is told by the browser
 * itself where an entry stands (`NavigationHistory.ts`), and reads nothing
 * of the Router's.
 *
 * NOTE: by the time a move is heard here the Router has heard it, so the
 * address it stands at and the entry's state are of one entry. Both listen
 * at the window and neither on the way down, so they hear it in the order
 * they began to, and the Router began first, since this is built over it.
 * Listening on the way down would change nothing in Chromium, which keeps to
 * that same order at the window itself.
 */
export const layer: Layer.Layer<HistoryMoves, never, Router.Router> = Layer.effect(
  HistoryMoves,
  Effect.map(Router.Router, (router) => ({
    position: Effect.sync(() => positionNow(globalThis.history.state)),
    // NOTE: `window.history` says how many entries there are, and nothing of
    // any but the one the browser is at.
    around: Effect.succeed(NOTHING_AROUND),
    // NOTE: a distance of none is no move, and is not asked for: `go(0)`
    // loads the page again.
    goTo: (at) =>
      Effect.sync(() => {
        const distance = at - positionNow(globalThis.history.state);
        if (distance !== 0) globalThis.history.go(distance);
      }),
    landings: fromEvent(
      () => globalThis.window,
      "popstate",
      {},
      () => landingOn(router.location().url, globalThis.history.state),
    ),
  })),
);

// THE FAKE

/**
 * A history kept in memory, as `Router.memoryHistory` keeps it, for the
 * Router to be over, and the Layer that tells the app where its moves land.
 * It knows the pages round an entry, as the Navigation API does.
 */
export interface HistoryFake extends ReturnType<typeof Router.memoryHistory> {
  readonly moves: Layer.Layer<HistoryMoves>;
}

export const makeFake = (url: string): HistoryFake => {
  const history = Router.memoryHistory(url);
  const told = channel<Landing>();
  const go = (delta: number): void => {
    const from = history.index();
    history.go(delta);
    if (history.index() === from) return;
    const { url: landed, state } = history.current();
    const landing = landingOn(landed, state);
    if (Option.isSome(landing)) told.push(landing.value);
  };
  return {
    ...history,
    go,
    moves: Layer.succeed(HistoryMoves, {
      position: Effect.sync(() => positionNow(history.current().state)),
      around: Effect.sync(() => {
        const addresses = history.entries();
        const index = history.index();
        return pagesAround(addresses.slice(0, index), addresses.slice(index + 1));
      }),
      goTo: (at) => Effect.sync(() => go(at - positionNow(history.current().state))),
      landings: told.stream,
    }),
  };
};
