import type { Html } from "@effect/ui/html";
import type { TurnWay } from "../../turn.ts";
import type { AppRoute } from "../routes.ts";
import { GRID_TILES_AT_ONCE } from "../view/firstPictures.ts";
import { SECTION_HEADING_CLASS } from "../view/layout.ts";
import type { ArtworkShape } from "./Artwork.ts";
import { type ShelfPlace, Tile, type TileOf, tileLoading } from "./Tile.ts";
import { Turning, type TurningOf, turningRowIdOf } from "./Turning.ts";

// A SHELF, AND A GRID OF TILES

// A titled row of tiles that goes on sideways, and the grid a page that
// shows all of one kind lays its tiles out in: the Foldkit app's
// (`maybeShelfView` and `maybeTileGridView` in `src/view/shelf.ts`), with
// their class lists whole.
//
// NOTE: the rules that give each tile's picture its name only while its
// flight is under way (`artworkFlightRules` there) are a `style` element,
// which Effect UI has none of. They come with the view transitions, in a
// constructed sheet a Mount keeps (`EFFECT_UI_MIGRATION.md`, step 3).

/**
 * How a shelf's tiles are laid out. `Row` is the shelf of every section and
 * every page: tiles of one size on a row that goes on sideways. `ThreeAcross`
 * is how Search shelves the albums it found: three tiles to the row's width,
 * on a row that goes on sideways, and where Search's page is wide a grid
 * that fills it, as many across as there is room for. Whichever it is, the
 * shelf is the same shelf: the same tiles, links, records and names.
 */
export type ShelfLayout = "Row" | "ThreeAcross";

// NOTE: the row cuts off what it does not show, sideways and upwards alike,
// so it starts a little above its tiles: the room a focused tile's outline
// needs. It reaches past the page's column to the page's edges, so a tile
// goes out of sight at the page's edge.
//
// A swipe along the row comes to rest on a tile: the row snaps, with a tile
// standing at its leading edge where the page's own margin is. Without it a
// flick leaves the row wherever it ran out, half a tile in.
//
// Three across, how many columns the grid has goes by the least a tile can
// be, so a dozen albums are small tiles in two rows; columns left empty are
// not kept, so three albums share the whole width between them. A tile is
// never larger than the design's, however few there are. The page is wide
// by its own width (`search` names it as a container), not the screen's: the
// queue opens beside it.
//
// Each is a row that goes on sideways (`TURNING_ROW_CLASS` in `Turning.ts`).
const SHELF_ROW_CLASSES: Readonly<Record<ShelfLayout, string>> = {
  Row: "-mx-5 mt-3 flex snap-x snap-mandatory scroll-px-5 gap-5 overscroll-x-contain px-5 pt-1 pb-4 md:-mx-10 md:scroll-px-10 md:px-10 turning-row overflow-x-auto [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin] fine-pointer:[scrollbar-width:none] fine-pointer:[&::-webkit-scrollbar]:hidden rounded-lg focus-ring-0",
  ThreeAcross:
    "-mx-5 mt-3 flex snap-x snap-mandatory scroll-px-5 gap-3 overscroll-x-contain px-5 pt-1 pb-4 md:-mx-10 md:scroll-px-10 md:px-10 search-wide:mx-0 search-wide:grid search-wide:snap-none search-wide:grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] search-wide:gap-4.5 search-wide:overflow-visible search-wide:px-0 turning-row overflow-x-auto [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin] fine-pointer:[scrollbar-width:none] fine-pointer:[&::-webkit-scrollbar]:hidden rounded-lg focus-ring-0",
};

const SHELF_TURNINGS: Readonly<Record<ShelfLayout, TurningOf>> = {
  Row: "Tiles",
  ThreeAcross: "Thirds",
};

/**
 * A titled row of tiles that scrolls sideways, or nothing when there is
 * nothing to put on it: a title over an empty row says less than no row.
 * Every tile is a link, so the row is scrolled by the focus going from one
 * to the next and takes none itself. The title names the row and nothing
 * else. Where there is a pointer the row is turned by its two arrows
 * (`Turning`), each of which says `onTurn` of its way. A page says which of
 * its shelves it opens with (`AtHead`), whose first pictures it asks for at
 * once.
 */
export const Shelf = <M>(
  h: Html.H<M>,
  options: Readonly<{
    id: string;
    title: string;
    shape: ArtworkShape;
    tiles: ReadonlyArray<TileOf>;
    place: ShelfPlace;
    layout: ShelfLayout;
    onTurn: (way: TurnWay) => M;
    onLink: (route: AppRoute) => M;
  }>,
) =>
  options.tiles.length === 0
    ? undefined
    : h.section.children(
        h.h2.attr("id", options.id).class(SECTION_HEADING_CLASS).children(options.title),
        Turning(h, {
          headingId: options.id,
          of: SHELF_TURNINGS[options.layout],
          onTurn: options.onTurn,
          row: h.ul
            .attrs({
              id: turningRowIdOf(options.id),
              role: "list",
              "aria-labelledby": options.id,
            })
            .class(SHELF_ROW_CLASSES[options.layout])
            .children(
              options.tiles.map((tile, index) =>
                Tile(h, {
                  tile,
                  shape: options.shape,
                  layout: options.layout,
                  loading: tileLoading(options.place, index),
                  onLink: options.onLink,
                }),
              ),
            ),
        }),
      );

/**
 * Tiles that fill the page's width and wrap, for a page that shows all of
 * one kind and has no row to scroll: as many columns as there is room for,
 * two on a narrow screen.
 */
const TILE_GRID_CLASS = "mt-8 grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-5";

/**
 * Every tile of a page at once, in a grid, or nothing when there is nothing
 * to show. The grid is named by what names the page (`labelledBy`), since
 * it is all the page shows, and so it is always at the page's head: its
 * first pictures are asked for at once.
 */
export const TileGrid = <M>(
  h: Html.H<M>,
  options: Readonly<{
    labelledBy: string;
    shape: ArtworkShape;
    tiles: ReadonlyArray<TileOf>;
    onLink: (route: AppRoute) => M;
  }>,
) =>
  options.tiles.length === 0
    ? undefined
    : h.div.children(
        h.ul
          .attrs({ role: "list", "aria-labelledby": options.labelledBy })
          .class(TILE_GRID_CLASS)
          .children(
            options.tiles.map((tile, index) =>
              Tile(h, {
                tile,
                shape: options.shape,
                layout: "Grid",
                loading: index < GRID_TILES_AT_ONCE ? "AtOnce" : "WhenNear",
                onLink: options.onLink,
              }),
            ),
          ),
      );
