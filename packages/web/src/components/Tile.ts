import type { AlbumId, AlbumSummary } from "@bafle/domain/Catalog/Album";
import type { ArtistId, ArtistSummary } from "@bafle/domain/Catalog/Artist";
import type { Artwork as CatalogArtwork } from "@bafle/domain/Catalog/Artwork";
import type { GenreId, GenreSummary } from "@bafle/domain/Catalog/Genre";
import type { PlaylistId, PlaylistSummary } from "@bafle/domain/Catalog/Playlist";
import type { StationId, StationSummary } from "@bafle/domain/Catalog/Station";
import type { Html } from "effect/ui/html";
import * as Option from "effect/Option";
import { FOCUS_STOP, GRID_CELL, GRID_ROW } from "../kit/FocusGroup.ts";
import { AppRoute } from "../routes.ts";
import { AppLink } from "./AppLink.ts";
import { TILES_AT_ONCE } from "../view/firstPictures.ts";
import { type Presence, TILE_ATTRIBUTES, type TileKind } from "../view/layout.ts";
import {
  Artwork,
  type ArtworkShape,
  type FlightStyle,
  type PictureLoading,
  flightOf,
  pictureFlightStyle,
} from "./Artwork.ts";
import {
  FailedWords,
  FailureOver,
  Record,
  SLEEVE_CLASSES,
  type TileState,
  Wash,
  recordStateOf,
} from "./Record.ts";
import type { Words } from "../words/words.ts";

export type { TileState } from "./Record.ts";

// A TILE

// One thing on a shelf, whatever it is: a picture over two lines of text, and
// the way to its page.
//
// NOTE: the tile's link is an `AppLink`: the shell hears the press and holds
// the page until it can take the screen (navigation rule 1).

/**
 * One thing on a shelf: what it shows, the two lines it says of it, where it
 * leads and where that page stands. A tile with nothing more to say than its
 * title has no second line, and is one line shorter.
 */
export type TileOf = Readonly<{
  id: string;
  kind: TileKind;
  title: string;
  /** The second line. A tile with nothing more to say than its title has none, and is one line shorter. */
  subtitle: string;
  maybeArtwork: Option.Option<CatalogArtwork>;
  /** Where the tile leads: the page of what it shows. */
  route: AppRoute;
  /** Where that page stands: at rest, on its way while the page the tile is on is held, or failed to be asked. */
  state: TileState;
  /** What its picture carries to travel to the page the tile leads to. */
  flight: FlightStyle;
}>;

/** Where an album chosen from a shelf stands. */
export type AlbumTileState = (albumId: AlbumId) => TileState;

/** Where an artist chosen from a shelf stands. */
export type ArtistTileState = (artistId: ArtistId) => TileState;

/** Where a playlist chosen from a shelf stands. */
export type PlaylistTileState = (playlistId: PlaylistId) => TileState;

/** Where a genre chosen from its tile stands. */
export type GenreTileState = (genreId: GenreId) => TileState;

/** Where a station chosen from a shelf stands. */
export type StationTileState = (stationId: StationId) => TileState;

/**
 * A tile is the way to the page of what it shows, and its picture is the one
 * that goes there: on the page on screen it carries the name the page's
 * picture carries, so the browser moves the one picture between the two.
 * What a tile says of its thing is the kind's own, below.
 */
const tileOf = (
  kind: TileKind,
  presence: Presence,
  thing: Readonly<{
    id: string;
    title: string;
    subtitle: string;
    picture: CatalogArtwork | null;
    route: AppRoute;
    state: TileState;
  }>,
): TileOf => ({
  id: thing.id,
  kind,
  title: thing.title,
  subtitle: thing.subtitle,
  maybeArtwork: Option.fromNullishOr(thing.picture),
  route: thing.route,
  state: thing.state,
  flight: pictureFlightStyle(kind, thing.id, presence),
});

/** An album's tile: its title over who made it. */
export const albumTile =
  (stateOf: AlbumTileState, presence: Presence) =>
  (album: AlbumSummary): TileOf =>
    tileOf("Album", presence, {
      id: album.id,
      title: album.title,
      subtitle: album.artist.name,
      picture: album.cover,
      route: AppRoute.Album({ params: { albumId: album.id } }),
      state: stateOf(album.id),
    });

/** A playlist's tile: its title over who put it together. */
export const playlistTile =
  (stateOf: PlaylistTileState, presence: Presence) =>
  (playlist: PlaylistSummary): TileOf =>
    tileOf("Playlist", presence, {
      id: playlist.id,
      title: playlist.title,
      subtitle: playlist.curator,
      picture: playlist.picture,
      route: AppRoute.Playlist({ params: { playlistId: playlist.id } }),
      state: stateOf(playlist.id),
    });

/** An artist's tile: their name, over what they are. */
export const artistTile =
  (words: Words, stateOf: ArtistTileState, presence: Presence) =>
  (artist: ArtistSummary): TileOf =>
    tileOf("Artist", presence, {
      id: artist.id,
      title: artist.name,
      subtitle: words.tile.artist,
      picture: artist.picture,
      route: AppRoute.Artist({ params: { artistId: artist.id } }),
      state: stateOf(artist.id),
    });

/** A genre's name is all there is to say of it. */
export const genreTile =
  (stateOf: GenreTileState, presence: Presence) =>
  (genre: GenreSummary): TileOf =>
    tileOf("Genre", presence, {
      id: genre.id,
      title: genre.name,
      subtitle: "",
      picture: genre.picture,
      route: AppRoute.Genre({ params: { genreId: genre.id } }),
      state: stateOf(genre.id),
    });

/** The shelf a station stands on is named after its genre, so its title is all there is to say of it. */
export const stationTile =
  (stateOf: StationTileState, presence: Presence) =>
  (station: StationSummary): TileOf =>
    tileOf("Station", presence, {
      id: station.id,
      title: station.title,
      subtitle: "",
      picture: station.picture,
      route: AppRoute.Station({ params: { stationId: station.id } }),
      state: stateOf(station.id),
    });

// WHERE A TILE STANDS

/**
 * How a tile is laid out among the others: on a shelf's row, one of three
 * across Search's row (`ThreeAcross`, the shelf's layout of that name), or
 * in a grid that fills a page's width and wraps (Genres).
 */
export type TileLayout = "Row" | "ThreeAcross" | "Grid";

/** The class list of a tile on a shelf's row: as wide as a shelf's tile. */
export const SHELF_TILE_CLASS = "w-36 shrink-0 snap-start sm:w-40";

const TILE_LAYOUTS: Readonly<Record<TileLayout, string>> = {
  Row: SHELF_TILE_CLASS,
  ThreeAcross:
    "min-w-0 shrink-0 grow-0 basis-[calc((100%-1.5rem)/3)] snap-start search-wide:max-w-93",
  Grid: "min-w-0",
};

/**
 * Where a row of tiles stands on its page: at its head, on screen as the
 * page arrives, or below something else, where the listener scrolls to it.
 */
export type ShelfPlace = "AtHead" | "Below";

/**
 * When a tile's picture is asked for. The first of the row at a page's head
 * are what the page opens with, so they do not wait to learn they are on
 * screen; every other waits until the listener is near it.
 */
export const tileLoading = (place: ShelfPlace, index: number): PictureLoading =>
  place === "AtHead" && index < TILES_AT_ONCE ? "AtOnce" : "WhenNear";

// A TILE'S VIEW

// NOTE: held, a tile is a control and not a link to preview or a picture to
// save: a phone's own menu for it (\`-webkit-touch-callout\`) would take the
// listener out of the app.
const TILE_LINK_CLASS =
  "group/tile block touch-manipulation rounded-lg focus-ring select-none [-webkit-touch-callout:none]";

/** What a tile shows: its picture, a sleeve with its record behind it, over its title and what else it says. */
const TileContent = <M>(
  h: Html.H<M>,
  words: Words,
  tile: TileOf,
  shape: ArtworkShape,
  loading: PictureLoading,
) => {
  const record = recordStateOf(tile.state);
  return [
    h.div
      .attrs(tile.state === "Opening" ? { "data-opening": "" } : {})
      .class("relative")
      .children(
        Record(h, record, "Tile"),
        h.div
          .attrs({ "data-sleeve": "", "data-flight": flightOf(tile.flight) })
          .class(SLEEVE_CLASSES.Tile[record])
          .style(tile.flight)
          .children(
            Artwork(h, { maybeArtwork: tile.maybeArtwork, shape, size: "medium", loading }),
            Wash(h, tile.state, shape),
          ),
        tile.state === "Failed" ? FailureOver(h, words, "Tile") : undefined,
      ),
    h.p.class("mt-3 truncate text-sm font-medium").children(tile.title),
    tile.subtitle === ""
      ? undefined
      : h.p.class("truncate text-sm text-muted").children(tile.subtitle),
    tile.state === "Failed" ? FailedWords(h, words) : undefined,
  ];
};

/**
 * A tile, the way to the page of what it shows. Its picture is the one that
 * goes there: on the page on screen it carries the name the page's picture
 * carries (`flight`), so the browser moves the one picture between the two.
 * While that page is on its way the tile is busy and its record turns; when
 * it could not be asked, the record is broken and the tile says so.
 */
export const Tile = <M>(
  h: Html.H<M>,
  words: Words,
  options: Readonly<{
    tile: TileOf;
    shape: ArtworkShape;
    layout: TileLayout;
    loading: PictureLoading;
    /** What a plain press of the tile says: that the listener chose the page it leads to. */
    onLink: (route: AppRoute) => M;
  }>,
) => {
  const { tile } = options;
  // NOTE: a tile is a row of one cell in its shelf's grid, however the
  // shelf lays its tiles out: on one line, or in as many as its width takes.
  return h.li
    .key(tile.id)
    .attrs(GRID_ROW)
    .class(TILE_LAYOUTS[options.layout])
    .children(
      h.div.attrs(GRID_CELL).children(
        AppLink(h, tile.route, options.onLink)
          .attrs({
            "aria-busy": tile.state === "Opening" ? "true" : "false",
            [`data-${TILE_ATTRIBUTES[tile.kind]}`]: tile.id,
            ...FOCUS_STOP,
          })
          .class(TILE_LINK_CLASS)
          .children(TileContent(h, words, tile, options.shape, options.loading)),
      ),
    );
};
