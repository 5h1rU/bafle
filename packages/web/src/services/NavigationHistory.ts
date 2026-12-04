import { Router } from "effect/ui";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { AppRoute } from "../routes.ts";
import { HistoryMoves, type Landing, pagesAround } from "./HistoryMoves.ts";

// THE HISTORY, OVER THE NAVIGATION API

// The history the Router runs on, kept by the browser's Navigation API
// (`window.navigation`) in place of `window.history`, and beside it where
// each move through it lands (`HistoryMoves`). Effect UI's Router is the same
// engine either way (`Router.make`): what changes is what it writes to and
// hears from. `test/spikes/navigationApi.test.ts` holds a browser to what is
// leaned on here.
//
// What the Navigation API says that `window.history` does not:
//
// - every entry is the browser's own to tell apart (`key`) and to place
//   (`index`), so no position is read out of the state the Router writes in
//   an entry, a format of its own (`layer` in `HistoryMoves.ts`), and an
//   entry the Router did not write has one too;
// - a move through the history is heard before it is made (`navigate`), with
//   the entry it leads to and whether the browser drew it, and again as it is
//   made (`currententrychange`), which is heard here once and told to the
//   Router and then to the app, in that order, by this one listener;
// - an entry is gone to by its key (`traverseTo`), wherever the browser has
//   got to by then;
// - the entries are all there to read (`entries`), each with its address, and
//   still are when the app is loaded again in the middle of them.

/** Whether the browser has the Navigation API. One that has not runs the Router over `window.history`. */
export const isSupported = (): boolean => "navigation" in globalThis;

/** What tells a navigation of the Router's own, on its `navigate`, from any other. */
const OURS = { by: "bafle/NavigationHistory" };

/**
 * A move through the history that was made: where it landed, and whether the
 * entry it landed on is one just added there, as a fragment set by hand adds
 * one, in the place of all that was ahead.
 */
type Moved = Readonly<{ at: number; added: boolean }>;

export interface NavigationHistory {
  /** What the Router writes to and hears from. */
  readonly history: Router.History;
  /**
   * The position of the entry the browser is at: how many entries stand
   * before it, counted as the app is loaded and kept from then on, whatever
   * the browser does with the entries it no longer keeps.
   */
  readonly position: () => number;
  /**
   * The addresses of the entries round the one the browser is at, those
   * behind it and those ahead, each in the order the history has them and as
   * far as they are of this document: a move to one past that loads the app
   * anew, which then starts from there.
   */
  readonly around: () => Readonly<{ behind: ReadonlyArray<string>; ahead: ReadonlyArray<string> }>;
  /** Moves to the entry at a position, by its key. One that is not there, or is the one the browser is at, is no move. */
  readonly goTo: (at: number) => void;
  /** Hears each move the Router was told of, right after it was: Back, Forward, or a fragment set by hand. */
  readonly moved: (hear: (move: Moved) => void) => () => void;
  /** Stops listening to the browser. */
  readonly stop: () => void;
}

const ignore = (): void => undefined;

/** A navigation's two promises are refused when another overtakes it, which is no fault. */
const forget = ({ committed, finished }: NavigationResult): void => {
  committed?.catch(ignore);
  finished?.catch(ignore);
};

/**
 * The history of `view`, over its Navigation API.
 *
 * NOTE: a navigation asked of `navigation.navigate` would load the page
 * anew. The Router's own are intercepted on their `navigate`, which keeps the
 * document, and with nothing to wait for the entry is written before
 * `navigate` returns, as `pushState` writes it: the Router reads it back in
 * the same breath (`go` in `effect/src/ui/Router.ts`). The focus and the
 * scroll are the app's (`manual`). A move through the history is not
 * intercepted: between two entries of one document it needs no help to keep
 * it, and the browser goes on restoring the scroll as it did.
 */
export const make = (view: Window & typeof globalThis): NavigationHistory => {
  const { navigation, location } = view;
  const pops = new Set<(url: string, state: unknown, animated?: boolean) => void>();
  const moves = new Set<(move: Moved) => void>();
  const address = (): string => `${location.pathname}${location.search}${location.hash}`;
  const index = (): number => navigation.currentEntry?.index ?? 0;
  const state = (): unknown => navigation.currentEntry?.getState();

  /** The entry the position was last worked out for, by its key, and that position. */
  let placed = { key: navigation.currentEntry?.key ?? "", at: index() };

  // NOTE: the browser's `index` is no position to keep. A browser keeps so
  // many entries (Chromium, 50 for a tab) and, past that, lets go of the
  // oldest for each one added: the rest are then numbered again, each one
  // less, some time after the push and with no event to say so (seen in
  // Chromium 2026-12-04). The shell counts on from the position it was given,
  // so a position that fell behind named another entry, or none, and the
  // player could not be closed. An entry's key is its own for good. So the
  // position is kept by the key of the entry it is of, and that of another
  // entry is worked out from how far the two stand apart, read at one moment.
  const position = (): number => {
    const current = navigation.currentEntry;
    if (current === null || current.key === placed.key) return placed.at;
    const before = navigation.entries().find((entry) => entry.key === placed.key);
    placed = {
      key: current.key,
      at: before === undefined ? current.index : placed.at + current.index - before.index,
    };
    return placed.at;
  };

  /** The entry at a position, where the browser keeps one. */
  const entryAt = (at: number): NavigationHistoryEntry | undefined =>
    navigation.entries()[index() + at - position()];

  /** What the `navigate` last heard is of: whether the Router is to be told of it, and whether the browser drew it. */
  let coming: Readonly<{ told: boolean; animated: boolean }> = { told: false, animated: false };

  const onNavigate = (event: NavigateEvent): void => {
    const ours = event.info === OURS;
    // NOTE: `popstate` tells of a fragment set by hand as it tells of Back,
    // and the Router has always heard both. A `pushState` of someone else's
    // it never heard of, and does not here.
    coming = {
      told: event.navigationType === "traverse" || (event.hashChange && !ours),
      animated: event.navigationType === "traverse" && event.hasUAVisualTransition,
    };
    if (ours && event.canIntercept) event.intercept({ focusReset: "manual", scroll: "manual" });
  };

  /** How many times the entry the browser is at has changed, or been written again. */
  let changes = 0;

  const onChange = (event: NavigationCurrentEntryChangeEvent): void => {
    changes += 1;
    // NOTE: worked out at every change, the Router's own among them, while
    // the entry it was last worked out for is still there to count from.
    const at = position();
    const { told, animated } = coming;
    coming = { told: false, animated: false };
    if (!told && event.navigationType !== "traverse") return;
    const url = address();
    const entry = state();
    pops.forEach((popped) => popped(url, entry, animated));
    const added = event.navigationType === "push";
    moves.forEach((hear) => hear({ at, added }));
  };

  navigation.addEventListener("navigate", onNavigate);
  navigation.addEventListener("currententrychange", onChange);

  /** Writes an entry as `window.history` writes one, and the Router's state in it after. */
  const writeOldWay = (how: "push" | "replace", url: string, entry: unknown): void => {
    if (how === "push") view.history.pushState(null, "", url);
    else view.history.replaceState(null, "", url);
    try {
      navigation.updateCurrentEntry({ state: entry });
    } catch {
      // The address is written, which is what is read again.
    }
  };

  /**
   * Writes an entry, the Router's state in it.
   *
   * NOTE: the Router takes the entry to be written when this returns, and
   * the Navigation API does not always write it. As the page is put away
   * (`pagehide`), when the Router writes what Search's field last held,
   * `navigate` is refused and says so only on its promises, where
   * `replaceState` still writes (seen in Chromium 2026-12-04). So whether the
   * entry was written is looked at, and one that was not is written the old
   * way.
   */
  const write =
    (how: "push" | "replace") =>
    (url: string, entry: unknown): void => {
      const before = changes;
      try {
        forget(navigation.navigate(url, { state: entry, history: how, info: OURS }));
      } catch {
        // Refused aloud: it was not written either.
      }
      if (changes === before) writeOldWay(how, url, entry);
    };

  /** The address of an entry of this document, and none for any other. */
  const addressOf = (entry: NavigationHistoryEntry | undefined): string | undefined => {
    if (entry === undefined || !entry.sameDocument || entry.url === null) return undefined;
    const { pathname, search } = new URL(entry.url);
    return `${pathname}${search}`;
  };

  /** The addresses from the entry at `from` on, a `step` at a time, for as long as they are of this document. */
  const addressesFrom = (from: number, step: 1 | -1): ReadonlyArray<string> => {
    const entries = navigation.entries();
    const found: Array<string> = [];
    for (let index = from; ; index += step) {
      const maybeAddress = addressOf(entries[index]);
      if (maybeAddress === undefined) return found;
      found.push(maybeAddress);
    }
  };

  return {
    around: () => ({
      behind: addressesFrom(index() - 1, -1).toReversed(),
      ahead: addressesFrom(index() + 1, 1),
    }),
    goTo: (at) => {
      const target = entryAt(at);
      if (target !== undefined && at !== position()) forget(navigation.traverseTo(target.key));
    },
    history: {
      current: () => ({ url: address(), state: state() }),
      push: write("push"),
      replace: write("replace"),
      // NOTE: an entry past those of this origin is another site's, or the
      // new tab's: the Navigation API has no key for it, and the old way goes
      // there as it always did.
      go: (delta) => {
        const target = navigation.entries()[index() + delta];
        if (target === undefined) view.history.go(delta);
        else forget(navigation.traverseTo(target.key));
      },
      load: (href) => location.assign(href),
      listen: (popped) => {
        pops.add(popped);
        return () => {
          pops.delete(popped);
        };
      },
    },
    position,
    moved: (hear) => {
      moves.add(hear);
      return () => {
        moves.delete(hear);
      };
    },
    stop: () => {
      navigation.removeEventListener("navigate", onNavigate);
      navigation.removeEventListener("currententrychange", onChange);
    },
  };
};

// NOTE: the time between two writes that stay on the page, as the
// BrowserRouter has it (`replaceInterval` in `effect/src/ui/html/BrowserRouter.ts`):
// Search's field writes its text in the address at every key, and a browser
// refuses a history written too often.
const REPLACED_EVERY = "200 millis";

/**
 * The Router over the page's Navigation API, and where each move through its
 * history lands, as `entry.ts` gives them to the app in a browser that has
 * one.
 *
 * NOTE: it is `Router.make`, and none of what the BrowserRouter adds round
 * it, which the app has turned off or does not use: the scroll, the focus and
 * the announcements are the shell's (navigation rules 9 and 11), every link
 * within the app is an `AppLink`, which says it was pressed and is followed
 * by nobody (navigation rule 2), and nothing is asked ahead by the Router or
 * blocked.
 */
export const layer: Layer.Layer<Router.Services | HistoryMoves> = Layer.unwrap(
  Effect.gen(function* () {
    const view = globalThis.window;
    const over = yield* Effect.acquireRelease(
      Effect.sync(() => make(view)),
      ({ stop }) => Effect.sync(stop),
    );
    const router = Router.make({
      routes: AppRoute,
      history: over.history,
      throttle: {
        interval: REPLACED_EVERY,
        flushOn: (flush) => {
          view.addEventListener("pagehide", flush);
          return () => view.removeEventListener("pagehide", flush);
        },
      },
    });
    const moves = Layer.effect(
      HistoryMoves,
      Effect.map(Router.Router, (told) => ({
        position: Effect.sync(over.position),
        around: Effect.sync(() => {
          const { behind, ahead } = over.around();
          return pagesAround(behind, ahead);
        }),
        goTo: (at) => Effect.sync(() => over.goTo(at)),
        // NOTE: the Router was told first, by the one listener, so the
        // address it stands at is the entry's.
        landings: Stream.callback<Landing>((queue) =>
          Effect.acquireRelease(
            Effect.sync(() =>
              over.moved(({ at, added }) => {
                const maybeRoute = AppRoute.parse(told.location().url);
                if (Option.isSome(maybeRoute)) {
                  Queue.offerUnsafe(
                    queue,
                    added
                      ? { route: maybeRoute.value, at, added }
                      : { route: maybeRoute.value, at },
                  );
                }
              }),
            ),
            (stop) => Effect.sync(stop),
          ).pipe(Effect.flatMap(() => Effect.never)),
        ),
      })),
    );
    return Layer.provideMerge(moves, router);
  }),
);
