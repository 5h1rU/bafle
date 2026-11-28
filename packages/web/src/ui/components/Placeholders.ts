import type { Html } from "@effect/ui/html";
import { SECTION_HEADING_CLASS } from "../view/layout.ts";
import type { ArtworkShape } from "./Artwork.ts";
import { ROWS_IN_COLUMN, type TrackSpread } from "./TrackList.ts";

// WHAT STANDS IN THE PLACE OF WHAT IS ON ITS WAY

// The shapes a page is drawn in before the catalog has answered (navigation
// rule 5): the Foldkit app's (`src/view/placeholder.ts`, and the lists' and
// rows' in `src/view/trackList.ts` and `src/view/trackRow.ts`), with their
// class lists whole. Each is laid out as what it stands for will be, and
// none of it is heard: it says nothing that the page's own words do not.

const SHELF_PLACEHOLDER_TILES = 8;
const GRID_PLACEHOLDER_TILES = 12;

// NOTE: every block is grey and pulses, keeping still under reduced motion
// (`animate-pulse bg-tile motion-reduce:animate-none`, the Foldkit app's
// `BLOCK_CLASS`), written out in each block's class list.

/** How many lines of text the tiles to come have under their picture. */
type TileLines = "OneLine" | "TwoLines";

/** Where the tiles to come stand: on a shelf's row, or in a grid. */
type TilePlace = "Shelf" | "Grid";

const TILE_CLASSES: Readonly<Record<TilePlace, string>> = {
  Shelf: "w-36 shrink-0 snap-start sm:w-40",
  Grid: "min-w-0",
};

const TILE_PICTURE_CLASSES: Readonly<Record<ArtworkShape, string>> = {
  Round: "animate-pulse bg-tile motion-reduce:animate-none aspect-square rounded-full",
  Square: "animate-pulse bg-tile motion-reduce:animate-none aspect-square rounded-lg",
};

const TILE_TITLE_CLASS = "animate-pulse bg-tile motion-reduce:animate-none mt-3 h-4 w-4/5 rounded";

const TILE_SUBTITLE_CLASS =
  "animate-pulse bg-tile motion-reduce:animate-none mt-2 h-4 w-3/5 rounded";

const TilePlaceholder = <M>(
  h: Html.H<M>,
  shape: ArtworkShape,
  place: TilePlace,
  lines: TileLines,
) =>
  h.div
    .class(TILE_CLASSES[place])
    .children(
      h.div.class(TILE_PICTURE_CLASSES[shape]),
      h.div.class(TILE_TITLE_CLASS),
      lines === "TwoLines" ? h.div.class(TILE_SUBTITLE_CLASS) : undefined,
    );

// NOTE: the shelf's row as it will be (`SHELF_ROW_CLASSES.Row` in
// `Shelf.ts`) less what makes it go on sideways: it is not to be scrolled
// while there is nothing on it, so it cuts off what it does not show
// (`STILL_ROW_CLASS` in `Turning.ts`).
const SHELF_ROW_CLASS =
  "-mx-5 mt-3 flex snap-x snap-mandatory scroll-px-5 gap-5 overscroll-x-contain px-5 pt-1 pb-4 md:-mx-10 md:scroll-px-10 md:px-10 overflow-x-hidden";

const UNTITLED_HEADING_CLASS = "animate-pulse bg-tile motion-reduce:animate-none h-6 w-32 rounded";

/**
 * A shelf before its tiles are known: the real title, since that never
 * depends on the catalog, over blocks the size of the tiles to come.
 */
export const ShelfPlaceholder = <M>(h: Html.H<M>, title: string, shape: ArtworkShape) =>
  h.section.children(
    h.h2.class(SECTION_HEADING_CLASS).children(title),
    h.div
      .attr("aria-hidden", "true")
      .class(SHELF_ROW_CLASS)
      .children(
        Array.from({ length: SHELF_PLACEHOLDER_TILES }, () =>
          TilePlaceholder(h, shape, "Shelf", "TwoLines"),
        ),
      ),
  );

/**
 * A shelf whose title depends on the reply too: a block where the title will
 * be, over blocks the size of the tiles to come, which have their title alone.
 */
export const UntitledShelfPlaceholder = <M>(h: Html.H<M>, shape: ArtworkShape) =>
  h.div
    .attr("aria-hidden", "true")
    .children(
      h.div.class(UNTITLED_HEADING_CLASS),
      h.div
        .class(SHELF_ROW_CLASS)
        .children(
          Array.from({ length: SHELF_PLACEHOLDER_TILES }, () =>
            TilePlaceholder(h, shape, "Shelf", "OneLine"),
          ),
        ),
    );

/** The grid of tiles as it will be (`TileGrid` in `Shelf.ts`). */
const TILE_GRID_CLASS = "mt-8 grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-5";

/** A grid of tiles before they are known: blocks the size of the tiles to come, which have their title alone. */
export const TileGridPlaceholder = <M>(h: Html.H<M>, shape: ArtworkShape) =>
  h.div
    .attr("aria-hidden", "true")
    .class(TILE_GRID_CLASS)
    .children(
      Array.from({ length: GRID_PLACEHOLDER_TILES }, () =>
        TilePlaceholder(h, shape, "Grid", "OneLine"),
      ),
    );

/** A block where a heading will be, when even the heading depends on the reply. */
export const HeadingPlaceholder = <M>(h: Html.H<M>) =>
  h.div.attr("aria-hidden", "true").class(UNTITLED_HEADING_CLASS);

// A LIST OF SONGS BEFORE ITS TRACKS ARE KNOWN

// NOTE: the row's line and its frame as a row of songs has them
// (`ROW_LINE_CLASS` in `src/view/trackRow.ts`).
const ROW_CLASS =
  "border-b border-line transition-[border-color] duration-150 flex items-center gap-4 py-2.5";

const ROW_THUMBNAIL_CLASS =
  "animate-pulse bg-tile motion-reduce:animate-none w-11 shrink-0 aspect-square rounded-lg";

const ROW_TITLE_CLASS = "animate-pulse bg-tile motion-reduce:animate-none h-4 w-2/5 rounded";

const ROW_ARTIST_CLASS = "animate-pulse bg-tile motion-reduce:animate-none mt-2 h-4 w-1/4 rounded";

const ROW_LENGTH_CLASS = "animate-pulse bg-tile motion-reduce:animate-none h-4 w-8 rounded";

/** A row the size of a row of songs, for a list whose tracks are on their way. */
export const TrackRowPlaceholder = <M>(h: Html.H<M>) =>
  h.div
    .class(ROW_CLASS)
    .children(
      h.div.class(ROW_THUMBNAIL_CLASS),
      h.div
        .class("min-w-0 flex-1")
        .children(h.div.class(ROW_TITLE_CLASS), h.div.class(ROW_ARTIST_CLASS)),
      h.div.class(ROW_LENGTH_CLASS),
    );

const PLACEHOLDER_ROWS = 8;

/** The two columns a wide page shows of a list in columns; a narrow one shows their rows in one column. */
const PLACEHOLDER_COLUMNS = 2;

// NOTE: the columns as a list in two of them lays them out
// (`COLUMNS_CLASSES.AllInView` in `TrackList.ts`), standing still: they are
// not to be scrolled while the tracks are on their way, so they cut off what
// they do not show (`STILL_ROW_CLASS` in `Turning.ts`).
const COLUMNS_CLASS =
  "-mx-5 mt-2 flex snap-x snap-mandatory scroll-px-5 flex-col overscroll-x-contain px-5 pb-3 md:-mx-10 md:scroll-px-10 md:px-10 @2xl:grid @2xl:grid-flow-col @2xl:grid-rows-[repeat(var(--rows),auto)] @2xl:gap-x-10 @2xl:*:snap-start @2xl:auto-cols-[calc((100%-2.5rem)/2)] overflow-x-hidden";

/**
 * Rows the size of rows of songs, for a list whose tracks are on their way:
 * laid out as the list will be, and not to be scrolled.
 */
export const TrackListPlaceholder = <M>(h: Html.H<M>, spread: TrackSpread) =>
  spread === "Columns"
    ? h.div
        .attrs({ "aria-hidden": "true", "data-columns": String(PLACEHOLDER_COLUMNS) })
        .style({ "--rows": String(ROWS_IN_COLUMN) })
        .class(COLUMNS_CLASS)
        .children(
          Array.from({ length: ROWS_IN_COLUMN * PLACEHOLDER_COLUMNS }, () =>
            TrackRowPlaceholder(h),
          ),
        )
    : h.div
        .attr("aria-hidden", "true")
        .class("mt-2")
        .children(Array.from({ length: PLACEHOLDER_ROWS }, () => TrackRowPlaceholder(h)));

/** What a section that holds a list is, for the list's sake (`SECTION_CLASSES` in `TrackList.ts`). */
const SECTION_CLASSES: Readonly<Record<TrackSpread, string>> = {
  Single: "max-w-3xl",
  Columns: "@container",
};

/**
 * A section before its tracks are known: the real title, since that never
 * depends on the catalog, over rows in the shape the list will have.
 * `place` is where the section stands among its neighbours, a margin, as
 * the page says.
 */
export const TrackSectionPlaceholder = <M>(
  h: Html.H<M>,
  section: Readonly<{ title: string; spread: TrackSpread; place?: string | undefined }>,
) =>
  h.section
    .class(section.place, SECTION_CLASSES[section.spread])
    .children(
      h.h2.class(SECTION_HEADING_CLASS).children(section.title),
      TrackListPlaceholder(h, section.spread),
    );
