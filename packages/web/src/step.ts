import * as Array from "effect/Array";
import { pipe } from "effect/Function";
import * as Option from "effect/Option";
import * as Order from "effect/Order";

// WHERE AN ARROW KEY LEADS

// The pieces of a list the focus goes between with the arrows, by where each
// stands on screen and not by what kind of list holds them: a shelf is one
// line of them, a grid several, and a list of songs a line for each song,
// its two controls side by side. So one rule serves them all, and a list
// laid out another way at another width needs nothing said of it.

/** Where a piece stands on screen. */
export type Box = Readonly<{ left: number; top: number; right: number; bottom: number }>;

/** The keys that move the focus between the pieces of a list. */
export const STEP_KEYS: ReadonlySet<string> = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
]);

const across = (box: Box): number => (box.left + box.right) / 2;
const down = (box: Box): number => (box.top + box.bottom) / 2;
const height = (box: Box): number => box.bottom - box.top;

// NOTE: two pieces are on one line when the middle of each is within the
// other's height: a song's control that plays and its menu's, which is the
// shorter of the two, or two tiles of a row whose titles are not as long.
const onOneLine = (one: Box, other: Box): boolean =>
  Math.abs(down(one) - down(other)) < Math.min(height(one), height(other)) / 2;

type Placed = Readonly<{ index: number; box: Box }>;

const nearest = (
  pieces: ReadonlyArray<Placed>,
  far: (piece: Placed) => number,
): Option.Option<Placed> =>
  Array.isReadonlyArrayNonEmpty(pieces)
    ? Option.some(Array.min(pieces, Order.mapInput(Order.Number, far)))
    : Option.none();

/**
 * The piece the focus goes to from the one at `at`, by its place among
 * `boxes`, or none when the key leads nowhere from there.
 *
 * Left and right go to the nearest piece on the same line. Up and down go to
 * the nearest line that way, and on it to the piece nearest across: down a
 * column of a grid, and from a song's menu to the next song's. Home and End
 * go to the first piece and the last. Nothing wraps round an end.
 */
export const steppedFrom = (
  key: string,
  at: number,
  boxes: ReadonlyArray<Box>,
): Option.Option<number> => {
  const from = boxes[at];
  if (from === undefined) return Option.none();
  const others: ReadonlyArray<Placed> = pipe(
    boxes,
    Array.map((box, index) => ({ index, box })),
    Array.filter(({ index }) => index !== at),
  );
  const alongLine = (isThatWay: (box: Box) => boolean): Option.Option<number> =>
    pipe(
      nearest(
        others.filter(({ box }) => onOneLine(box, from) && isThatWay(box)),
        ({ box }) => Math.abs(across(box) - across(from)),
      ),
      Option.map(({ index }) => index),
    );
  const toLine = (isThatWay: (box: Box) => boolean): Option.Option<number> => {
    const thatWay = others.filter(({ box }) => !onOneLine(box, from) && isThatWay(box));
    return pipe(
      nearest(thatWay, ({ box }) => Math.abs(down(box) - down(from))),
      Option.flatMap((first) =>
        nearest(
          thatWay.filter(({ box }) => onOneLine(box, first.box)),
          ({ box }) => Math.abs(across(box) - across(from)),
        ),
      ),
      Option.map(({ index }) => index),
    );
  };
  switch (key) {
    case "ArrowLeft":
      return alongLine((box) => across(box) < across(from));
    case "ArrowRight":
      return alongLine((box) => across(box) > across(from));
    case "ArrowUp":
      return toLine((box) => down(box) < down(from));
    case "ArrowDown":
      return toLine((box) => down(box) > down(from));
    case "Home":
      return at === 0 ? Option.none() : Option.some(0);
    case "End":
      return at === boxes.length - 1 ? Option.none() : Option.some(boxes.length - 1);
    default:
      return Option.none();
  }
};
