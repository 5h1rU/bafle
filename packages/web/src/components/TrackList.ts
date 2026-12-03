import type { TrackSummary } from "@bafle/domain/Catalog/Track";
import type { Html } from "effect/ui/html";
import { VirtualList } from "effect/ui/kit";
import * as Option from "effect/Option";
import { FOCUS_GRID } from "../kit/FocusGroup.ts";
import type { TurnWay } from "../turn.ts";
import { COLUMN_ROWS_AT_ONCE, ROWS_AT_ONCE } from "../view/firstPictures.ts";
import { SECTION_HEADING_CLASS } from "../view/layout.ts";
import type { PictureLoading } from "./Artwork.ts";
import {
  LONG_LIST,
  type RowLead,
  type TrackRowElement,
  type TrackRowOf,
  figuresOf,
} from "./TrackRow.ts";
import { Turning, turningRowIdOf } from "./Turning.ts";
import type { Words } from "../words/words.ts";

// A LIST OF SONGS

// Every list of songs. A page says what its list is as a value (`TrackListOf`,
// or `TrackSectionOf` when the list stands under a title of its own) and hands
// over the tracks; how the rows are laid out, in one column or in several, is
// the list's. What each row says of its track is the page's: the list gives
// each its place (`TrackRowOf`) and the page draws it (`TrackRow`).
//
// NOTE: what stands in the list's place before the tracks are known is in
// `Placeholders.ts` (`TrackListPlaceholder`, `TrackSectionPlaceholder`). The
// rule that gives a row's cover its name only while its flight is under way is
// written by the host as the flight starts (`makeFlightRule` in
// `viewTransitions.ts`).

/** Ranked lists number their rows: the order is the catalog's chart. */
export type TrackOrder = "Ranked" | "Unranked";

/**
 * How a list uses the room it is given. `Single` is one column of a width
 * that reads well, however wide the page, and as long as the list is.
 * `Columns` takes the page's width and, where it is wide, is never taller
 * than a few rows: the list is laid out in columns of `ROWS_IN_COLUMN` at
 * most, as many as it takes, the first rows down the first and the next
 * down the one after, so a chart still reads from its top. The columns
 * stand in a row that goes on sideways and snaps, as a shelf does, two of
 * them seen at once. Where the list is narrow, on a phone, it is one column
 * of all its rows.
 *
 * Top songs are `Columns` wherever they are listed, on New, on an artist's
 * page and on a genre's: a chart is one thing, and looks one way. So are
 * the songs a search found, past the few that stand beside the artist. The
 * songs of an album, a playlist or a station are `Single`: they are what
 * the page is, and nothing stands under them to be reached.
 */
export type TrackSpread = "Single" | "Columns";

/**
 * A list of songs, as its page describes it. `labelledBy` is the id of the
 * heading that names it. `lead` is what each row leads with: a cover, unless
 * the page says the list is one album's songs, which lead with their number.
 */
export type TrackListOf = Readonly<{
  labelledBy: string;
  order: TrackOrder;
  spread: TrackSpread;
  lead?: RowLead;
}>;

/**
 * A list of songs under a title of its own. `place` is where the section
 * stands among its neighbours on a page that lays them out itself (Search's
 * grid), which no look of the list's says.
 */
export type TrackSectionOf = Readonly<{
  id: string;
  title: string;
  order: TrackOrder;
  spread: TrackSpread;
  place?: string | undefined;
}>;

/** The most rows a column holds: what an artist's ten top songs come to in two. */
export const ROWS_IN_COLUMN = 5;

const columnsOf = (count: number): number => Math.ceil(count / ROWS_IN_COLUMN);

/**
 * How many rows each column of a list holds. The columns are as even as
 * they can be: eight songs are four and four, not five and three.
 */
const rowsInColumnOf = (count: number): number => Math.ceil(count / columnsOf(count));

// NOTE: the row of columns reaches the page's edges and is padded back in
// by as much, as a shelf's row is, so what is scrolled is cut off at the
// edge of the page and not at the edge of its text. Where each column
// stands is the list's own: wide enough for two columns of rows, it is laid
// out in columns of as many rows as it says (`--rows`), the first rows down
// the first column and the next down the one after, so it still reads from
// its top, and each column comes to rest at the row's leading edge. It is a
// row that goes on sideways (`TURNING_ROW_CLASS` in `Turning.ts`).
//
// Two columns are seen. When there are more, each is a little narrower, so
// that the next one shows at the edge and says there is more that way; a
// list that is all in view has nothing to show there, and its columns take
// all the width.
const COLUMNS_CLASSES = {
  AllInView:
    "-mx-5 mt-2 flex snap-x snap-mandatory scroll-px-5 flex-col overscroll-x-contain px-5 pb-3 md:-mx-10 md:scroll-px-10 md:px-10 @2xl:grid @2xl:grid-flow-col @2xl:grid-rows-[repeat(var(--rows),auto)] @2xl:gap-x-10 @2xl:*:snap-start @2xl:auto-cols-[calc((100%-2.5rem)/2)] turning-row overflow-x-auto [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin] fine-pointer:[scrollbar-width:none] fine-pointer:[&::-webkit-scrollbar]:hidden",
  MoreBeyond:
    "-mx-5 mt-2 flex snap-x snap-mandatory scroll-px-5 flex-col overscroll-x-contain px-5 pb-3 md:-mx-10 md:scroll-px-10 md:px-10 @2xl:grid @2xl:grid-flow-col @2xl:grid-rows-[repeat(var(--rows),auto)] @2xl:gap-x-10 @2xl:*:snap-start @2xl:auto-cols-[calc((100%-5.5rem)/2)] turning-row overflow-x-auto [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin] fine-pointer:[scrollbar-width:none] fine-pointer:[&::-webkit-scrollbar]:hidden",
} as const;

/** How tall a row is, line included, by how it leads (`ROW_DENSITY_CLASS` in `TrackRow.ts`). */
const ROW_HEIGHTS: Readonly<Record<RowLead, number>> = { Cover: 65, Number: 53 };

/** The rows of a long list drawn before it has measured where it stands: a tall screen's. */
const ROWS_DRAWN_FIRST = 24;

/** A list in one column: under its heading, a little nearer to it when its rows lead with a number. */
const SINGLE_CLASSES: Readonly<Record<RowLead, string>> = {
  Cover: "mt-2",
  Number: "mt-1",
};

/**
 * What a section that holds a list is, for the list's sake. A list in
 * columns goes by its own width, so its section is what that width is
 * measured on (a container); a list in one column is kept to a width that
 * reads well.
 */
const SECTION_CLASSES: Readonly<Record<TrackSpread, string>> = {
  Single: "max-w-3xl",
  Columns: "@container",
};

/**
 * The first rows of a list are what its page opens with: their thumbnails
 * are drawn at once, and the reply for the page waits for them
 * (`firstPicturesOf`). A list in columns opens with the two columns a wide
 * page shows.
 */
const rowLoading = (spread: TrackSpread, index: number): PictureLoading =>
  index < (spread === "Columns" ? COLUMN_ROWS_AT_ONCE : ROWS_AT_ONCE) ? "AtOnce" : "WhenNear";

/** What a list's view is given beside what it is: its tracks, how each row is drawn, and what its arrows say. */
type Listed<M> = Readonly<{
  tracks: ReadonlyArray<TrackSummary>;
  /** Each row, drawn from its place in the list: an item a long list can place (`VirtualList`). */
  row: (row: TrackRowOf) => TrackRowElement<M>;
  /** What each of the arrows of a list in columns says of its way. */
  onTurn: (way: TurnWay) => M;
}>;

/**
 * The list alone, for a page that draws the section it stands in (an
 * album's, whose list is what the page is). Each row plays its track, and
 * the list is then the queue.
 */
export const TrackList = <M>(h: Html.H<M>, words: Words, list: TrackListOf, listed: Listed<M>) => {
  const { labelledBy, order, spread, lead = "Cover" } = list;
  const { tracks } = listed;
  const rowsInColumn = rowsInColumnOf(tracks.length);
  const isColumnHead = (index: number): boolean =>
    spread === "Columns" && index > 0 && index < tracks.length && index % rowsInColumn === 0;
  // A ranked list is an ordered one: the order is the catalog's chart.
  const listOf = order === "Ranked" ? h.ol : h.ul;
  const rowAt = (index: number) =>
    listed.row({
      track: tracks[index]!,
      maybePosition: order === "Ranked" ? Option.some(index + 1) : Option.none(),
      figures: figuresOf(tracks.length),
      lead,
      loading: rowLoading(spread, index),
      isColumnHead: isColumnHead(index),
      isInLongList: tracks.length > LONG_LIST,
    });
  const named = listOf.attrs({ "aria-labelledby": labelledBy, ...FOCUS_GRID });

  if (spread === "Single" && tracks.length > LONG_LIST) {
    return VirtualList(h, {
      key: `rows-${labelledBy}`,
      props: {
        count: tracks.length,
        itemSize: ROW_HEIGHTS[lead],
        keys: tracks.map((track) => track.id),
        initialCount: ROWS_DRAWN_FIRST,
        scrollContainer: "nearest",
      },
      view: (rows) =>
        rows
          .list(named.attrs({ "aria-rowcount": String(tracks.length) }).class(SINGLE_CLASSES[lead]))
          .children(rows.items.map((index) => rows.item({ element: rowAt(index), index }))),
    });
  }
  const rows = tracks.map((_, index) => rowAt(index));

  // NOTE: a list in columns goes on sideways, so where there is a pointer
  // it is turned by its two arrows, as a shelf is.
  return spread === "Columns"
    ? Turning(h, words, {
        headingId: labelledBy,
        of: "Rows",
        onTurn: listed.onTurn,
        row: named
          .attrs({
            id: turningRowIdOf(labelledBy),
            "data-columns": String(columnsOf(tracks.length)),
          })
          .style({ "--rows": String(rowsInColumn) })
          .class(COLUMNS_CLASSES[columnsOf(tracks.length) > 2 ? "MoreBeyond" : "AllInView"])
          .children(rows),
      })
    : named.class(SINGLE_CLASSES[lead]).children(rows);
};

/** A titled list of tracks, or nothing when there are none: a title over no rows says less than no title. */
export const TrackSection = <M>(
  h: Html.H<M>,
  words: Words,
  section: TrackSectionOf,
  listed: Listed<M>,
) =>
  listed.tracks.length === 0
    ? undefined
    : h.section
        .class(section.place, SECTION_CLASSES[section.spread])
        .children(
          h.h2.attr("id", section.id).class(SECTION_HEADING_CLASS).children(section.title),
          TrackList(
            h,
            words,
            { labelledBy: section.id, order: section.order, spread: section.spread },
            listed,
          ),
        );
