import { Command, Component, type View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { type Span, TurnWay, turnedFrom } from "../../turn.ts";
import { BackIcon, ForwardIcon } from "./Icon.ts";

// A ROW TURNED BY ITS ARROWS

// A row that goes on sideways, with the two arrows that turn it a screenful
// at a time where there is a pointer to press them with: the Foldkit app's
// (`turningView` in `src/view/turning.ts`), with its class lists whole. They
// are drawn only there, come when the pointer is over the row, and each is
// gone when there is no more its way: all of that is the style sheet's,
// which reads it off the row's own scroll (`turning` in
// `src/view/turning.css`, which finds the pieces by `turning`,
// `turning-row` and `turning-arrow`). On a screen that is touched there are
// none, and the row is swiped.

/** The id of the row that goes on sideways under a heading: what its arrows turn. */
export const turningRowIdOf = (headingId: string): string => `${headingId}-row`;

/**
 * What a row that goes on sideways is made of: tiles, whose pictures the
 * arrows stand beside; tiles three across, each a third of the row; or rows
 * of a list in columns, which they stand beside the middle of.
 */
export type TurningOf = "Tiles" | "Thirds" | "Rows";

/**
 * A row that goes on sideways. It draws its scrollbar thin, in the colour of
 * the lines; where there is a pointer to press the arrows with, it has none.
 * `turning-row` is what the style sheet reads the row's scroll by.
 */
export const TURNING_ROW_CLASS =
  "turning-row overflow-x-auto [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin] fine-pointer:[scrollbar-width:none] fine-pointer:[&::-webkit-scrollbar]:hidden";

/** The same row before what it holds is known: laid out as it will be, and not to be scrolled. */
export const STILL_ROW_CLASS = "overflow-x-hidden";

// NOTE: the box an arrow stands in, at one end of the row. It is drawn only
// where there is a pointer to press the arrow with, and comes when the
// pointer is over the row. Beside a shelf's tiles the arrows stand at the
// height of the pictures' middle, whatever is written under them: each is
// placed in a box as high as a tile is wide. Beside a list in columns they
// stand at the middle of its rows. They stand in the page's margin where it
// is wide enough to hold them, and over the row's edge where it is not.
//
// A shelf of three across is a grid where Search's page is wide, and a list
// in columns is one column where it is narrow: neither has anything to turn
// there. Where a browser cannot read the scroll the arrows would still come
// under the pointer, so there they are not drawn at all.
const PLACE_CLASSES: Readonly<Record<TurningOf, Readonly<Record<TurnWay, string>>>> = {
  Tiles: {
    Back: "pointer-events-none absolute z-2 hidden items-center opacity-0 transition-opacity duration-150 group-hover/turning:opacity-100 top-1 aspect-square w-36 fine-pointer:grid sm:w-40 -left-4 justify-items-start md:-left-9",
    Onward:
      "pointer-events-none absolute z-2 hidden items-center opacity-0 transition-opacity duration-150 group-hover/turning:opacity-100 top-1 aspect-square w-36 fine-pointer:grid sm:w-40 -right-4 justify-items-end md:-right-9",
  },
  Thirds: {
    Back: "pointer-events-none absolute z-2 hidden items-center opacity-0 transition-opacity duration-150 group-hover/turning:opacity-100 top-1 aspect-square w-[calc((100%-1.5rem)/3)] fine-pointer:not-search-wide:grid -left-4 justify-items-start md:-left-9",
    Onward:
      "pointer-events-none absolute z-2 hidden items-center opacity-0 transition-opacity duration-150 group-hover/turning:opacity-100 top-1 aspect-square w-[calc((100%-1.5rem)/3)] fine-pointer:not-search-wide:grid -right-4 justify-items-end md:-right-9",
  },
  Rows: {
    Back: "pointer-events-none absolute z-2 hidden items-center opacity-0 transition-opacity duration-150 group-hover/turning:opacity-100 top-0 bottom-3 w-8 fine-pointer:@2xl:grid -left-4 justify-items-start md:-left-9",
    Onward:
      "pointer-events-none absolute z-2 hidden items-center opacity-0 transition-opacity duration-150 group-hover/turning:opacity-100 top-0 bottom-3 w-8 fine-pointer:@2xl:grid -right-4 justify-items-end md:-right-9",
  },
};

/** The arrow. `turning-arrow` is what the style sheet takes away when there is no more its way. */
const ARROW_CLASS =
  "turning-arrow pointer-events-auto grid size-8 cursor-pointer place-items-center rounded-full bg-canvas/88 text-ink shadow-[0_0_0_1px_var(--color-line),var(--island-shadow)] backdrop-blur-md transition-[background-color,scale] duration-150 hover:bg-canvas active:scale-92";

const ARROW_LABELS: Readonly<Record<TurnWay, string>> = {
  Back: "Show earlier",
  Onward: "Show more",
};

const WAY_DATA: Readonly<Record<TurnWay, string>> = { Back: "back", Onward: "onward" };

// NOTE: an arrow is out of the order of focus. Every piece of the row is in
// it already, and the focus going from one to the next turns the row by
// itself: the arrows are for a pointer, which has no other way to turn a
// row with a wheel that only goes up and down.
const Arrow = <M>(h: Html.H<M>, rowId: string, of: TurningOf, way: TurnWay, onTurn: M) =>
  h.span
    .attr("data-way", WAY_DATA[way])
    .class(PLACE_CLASSES[of][way])
    .children(
      h.button
        .attrs({
          type: "button",
          tabindex: "-1",
          "aria-label": ARROW_LABELS[way],
          "aria-controls": rowId,
        })
        .class(ARROW_CLASS)
        .on("click", onTurn)
        .children(way === "Back" ? BackIcon(h, "size-5") : ForwardIcon(h, "size-5")),
    );

/**
 * A row that goes on sideways, under the heading `headingId`, with the two
 * arrows that turn it where there is a pointer to press them with. The row
 * is the caller's, drawn with `TURNING_ROW_CLASS` and the id
 * `turningRowIdOf(headingId)`; each arrow says `onTurn` of its way.
 */
export const Turning = <M>(
  h: Html.H<M>,
  options: Readonly<{
    headingId: string;
    of: TurningOf;
    row: View.Content<M>;
    onTurn: (way: TurnWay) => M;
  }>,
) => {
  const rowId = turningRowIdOf(options.headingId);
  return h.div
    .class("turning group/turning relative")
    .children(
      options.row,
      Arrow(h, rowId, options.of, "Back", options.onTurn("Back")),
      Arrow(h, rowId, options.of, "Onward", options.onTurn("Onward")),
    );
};

// TURNING A ROW

/** How far in from its edges a row keeps what it snaps to: the page's own margin. */
const insetOf = (value: string): number => {
  const inset = Number.parseFloat(value);
  return Number.isNaN(inset) ? 0 : inset;
};

/**
 * Turns a row that goes on sideways a screenful, as one of its arrows asks:
 * the row is scrolled to where `turnedFrom` says, a piece at its leading
 * edge, and at once for a listener who asked for less motion. A row with no
 * more that way, or one that has left the document, stays as it is. The
 * Foldkit app's (`TurnRow` in `src/command.ts`).
 *
 * NOTE: where a row stands is the document's and no part of the Model: the
 * arrow is heard by the page that draws the row, and the row is turned here.
 */
export const TurnRow = Command.make(
  "TurnRow",
  { args: { rowId: Schema.String, way: TurnWay } },
  ({ rowId, way }) =>
    Effect.sync(() => {
      const row = document.getElementById(rowId);
      if (row === null) {
        return;
      }
      const style = getComputedStyle(row);
      const lead = insetOf(style.scrollPaddingInlineStart);
      const edge = row.getBoundingClientRect().left - row.scrollLeft;
      const pieces = Array.from(row.children, (piece): Span => {
        const box = piece.getBoundingClientRect();
        return { from: box.left - edge, to: box.right - edge };
      });
      const seen: Span = {
        from: row.scrollLeft + lead,
        to: row.scrollLeft + row.clientWidth - insetOf(style.scrollPaddingInlineEnd),
      };
      const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
      Option.match(turnedFrom(way, pieces, seen), {
        onNone: () => undefined,
        onSome: (from) => row.scrollTo({ left: from - lead, behavior }),
      });
    }).pipe(Effect.as(Component.noop)),
);
