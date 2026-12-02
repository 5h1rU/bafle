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
 * many entries were added before it. An entry the Router did not write has
 * none (an address given a `#` by hand).
 */
export type Landing = Readonly<{ route: AppRoute; at: number | null }>;

export class HistoryMoves extends Context.Service<
  HistoryMoves,
  {
    /** The position of the entry the browser is at now. */
    readonly position: Effect.Effect<number>;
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

// THE BROWSER

/**
 * The moves through the page's own history, over the Router.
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
 */
export interface HistoryFake extends ReturnType<typeof Router.memoryHistory> {
  readonly moves: Layer.Layer<HistoryMoves>;
}

export const makeFake = (url: string): HistoryFake => {
  const history = Router.memoryHistory(url);
  const told = channel<Landing>();
  return {
    ...history,
    go: (delta) => {
      const from = history.index();
      history.go(delta);
      if (history.index() === from) return;
      const { url: landed, state } = history.current();
      const landing = landingOn(landed, state);
      if (Option.isSome(landing)) told.push(landing.value);
    },
    moves: Layer.succeed(HistoryMoves, {
      position: Effect.sync(() => positionNow(history.current().state)),
      landings: told.stream,
    }),
  };
};
