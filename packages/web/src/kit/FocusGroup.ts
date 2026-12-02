import { Mount } from "effect/ui";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { type Box, STEP_KEYS, steppedFrom } from "../step.ts";

// LISTS THE TAB KEY STOPS AT ONCE

// A shelf of twenty tiles was twenty stops of the Tab key, and a list of
// forty songs eighty: to reach what stood under it, a listener using the
// keys went through every one. A list that says it is a group
// (`FOCUS_GROUP`) is one stop. Tab comes to the piece of it the focus was
// last on, or its first, and goes on past the list; the arrows, Home and End
// go between its pieces, those that say `FOCUS_STOP` (`steppedFrom` in
// `step.ts`). ui-kit has the working out of a list in one line
// (`ListNavigation`) and none for pieces in several, nor a part that keeps
// the one stop.
//
// To assistive technology such a list is a grid (`FOCUS_GRID`), the role of
// a group of pieces the arrows go between: it is entered as one thing, by
// its name and its size, and each piece says its place in it. A piece is in
// a cell (`GRID_CELL`) of a row (`GRID_ROW`): a tile is a row of one cell, a
// song a row of two, the control that plays it and the one beside it, so a
// song says that it has two. A plain list says none of that, and the arrows
// had to be guessed at.
//
// Which piece Tab stops at is the document's, as where the focus is: it is
// written on the pieces themselves (`tabindex`) and is no part of a Model.
// The views write no `tabindex` of their own that changes, so the renderer
// leaves what is written here as it is; a piece drawn later is seen as it
// comes, and takes its place among the others.
//
// One Mount keeps every such list in the document, bound once by the shell
// (`KeepTabStops`): a list says what it is in its attributes and binds
// nothing, so a view that draws one asks nothing of whoever draws it.

/** What a list the Tab key stops at once says of itself, in its attributes. */
export const FOCUS_GROUP_ATTRIBUTE = "data-focus-group";
export const FOCUS_GROUP = { [FOCUS_GROUP_ATTRIBUTE]: "" } as const;

/** A list the Tab key stops at once, as it is said to assistive technology: a grid. */
export const GRID = { role: "grid" } as const;
export const FOCUS_GRID = { ...GRID, ...FOCUS_GROUP } as const;

/** A row of a grid, and a cell of a row: what holds a piece. */
export const GRID_ROW = { role: "row" } as const;
export const GRID_CELL = { role: "gridcell" } as const;

/** What a piece of such a list says of itself. */
export const FOCUS_STOP_ATTRIBUTE = "data-focus-stop";
export const FOCUS_STOP = { [FOCUS_STOP_ATTRIBUTE]: "" } as const;

const GROUPS = `[${FOCUS_GROUP_ATTRIBUTE}]`;
const STOPS = `[${FOCUS_STOP_ATTRIBUTE}]`;

const boxOf = (piece: HTMLElement): Box => {
  const { left, top, right, bottom } = piece.getBoundingClientRect();
  return { left, top, right, bottom };
};

// NOTE: a piece that is holding something answers the arrows itself: the
// handle of a song taken up moves the song (`aria-pressed`), and a control
// whose menu is open moves through the menu (`aria-expanded`).
const answersItself = (piece: HTMLElement): boolean =>
  piece.getAttribute("aria-pressed") === "true" || piece.getAttribute("aria-expanded") === "true";

const piecesOf = (group: Element): ReadonlyArray<HTMLElement> =>
  Array.from(group.querySelectorAll<HTMLElement>(STOPS)).filter(
    (piece) => !piece.matches(":disabled"),
  );

const pieceOf = (target: EventTarget | null): HTMLElement | undefined =>
  target instanceof HTMLElement && target.matches(STOPS) ? target : undefined;

/**
 * The row that Home or End go to in a list that draws only the rows near the
 * screen (a long list, `VirtualList` in `components/TrackList.ts`), when it
 * is not drawn: the list says how many rows it has in all (`aria-rowcount`),
 * and each row which it is (`aria-rowindex`). Nothing in any other list.
 */
const undrawnEnd = (group: Element, key: string): Option.Option<string> => {
  if (key !== "Home" && key !== "End") return Option.none();
  const count = Number(group.getAttribute("aria-rowcount"));
  if (!Number.isInteger(count) || count < 1) return Option.none();
  const wanted = String(key === "Home" ? 1 : count);
  return group.querySelector(`[aria-rowindex="${wanted}"]`) === null
    ? Option.some(wanted)
    : Option.none();
};

/** The element a list is scrolled by: the nearest one round it that scrolls. */
const scrollerOf = (element: Element): Element | null => {
  for (let at = element.parentElement; at !== null; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if ((overflowY === "auto" || overflowY === "scroll") && at.scrollHeight > at.clientHeight) {
      return at;
    }
  }
  return null;
};

/** How many frames a list is given to draw the row it was scrolled to. */
const FRAMES_TO_DRAW = 30;

/**
 * Takes a list that draws only the rows near the screen to its first row or
 * its last, and gives the focus to its first piece or its last once that row
 * is drawn.
 */
const reachEnd = (group: Element, key: string, wanted: string): void => {
  const scroller = scrollerOf(group);
  if (scroller === null) return;
  if (key === "Home") group.scrollIntoView({ block: "start" });
  else scroller.scrollTop = scroller.scrollHeight;
  let frames = 0;
  const focusWhenDrawn = () => {
    if (group.querySelector(`[aria-rowindex="${wanted}"]`) === null) {
      frames += 1;
      if (frames < FRAMES_TO_DRAW) requestAnimationFrame(focusWhenDrawn);
      return;
    }
    const drawn = piecesOf(group).filter((piece) => piece.getClientRects().length > 0);
    (key === "Home" ? drawn[0] : drawn.at(-1))?.focus();
  };
  requestAnimationFrame(focusWhenDrawn);
};

/**
 * Keeps one stop of the Tab key in every list under `root` that says it is a
 * group, and moves the focus between a list's pieces with the arrows, Home
 * and End, until what it returns is called. Home and End go to a long list's
 * first row and its last even when it has not drawn them (`undrawnEnd`).
 */
export const keepTabStops = (root: HTMLElement): (() => void) => {
  const document = root.ownerDocument;
  const listeners = new AbortController();
  /** The piece of each list that Tab stops at. */
  const held = new WeakMap<Element, HTMLElement>();

  const settle = (group: Element): void => {
    const all = piecesOf(group);
    const before = held.get(group);
    const stop =
      all.find((piece) => piece === document.activeElement) ??
      (before !== undefined && all.includes(before) ? before : all[0]);
    if (stop === undefined) return;
    held.set(group, stop);
    for (const piece of all) {
      const index = piece === stop ? "0" : "-1";
      if (piece.getAttribute("tabindex") !== index) piece.setAttribute("tabindex", index);
    }
  };

  root.addEventListener(
    "focusin",
    (event) => {
      const piece = pieceOf(event.target);
      const group = piece?.closest(GROUPS);
      if (piece !== undefined && group != null && held.get(group) !== piece) settle(group);
    },
    { signal: listeners.signal },
  );

  // NOTE: heard on the document as the key goes down to the piece, before
  // Effect UI hears it (it listens on the way down too, from the root
  // element of the document): ui-kit's menu opens on an arrow pressed on its
  // control, and in a list the arrows go from song to song, the menu's
  // control among them. The menu still opens with Enter, Space or a press.
  // Whatever else listens on the document or the window hears the key all
  // the same: how the listener reaches the app, and the sound's unlocking.
  document.addEventListener(
    "keydown",
    (event) => {
      const modified = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
      if (!STEP_KEYS.has(event.key) || modified || event.isComposing) return;
      const from = pieceOf(event.target);
      const group = from?.closest(GROUPS);
      if (from === undefined || group == null || !root.contains(group) || answersItself(from)) {
        return;
      }
      event.stopPropagation();
      const undrawn = undrawnEnd(group, event.key);
      if (Option.isSome(undrawn)) {
        event.preventDefault();
        reachEnd(group, event.key, undrawn.value);
        return;
      }
      // A piece that is not drawn has no place to go to by.
      const drawn = piecesOf(group).filter((piece) => piece.getClientRects().length > 0);
      Option.match(steppedFrom(event.key, drawn.indexOf(from), drawn.map(boxOf)), {
        onNone: () => undefined,
        onSome: (to) => {
          event.preventDefault();
          drawn[to]?.focus();
        },
      });
    },
    { capture: true, signal: listeners.signal },
  );

  // NOTE: only the lists that something was drawn in, or taken out of, are
  // gone through again: the second of a sound's progress is written
  // somewhere in the document every second.
  const changes = new MutationObserver((records) => {
    const changed = new Set<Element>();
    for (const { target, addedNodes } of records) {
      const within = target instanceof Element ? target.closest(GROUPS) : null;
      if (within !== null) changed.add(within);
      for (const added of addedNodes) {
        if (!(added instanceof Element)) continue;
        if (added.matches(GROUPS)) changed.add(added);
        for (const group of added.querySelectorAll(GROUPS)) changed.add(group);
      }
    }
    for (const group of changed) settle(group);
  });
  changes.observe(root, { childList: true, subtree: true });
  for (const group of root.querySelectorAll(GROUPS)) settle(group);

  return () => {
    listeners.abort();
    changes.disconnect();
  };
};

/**
 * Bound once, by the shell: every list in the document that says it is a
 * group is one stop of the Tab key, for as long as the app is drawn.
 */
// NOTE: what it is bound to only gives it the document. A list is drawn in
// the page, in the queue's column and in the navigation's, and no one
// element short of the body holds them all.
export const KeepTabStops = Mount.make("KeepTabStops", {}, (element: HTMLElement) =>
  Effect.acquireRelease(
    Effect.sync(() => keepTabStops(element.ownerDocument.body)),
    (stop) => Effect.sync(stop),
  ).pipe(Effect.andThen(Effect.never), Effect.scoped),
);
