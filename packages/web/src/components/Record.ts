import type { Html } from "effect/ui/html";
import * as Match from "effect/Match";
import type { ArtworkShape } from "./Artwork.ts";
import { RetryIcon } from "./Icon.ts";
import type { Words } from "../words/words.ts";

// A SLEEVE AND ITS RECORD

// The picture of a thing whose page can be on its way is a sleeve, and behind
// it is its record. Each of its class lists is written out whole for every
// state, as the style rules ask (CLAUDE.md, "How the app is styled", 3).
// Chosen, the sleeve moves a little aside and the record comes part of the way
// out and turns, for as long as the page takes: the picture itself says that
// it is being fetched, and nothing is laid over it. When the page opens, the
// picture travels to the page's head and the record is left behind with the
// shelf. Under reduced motion the record is out and still.
//
// At rest, a pointer held over a tile or the card brings the record a little
// way out past the sleeve's far edge, and the sleeve grows by a hundredth or
// two; both go back when the pointer leaves. Pressed, the record draws about
// half of the way back in and the sleeve is its own size again, as it is once
// the tile is chosen: let go of, the record comes out from there and turns.
// The link that holds both names the group (`group/tile`), and the record and
// the sleeve hear it. A row's thumbnail has no such group, and a finger
// cannot hold over a thing, so neither shows it.
//
// When the catalog could not be asked, the record breaks: a scratch runs
// across it from its edge to the sleeve, and there it comes apart in two,
// and the sleeve takes the knock (`src/view/record.css`, which finds the
// pieces by `data-record`, `record-part`, `record-scratch` and
// `record-sleeve`). Tried again, it is whole, and turns from the first frame.

/**
 * Where the page a tile leads to stands. Chosen, it is on its way, and the
 * page the tile is on is held until it comes. When the catalog could not be
 * asked for it, the page on screen stays and the tile says so: its record
 * breaks in two, and the tile is the way to try again.
 */
export type TileState = "Resting" | "Opening" | "Failed";

/**
 * What the record stands behind. A tile's record is as large as its tile and
 * comes a third of the way out. A card (the artist a search found) is far
 * wider than it is high and stands hard against the page's edge, or the
 * songs beside it, so its record is no larger than a tile's and comes out
 * only into the room the card makes by moving aside, and a little past it. A
 * row's thumbnail has a record only to break: it comes out when the row's
 * page could not be asked, and breaks once it is out.
 */
export type SleeveKind = "Tile" | "Card" | "Thumbnail";

/** Where a record is: behind its sleeve, out and turning, or out and broken in two. */
export type RecordState = "Behind" | "Turning" | "Broken";

export const recordStateOf = (state: TileState): RecordState =>
  Match.value(state).pipe(
    Match.when("Resting", (): RecordState => "Behind"),
    Match.when("Opening", (): RecordState => "Turning"),
    Match.when("Failed", (): RecordState => "Broken"),
    Match.exhaustive,
  );

// NOTE: clear, and not hidden, while it is behind its sleeve. A page kept
// behind the one on screen is hidden as a whole, and a piece of it that said
// it was visible would be seen through it: the record of the tile just chosen
// would stand over the page it opened. Clear, it goes with its page. Going
// back in, it is made clear only once it is behind the sleeve: that is the
// wait on its opacity, which coming out has none of. A thumbnail's record
// breaks only once it is out (`--record-breaks-after`, which the sleeve
// reads too, for its knock). Under a pointer it is there at once, so that
// wait is dropped while the pointer is over it (`delay-0`) and kept on the
// way back in. What a pointer does is answered sooner than what a choice
// does: under the pointer the record and the sleeve move in 240ms, and the
// record coming out for a page on its way takes its 420.
const RECORD_CLASSES: Readonly<Record<SleeveKind, Readonly<Record<RecordState, string>>>> = {
  Tile: {
    Behind:
      "absolute motion-safe:transition-[translate,opacity] motion-safe:duration-[420ms,0s] motion-safe:ease-settle inset-[4%] opacity-0 motion-safe:delay-[0s,420ms] group-hover/tile:translate-x-[13%] group-hover/tile:opacity-100 motion-safe:group-hover/tile:delay-0 motion-safe:group-hover/tile:duration-[240ms,0s] group-active/tile:translate-x-[8%]",
    Turning:
      "absolute motion-safe:transition-[translate,opacity] motion-safe:duration-[420ms,0s] motion-safe:ease-settle inset-[4%] translate-x-[34%] opacity-100",
    Broken:
      "absolute motion-safe:transition-[translate,opacity] motion-safe:duration-[420ms,0s] motion-safe:ease-settle inset-[4%] translate-x-[34%] opacity-100",
  },
  Card: {
    Behind:
      "absolute motion-safe:transition-[translate,opacity] motion-safe:duration-[420ms,0s] motion-safe:ease-settle top-1/2 right-0 aspect-square h-[min(84%,9rem)] -translate-y-1/2 opacity-0 motion-safe:delay-[0s,420ms] group-hover/tile:translate-x-2.5 group-hover/tile:opacity-100 motion-safe:group-hover/tile:delay-0 motion-safe:group-hover/tile:duration-[240ms,0s] group-active/tile:translate-x-1",
    Turning:
      "absolute motion-safe:transition-[translate,opacity] motion-safe:duration-[420ms,0s] motion-safe:ease-settle top-1/2 right-0 aspect-square h-[min(84%,9rem)] translate-x-4 -translate-y-1/2 opacity-100",
    Broken:
      "absolute motion-safe:transition-[translate,opacity] motion-safe:duration-[420ms,0s] motion-safe:ease-settle top-1/2 right-0 aspect-square h-[min(84%,9rem)] translate-x-4 -translate-y-1/2 opacity-100",
  },
  Thumbnail: {
    Behind:
      "absolute motion-safe:transition-[translate,opacity] motion-safe:duration-[420ms,0s] motion-safe:ease-settle inset-[4%] opacity-0 motion-safe:delay-[0s,420ms]",
    Turning:
      "absolute motion-safe:transition-[translate,opacity] motion-safe:duration-[420ms,0s] motion-safe:ease-settle inset-[4%] translate-x-[34%] opacity-100 [--record-breaks-after:420ms]",
    Broken:
      "absolute motion-safe:transition-[translate,opacity] motion-safe:duration-[420ms,0s] motion-safe:ease-settle inset-[4%] translate-x-[34%] opacity-100 [--record-breaks-after:420ms]",
  },
};

// A record is two parts, cut along the line the scratch runs: whole, the
// near part is the whole record and the far one is there but not seen, and
// turns with it so that its light is where the record's is when it shows.
// Each carries where it is cut and where it goes when it breaks; the sheet
// says only how it gets there. Broken, the light is held where it was: the
// same turn, stopped where the record broke.
const NEAR_PART_CLASSES: Readonly<Record<RecordState, string>> = {
  Behind:
    "record-part absolute inset-0 origin-[55%_60%] rounded-full bg-vinyl after:absolute after:inset-0 after:rounded-full after:bg-vinyl-light [--record-apart:translate(-1%,-2%)_rotate(-3deg)] [--record-cut:polygon(0_0,100%_0,100%_37%,90%_46%,86%_44%,79%_53%,74%_50%,66%_61%,59%_57%,46%_70%,0_86%)]",
  Turning:
    "record-part absolute inset-0 origin-[55%_60%] rounded-full bg-vinyl after:absolute after:inset-0 after:rounded-full after:bg-vinyl-light motion-safe:after:animate-record-turns [--record-apart:translate(-1%,-2%)_rotate(-3deg)] [--record-cut:polygon(0_0,100%_0,100%_37%,90%_46%,86%_44%,79%_53%,74%_50%,66%_61%,59%_57%,46%_70%,0_86%)]",
  Broken:
    "record-part absolute inset-0 origin-[55%_60%] rounded-full bg-vinyl after:absolute after:inset-0 after:rounded-full after:bg-vinyl-light motion-safe:after:animate-record-held [--record-apart:translate(-1%,-2%)_rotate(-3deg)] [--record-cut:polygon(0_0,100%_0,100%_37%,90%_46%,86%_44%,79%_53%,74%_50%,66%_61%,59%_57%,46%_70%,0_86%)]",
};

// NOTE: the far part is clear, not hidden, until the record breaks, as the
// record is behind its sleeve: the way it comes into sight must not be by
// `visibility`, or a broken record on a page kept behind the one on screen
// would be seen through it (the same album's tile on Home, behind New).
const FAR_PART_CLASSES: Readonly<Record<RecordState, string>> = {
  Behind:
    "record-part absolute inset-0 origin-[55%_60%] rounded-full bg-vinyl after:absolute after:inset-0 after:rounded-full after:bg-vinyl-light opacity-0 [--record-apart:translate(4%,6%)_rotate(7deg)] [--record-cut:polygon(0_86%,46%_70%,59%_57%,66%_61%,74%_50%,79%_53%,86%_44%,90%_46%,100%_37%,100%_100%,0_100%)]",
  Turning:
    "record-part absolute inset-0 origin-[55%_60%] rounded-full bg-vinyl after:absolute after:inset-0 after:rounded-full after:bg-vinyl-light motion-safe:after:animate-record-turns opacity-0 [--record-apart:translate(4%,6%)_rotate(7deg)] [--record-cut:polygon(0_86%,46%_70%,59%_57%,66%_61%,74%_50%,79%_53%,86%_44%,90%_46%,100%_37%,100%_100%,0_100%)]",
  Broken:
    "record-part absolute inset-0 origin-[55%_60%] rounded-full bg-vinyl after:absolute after:inset-0 after:rounded-full after:bg-vinyl-light motion-safe:after:animate-record-held opacity-0 [--record-apart:translate(4%,6%)_rotate(7deg)] [--record-cut:polygon(0_86%,46%_70%,59%_57%,66%_61%,74%_50%,79%_53%,86%_44%,90%_46%,100%_37%,100%_100%,0_100%)]",
};

/** The line the record breaks along, from its edge to where it meets the sleeve, in hundredths of it. */
const SCRATCH_PATH = "M100 37 L90 46 86 44 79 53 74 50 66 61 59 57 46 70";

/** The scratch that runs across a record as it breaks: drawn only on a broken record. */
const Scratch = <M>(h: Html.H<M>) =>
  h.svg
    .attrs({
      "aria-hidden": "true",
      xmlns: "http://www.w3.org/2000/svg",
      fill: "none",
      viewBox: "0 0 100 100",
    })
    .class(
      "record-scratch pointer-events-none absolute inset-0 hidden size-full [clip-path:circle(50%)] in-data-[record=broken]:block",
    )
    .children(
      h.path
        .attrs({
          d: SCRATCH_PATH,
          pathLength: "1",
          "vector-effect": "non-scaling-stroke",
          "stroke-width": "1.8",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        })
        .class("stroke-record-scratch"),
    );

const RECORD_DATA: Readonly<Record<RecordState, string>> = {
  Behind: "behind",
  Turning: "turning",
  Broken: "broken",
};

/**
 * The record behind a sleeve. It is there whether or not it shows, so that
 * it comes out and goes back by degrees. It is no part of the piece that
 * carries the picture's name in a view transition: the picture travels to
 * the head of its page, and the record stays where it was. The sleeve is
 * drawn right after it, since the sheet knocks the sleeve that follows a
 * broken record.
 */
export const Record = <M>(h: Html.H<M>, state: RecordState, kind: SleeveKind) =>
  h.span
    .attrs({ "aria-hidden": "true", "data-record": RECORD_DATA[state] })
    .class(RECORD_CLASSES[kind][state])
    .children(
      h.span.class(NEAR_PART_CLASSES[state]),
      h.span.class(FAR_PART_CLASSES[state]),
      Scratch(h),
    );

/**
 * The class list of a tile's sleeve, or a row's thumbnail's: the picture's
 * box, a little aside while its record is out, and back. A tile's at rest is
 * a little larger under a pointer, and its own size under a press. `record-sleeve` is
 * what the sheet knocks when the record breaks. A card's sleeve is the
 * card's own class list, which comes with the card.
 */
export const SLEEVE_CLASSES: Readonly<
  Record<Exclude<SleeveKind, "Card">, Readonly<Record<RecordState, string>>>
> = {
  Tile: {
    Behind:
      "catalog-art relative record-sleeve motion-safe:transition-transform motion-safe:duration-420 motion-safe:ease-settle group-hover/tile:scale-102 motion-safe:group-hover/tile:duration-240 group-active/tile:scale-100",
    Turning:
      "catalog-art relative record-sleeve motion-safe:transition-transform motion-safe:duration-420 motion-safe:ease-settle -translate-x-[6%]",
    Broken:
      "catalog-art relative record-sleeve motion-safe:transition-transform motion-safe:duration-420 motion-safe:ease-settle -translate-x-[6%]",
  },
  Thumbnail: {
    Behind:
      "catalog-art relative record-sleeve motion-safe:transition-transform motion-safe:duration-420 motion-safe:ease-settle",
    Turning:
      "catalog-art relative record-sleeve motion-safe:transition-transform motion-safe:duration-420 motion-safe:ease-settle -translate-x-[6%] [--record-breaks-after:420ms]",
    Broken:
      "catalog-art relative record-sleeve motion-safe:transition-transform motion-safe:duration-420 motion-safe:ease-settle -translate-x-[6%] [--record-breaks-after:420ms]",
  },
};

// A TILE THAT COULD NOT OPEN

/**
 * What the colour of what went wrong lies over: a tile's picture, square or
 * round, or a card, which cuts off what is in it and has words over it.
 */
export type WashOver = ArtworkShape | "Card";

const WASH_CLASSES: Readonly<Record<WashOver, Readonly<{ clear: string; shown: string }>>> = {
  Square: {
    clear:
      "pointer-events-none absolute inset-0 bg-linear-145 from-failure-wash-from to-failure-wash-to transition-opacity duration-180 ease-settle rounded-lg opacity-0",
    shown:
      "pointer-events-none absolute inset-0 bg-linear-145 from-failure-wash-from to-failure-wash-to transition-opacity duration-180 ease-settle rounded-lg opacity-100",
  },
  Round: {
    clear:
      "pointer-events-none absolute inset-0 bg-linear-145 from-failure-wash-from to-failure-wash-to transition-opacity duration-180 ease-settle rounded-full opacity-0",
    shown:
      "pointer-events-none absolute inset-0 bg-linear-145 from-failure-wash-from to-failure-wash-to transition-opacity duration-180 ease-settle rounded-full opacity-100",
  },
  Card: {
    clear:
      "pointer-events-none absolute inset-0 bg-linear-145 from-failure-wash-from to-failure-wash-to transition-opacity duration-180 ease-settle -z-1 opacity-0",
    shown:
      "pointer-events-none absolute inset-0 bg-linear-145 from-failure-wash-from to-failure-wash-to transition-opacity duration-180 ease-settle -z-1 opacity-100",
  },
};

/**
 * The colour of what went wrong, over the picture of a tile whose page could
 * not be asked. It is there whatever the tile's state, so that it comes by degrees.
 */
export const Wash = <M>(h: Html.H<M>, state: TileState, over: WashOver) =>
  h.span
    .attr("aria-hidden", "true")
    .class(state === "Failed" ? WASH_CLASSES[over].shown : WASH_CLASSES[over].clear);

/** Where a failure stands over its picture: a tile's sleeve is moved aside, so a little left of its middle. */
export type FailureOver = "Tile" | "Card";

const FAILURE_OVER_CLASSES: Readonly<Record<FailureOver, string>> = {
  Tile: "pointer-events-none absolute top-1/2 z-10 -translate-1/2 text-center motion-safe:animate-failure-comes left-[44%]",
  Card: "pointer-events-none absolute top-1/2 z-10 -translate-1/2 text-center motion-safe:animate-failure-comes left-[45%]",
};

/**
 * What a tile whose page could not be asked says over its picture: that it
 * could not load, over the way to try again. The way is the tile itself, so
 * what stands here is only seen, and the tile's own words say it
 * (`FAILED_WORDS`).
 */
export const FailureOver = <M>(h: Html.H<M>, words: Words, over: FailureOver) =>
  h.span
    .attr("aria-hidden", "true")
    .class(FAILURE_OVER_CLASSES[over])
    .children(
      h.span
        .class(
          "mx-auto mb-0.75 block w-max rounded-[3px] bg-failure-chip px-1.25 py-px text-11 leading-normal font-semibold text-on-night",
        )
        .children(words.tile.couldntLoad),
      h.span
        .class(
          "inline-flex min-h-11 items-center justify-center gap-1.25 rounded-full bg-failure-pill px-3 text-13 font-semibold whitespace-nowrap text-on-failure-pill shadow-failure-pill sm:min-h-9.5",
        )
        .children(RetryIcon(h, "size-3.5"), words.tryAgain),
    );

/** What a tile whose page could not be asked says to assistive technology, after its own words: heard and not seen. */
export const FailedWords = <M>(h: Html.H<M>, words: Words) =>
  h.span.class("sr-only").children(words.tile.failed);
