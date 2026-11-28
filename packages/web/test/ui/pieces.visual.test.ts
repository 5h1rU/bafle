import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import type { TrackSummary } from "@bafle/domain/Catalog/Track";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import type { Html } from "@effect/ui/html";
import { describe, expect, test } from "vitest";
import type { ArtworkShape, PictureLoading } from "../../src/ui/components/Artwork.ts";
import {
  Tile,
  type TileLayout,
  type TileOf,
  type TileState,
  albumTile,
  artistTile,
  genreTile,
  playlistTile,
  stationTile,
  tileLoading,
} from "../../src/ui/components/Tile.ts";
import {
  AT_REST,
  type RowLead,
  RowMenuControl,
  type RowSays,
  TrackRow,
  type TrackRowOf,
} from "../../src/ui/components/TrackRow.ts";
import { GRID_TILES_AT_ONCE } from "../../src/ui/view/firstPictures.ts";
import { TILE_ATTRIBUTES } from "../../src/ui/view/layout.ts";
import {
  albums,
  allStations,
  artists,
  fullAlbum,
  genres,
  playlists,
  stations,
  tracks,
} from "../visual/catalog.ts";
import { type ScreenName, type Stage, foundIn } from "../visual/frame.ts";
import {
  PIECES,
  type PieceDrawing,
  type PieceName,
  type PieceState,
  type RowList,
  type TileKind,
  type TilePage,
  pictureName,
} from "../visual/pieces.ts";
import { type Around, type PieceView, pieceLooksAs } from "./draw.ts";

// THE PIECES OF THE EFFECT UI APP, LOOKED AT ONE BY ONE

// Each piece the Foldkit app's pictures are taken of (`test/visual/pieces.ts`)
// is drawn here by its Effect UI view function, in the same state and on the
// same stage, and is held to the very picture the Foldkit app drew of it:
// `resolveScreenshotPath` in `vitest.config.ts` sends this file's pictures to
// `test/visual`. A piece is pictured here once it is ported; until then its
// pictures are skipped, by name.

/**
 * The pieces whose Effect UI view is drawn and held to the Foldkit app's
 * pictures. A tile is held to its picture inside a row the harness lays out
 * (`rowStyle`), so a tile's picture says how the tile is drawn and not how
 * its shelf or its grid lays it out: that is the shelf's port's to show.
 */
// NOTE: a genre's tile is the one whose width is the harness's alone (the
// grid's `min-w-0` sets none, and the harness's columns are as wide as the
// stage's box), so `tile-genre-rest` does not show that the Genres grid
// lays its tiles out at the Foldkit app's width. A shelf's tile sets its own
// width (`SHELF_TILE_CLASS`), and only the room between its neighbours is
// the harness's.
const PORTED: ReadonlyArray<PieceName> = [
  "tile-album-rest",
  "tile-artist-rest",
  "tile-playlist-rest",
  "tile-genre-rest",
  "tile-station-rest",
  "tile-album-opening",
  "tile-album-failed",
  "row-rest",
  "row-album-rest",
  "row-sounding",
  "row-failed",
  "row-no-audio",
];

const RECORDS = { Rest: "behind", Opening: "turning", Failed: "broken" } as const;

const TILE_STATES: Readonly<Record<TilePage, TileState>> = {
  Rest: "Resting",
  Opening: "Opening",
  Failed: "Failed",
};

/** What a tile is made from: the catalog's summary of its thing, whatever its kind. */
type Thing = Readonly<{ id: string }>;

const oneOf = <A extends Thing>(all: ReadonlyArray<A>, id: string): A => {
  const found = all.find((each) => each.id === id);
  if (found === undefined) {
    throw new Error(`The catalog has nothing at ${id}`);
  }
  return found;
};

/** The stations of Radio's first shelf, at the page's head. */
const FIRST_STATIONS: ReadonlyArray<Thing> = allStations.groups[0]?.stations ?? [];

/**
 * Where the Foldkit app draws each kind's tile in its pictures, among the
 * tiles beside it, and so how it is laid out and when its picture is asked
 * for: an album's and a playlist's first on Home's first two shelves, at the
 * page's head; an artist's first on Home's third, below them; a genre's
 * first in Genres' grid, all the page shows; a station's second on Radio's
 * first shelf, at its head.
 */
const TILE_PLACES: Readonly<
  Record<
    TileKind,
    Readonly<{
      row: ReadonlyArray<Thing>;
      tileOf: (thing: Thing, state: TileState) => TileOf;
      shape: ArtworkShape;
      layout: TileLayout;
      loading: (index: number) => PictureLoading;
    }>
  >
> = {
  Album: {
    row: albums,
    tileOf: (thing, state) => albumTile(() => state, "OnScreen")(oneOf(albums, thing.id)),
    shape: "Square",
    layout: "Row",
    loading: (index) => tileLoading("AtHead", index),
  },
  Playlist: {
    row: playlists,
    tileOf: (thing, state) => playlistTile(() => state, "OnScreen")(oneOf(playlists, thing.id)),
    shape: "Square",
    layout: "Row",
    loading: (index) => tileLoading("AtHead", index),
  },
  Artist: {
    row: artists,
    tileOf: (thing, state) => artistTile(() => state, "OnScreen")(oneOf(artists, thing.id)),
    shape: "Round",
    layout: "Row",
    loading: (index) => tileLoading("Below", index),
  },
  Genre: {
    row: genres,
    tileOf: (thing, state) => genreTile(() => state, "OnScreen")(oneOf(genres, thing.id)),
    shape: "Square",
    layout: "Grid",
    loading: (index) => (index < GRID_TILES_AT_ONCE ? "AtOnce" : "WhenNear"),
  },
  Station: {
    row: FIRST_STATIONS,
    tileOf: (thing, state) => stationTile(() => state, "OnScreen")(oneOf(stations, thing.id)),
    shape: "Square",
    layout: "Row",
    loading: (index) => tileLoading("AtHead", index),
  },
};

/** The room between two tiles, on a shelf's row and in a grid alike (`gap-5`). */
const TILE_GAP = 20;

/**
 * The tiles a tile stands among, as its page lays them out: a shelf's in a
 * row, a grid's in columns as wide as the tile. The list starts as far
 * before the box as the tiles before the pictured one take, so that it
 * stands at its box; the others are put out of sight with the rest of the
 * page when the picture is taken.
 */
// NOTE: the Foldkit app's picture of a tile is drawn with the tiles beside
// it in the document, out of sight, and a tile drawn alone is rasterised a
// level or more apart at the edge of its picture under a wash (the broken
// record's tile). The list's own layout is the harness's, said inline: the
// shelf's and the grid's class lists are the shelf's to port, and once they
// are the tiles are drawn in them and this goes (step 9 of the move).
const rowStyle = (layout: TileLayout, index: number, width: number): Html.Style => ({
  display: layout === "Grid" ? "grid" : "flex",
  gap: `${TILE_GAP}px`,
  width: "max-content",
  marginLeft: `${-index * (width + TILE_GAP)}px`,
  ...(layout === "Grid" ? { gridTemplateColumns: `repeat(4, ${width}px)` } : {}),
});

/**
 * Where the Foldkit app draws each list's rows in its pictures: New's chart,
 * numbered, with a thumbnail on each row, laid out in columns, so that its
 * first ten rows' pictures are asked for at once; and an album's songs,
 * numbered and with no thumbnails, under its head, whose rows leave out the
 * album's artist.
 */
const ROW_PLACES: Readonly<
  Record<
    RowList,
    Readonly<{
      tracks: ReadonlyArray<TrackSummary>;
      lead: RowLead;
      rowsAtOnce: number;
      albumArtistId?: TrackSummary["artist"]["id"];
    }>
  >
> = {
  New: { tracks, lead: "Cover", rowsAtOnce: 10 },
  Album: {
    tracks: fullAlbum.tracks,
    lead: "Number",
    rowsAtOnce: 8,
    albumArtistId: fullAlbum.artist.id,
  },
};

/** What draws a piece in its state, what the app draws round it, and the elements it is drawn with. */
type Port = Readonly<{
  view: PieceView;
  around: Around;
  of: (root: HTMLElement) => ReadonlyArray<Element>;
}>;

// NOTE: every tile is on the page on screen, so its picture carries its
// flight's name.
const portOf = (state: PieceState, stage: Stage): Port => {
  switch (state.piece) {
    case "Tile": {
      const place = TILE_PLACES[state.kind];
      const index = place.row.findIndex((thing) => thing.id === state.id);
      const [box] = stage.boxes;
      if (index < 0 || box === undefined) {
        throw new Error(`No ${state.kind} ${state.id} to draw on its stage`);
      }
      const tiles = place.row.map((thing) =>
        place.tileOf(thing, thing.id === state.id ? TILE_STATES[state.page] : "Resting"),
      );
      return {
        view: (h) =>
          h.ul
            .attr("role", "list")
            .style(rowStyle(place.layout, index, box.width))
            .children(
              tiles.map((tile, at) =>
                Tile(h, {
                  tile,
                  shape: place.shape,
                  layout: place.layout,
                  loading: place.loading(at),
                }),
              ),
            ),
        around: { holder: "Box" },
        of: (root) => {
          const piece = foundIn(root, `[data-${TILE_ATTRIBUTES[state.kind]}="${state.id}"]`, "li");
          expect(piece.querySelector("[data-record]")?.getAttribute("data-record")).toBe(
            RECORDS[state.page],
          );
          expect(piece.querySelector("[data-opening]") !== null).toBe(state.page === "Opening");
          return [piece];
        },
      };
    }
    case "Row": {
      const place = ROW_PLACES[state.list];
      const index = place.tracks.findIndex((track) => track.id === state.trackId);
      const track = place.tracks[index];
      if (track === undefined) {
        throw new Error(`No track ${state.trackId} on ${state.list}`);
      }
      // NOTE: each pictured row stands inside the first column of its list,
      // neither at its head nor at its foot.
      const row: TrackRowOf = {
        track,
        maybePosition: Option.some(index + 1),
        lead: place.lead,
        loading: index < place.rowsAtOnce ? "AtOnce" : "WhenNear",
        isColumnHead: false,
        isColumnFoot: false,
      };
      const says: RowSays = {
        status: state.isSounding ? "Sounding" : "Elsewhere",
        presence: "OnScreen",
        albumArtistId: place.albumArtistId,
        pages: state.isRefused
          ? { ...AT_REST, song: { _tag: "Failed", error: new CatalogUnavailable() } }
          : AT_REST,
        maybeQueued: Option.none(),
      };
      return {
        view: (h) =>
          h.ol.attr("role", "list").children(
            TrackRow(h, {
              row,
              says,
              onPlay: "PressedPlay",
              menuControl: [
                RowMenuControl(h, {
                  track,
                  says,
                  menuId: `row-menu-${state.list.toLowerCase()}-${track.id}`,
                  isMenuOpen: false,
                  onPress: "PressedMore",
                }),
              ],
            }),
          ),
        around: { holder: "Box" },
        of: (root) => {
          const piece = foundIn(root, `[data-track="${state.trackId}"]`, "li");
          expect(piece.querySelector("[data-cover]") !== null).toBe(state.list === "New");
          expect(piece.querySelector('[data-now-playing="Sounding"]') !== null).toBe(
            state.isSounding,
          );
          expect(piece.querySelector("[data-amiss]") !== null).toBe(state.isRefused);
          expect(piece.querySelector("[data-silent]") !== null).toBe(!state.hasAudio);
          // The control that plays is in the order of focus by its own word,
          // as Foldkit UI's button is; the menu's trigger, as Foldkit UI's
          // menu draws it, is not.
          expect(piece.querySelectorAll('button[tabindex="0"]').length).toBe(
            state.hasAudio ? 1 : 0,
          );
          expect(
            piece.querySelector(`#row-menu-${state.list.toLowerCase()}-${track.id}-button`),
          ).not.toBeNull();
          return [piece];
        },
      };
    }
    default:
      throw new Error(`No port yet of ${state.piece}`);
  }
};

const SCREEN_NAMES: ReadonlyArray<ScreenName> = ["Phone", "Desktop"];

for (const [name, { state, on }] of Record.toEntries<PieceName, PieceDrawing>(PIECES)) {
  const isPorted = PORTED.includes(name);
  describe(name, () => {
    for (const screen of SCREEN_NAMES) {
      const drawnOn = on[screen];
      if (drawnOn === undefined) {
        continue;
      }
      const { stage, schemes } = drawnOn;
      for (const scheme of schemes) {
        const picture = pictureName(name, screen, scheme);
        if (!isPorted) {
          test.skip(picture, () => {});
          continue;
        }
        test(picture, () => {
          const { view, around, of } = portOf(state, stage);
          return pieceLooksAs(picture, { screen, scheme, stage, around, view, of });
        });
      }
    }
  });
}
