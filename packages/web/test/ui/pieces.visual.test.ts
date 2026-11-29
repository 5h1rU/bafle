import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import type { TrackSummary } from "@bafle/domain/Catalog/Track";
import type { Html } from "@effect/ui/html";
import * as Option from "effect/Option";
import * as Record from "effect/Record";
import { describe, expect, test } from "vite-plus/test";
import type { ArtworkShape } from "../../src/ui/components/Artwork.ts";
import { Shelf, TileGrid } from "../../src/ui/components/Shelf.ts";
import { TrackSection, type TrackSectionOf } from "../../src/ui/components/TrackList.ts";
import {
  type ShelfPlace,
  type TileOf,
  type TileState,
  albumTile,
  artistTile,
  genreTile,
  playlistTile,
  stationTile,
} from "../../src/ui/components/Tile.ts";
import { RowMenu, rowMenuId } from "../../src/ui/components/RowMenu.ts";
import {
  AT_REST,
  type RowLead,
  type RowSays,
  TrackRow,
  type TrackRowOf,
} from "../../src/ui/components/TrackRow.ts";
import { QUEUE_PANEL_ID } from "../../src/ui/player/Deck.ts";
import { QUEUE_COLUMN_ID } from "../../src/ui/player/Queue.ts";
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
import { type ScreenName, found, foundIn } from "../visual/frame.ts";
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
import * as Scenarios from "../visual/scenarios.ts";
import {
  type Around,
  type Page,
  type PieceMessage,
  type PieceView,
  appLooksAs,
  pieceLooksAs,
} from "./draw.ts";

// THE PIECES OF THE EFFECT UI APP, LOOKED AT ONE BY ONE

// Each piece the Foldkit app's pictures are taken of (`test/visual/pieces.ts`)
// is drawn here by its Effect UI view function, in the same state and on the
// same stage, and is held to the very picture the Foldkit app drew of it:
// `resolveScreenshotPath` in `vitest.config.ts` sends this file's pictures to
// `test/visual`. A piece is pictured here once it is ported; until then its
// pictures are skipped, by name.

/**
 * The pieces whose Effect UI view is drawn and held to the Foldkit app's
 * pictures. The island, the head of the expanded player's sheet and the
 * queue's songs are drawn by the whole app, played the scenario that reaches
 * their state, and each one's picture is its piece of that (`IN_APP`). A tile
 * is drawn on the shelf or in the grid the app draws it in (`Shelf`,
 * `TileGrid`), laid out in the page's column, so its picture holds the
 * list's layout too: a genre's tile is as wide as the Genres grid makes it
 * in that column.
 */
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
  "row-menu-open",
  "island-sounding-title-fits",
  "island-sounding-title-travels",
  "sheet-head",
  "queue-row",
  "queue-next-card",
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

/** Radio's first shelf, at the page's head, and its stations. */
const FIRST_GROUP = allStations.groups[0];
const FIRST_STATIONS: ReadonlyArray<Thing> = FIRST_GROUP?.stations ?? [];

/**
 * The list a tile stands in where the Foldkit app draws it in its pictures:
 * a shelf, at its page's head or below something else there, or the grid of
 * a page that shows all of one kind.
 */
type TileList =
  | Readonly<{ _tag: "Shelf"; id: string; title: string; place: ShelfPlace }>
  | Readonly<{ _tag: "Grid"; labelledBy: string }>;

/**
 * Where the Foldkit app draws each kind's tile in its pictures, among the
 * tiles beside it: an album's and a playlist's first on Home's first two
 * shelves, at the page's head; an artist's first on Home's third, below
 * them; a genre's first in Genres' grid, all the page shows; a station's
 * second on Radio's first shelf, at its head.
 */
const TILE_PLACES: Readonly<
  Record<
    TileKind,
    Readonly<{
      row: ReadonlyArray<Thing>;
      tileOf: (thing: Thing, state: TileState) => TileOf;
      shape: ArtworkShape;
      list: TileList;
    }>
  >
> = {
  Album: {
    row: albums,
    tileOf: (thing, state) => albumTile(() => state, "OnScreen")(oneOf(albums, thing.id)),
    shape: "Square",
    list: { _tag: "Shelf", id: "home-editors-picks", title: "Editors' picks", place: "AtHead" },
  },
  Playlist: {
    row: playlists,
    tileOf: (thing, state) => playlistTile(() => state, "OnScreen")(oneOf(playlists, thing.id)),
    shape: "Square",
    list: { _tag: "Shelf", id: "home-top-playlists", title: "Top playlists", place: "AtHead" },
  },
  Artist: {
    row: artists,
    tileOf: (thing, state) => artistTile(() => state, "OnScreen")(oneOf(artists, thing.id)),
    shape: "Round",
    list: { _tag: "Shelf", id: "home-top-artists", title: "Top artists", place: "Below" },
  },
  Genre: {
    row: genres,
    tileOf: (thing, state) => genreTile(() => state, "OnScreen")(oneOf(genres, thing.id)),
    shape: "Square",
    list: { _tag: "Grid", labelledBy: "genres-page-title" },
  },
  Station: {
    row: FIRST_STATIONS,
    tileOf: (thing, state) => stationTile(() => state, "OnScreen")(oneOf(stations, thing.id)),
    shape: "Square",
    list: {
      _tag: "Shelf",
      id: `radio-genre-${FIRST_GROUP?.genre.id ?? ""}`,
      title: FIRST_GROUP?.genre.name ?? "",
      place: "AtHead",
    },
  },
};

/**
 * A section's page on each screen, with no queue beside it: the region it
 * scrolls in, which is the whole screen on a phone's, under the navigation
 * that floats over its foot, and on a desktop's what the navigation leaves,
 * 11rem wide; and the column it lays its shelves, its grid and its lists in,
 * with a margin of 1.25rem on each side on a phone's and 2.5rem on a
 * desktop's (`PAGE_EDGES_CLASS` in `src/view/layout.ts`). A shelf's row and
 * a list in columns reach past the column to the region's edges.
 */
const SECTION_PAGES: Readonly<Record<ScreenName, Page>> = {
  Phone: { region: { x: 0, y: 0, width: 390, height: 844 }, column: { left: 20, width: 350 } },
  Desktop: {
    region: { x: 176, y: 0, width: 1104, height: 800 },
    column: { left: 216, width: 1024 },
  },
};

/**
 * Where the Foldkit app draws each list's rows in its pictures: New's chart,
 * ranked, with a thumbnail on each row, laid out in columns under its title
 * in the page's column; and an album's songs, numbered and with no
 * thumbnails, under its head, whose rows leave out the album's artist. An
 * album's page lays its songs out in a column of its own, which is the
 * album page's to port: until it is, an album's row is drawn alone, in a
 * list of its own at its box, numbered as the album numbers it, and its
 * pictures are asked for as the album's first eight rows' are.
 */
// NOTE: each pictured row stands inside the first column of its list,
// neither at its head nor at its foot.
type RowPlace =
  | Readonly<{ _tag: "Section"; tracks: ReadonlyArray<TrackSummary>; section: TrackSectionOf }>
  | Readonly<{
      _tag: "AtBox";
      tracks: ReadonlyArray<TrackSummary>;
      lead: RowLead;
      rowsAtOnce: number;
      albumArtistId: TrackSummary["artist"]["id"];
    }>;

const ROW_PLACES: Readonly<Record<RowList, RowPlace>> = {
  New: {
    _tag: "Section",
    tracks,
    section: { id: "new-top-songs", title: "Top songs", order: "Ranked", spread: "Columns" },
  },
  Album: {
    _tag: "AtBox",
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
const portOf = (state: PieceState, screen: ScreenName): Port => {
  switch (state.piece) {
    case "Tile": {
      const place = TILE_PLACES[state.kind];
      if (!place.row.some((thing) => thing.id === state.id)) {
        throw new Error(`No ${state.kind} ${state.id} to draw on its stage`);
      }
      const tiles = place.row.map((thing) =>
        place.tileOf(thing, thing.id === state.id ? TILE_STATES[state.page] : "Resting"),
      );
      const { list } = place;
      return {
        view: (h) => {
          const drawn =
            list._tag === "Grid"
              ? TileGrid(h, {
                  labelledBy: list.labelledBy,
                  shape: place.shape,
                  tiles,
                  onLink: () => "ClickedLink",
                })
              : Shelf(h, {
                  id: list.id,
                  title: list.title,
                  shape: place.shape,
                  tiles,
                  place: list.place,
                  layout: "Row",
                  onTurn: (way) => `Turned${way}`,
                  onLink: () => "ClickedLink",
                });
          if (drawn === undefined) {
            throw new Error(`No ${state.kind} to draw`);
          }
          return drawn;
        },
        around: { place: { page: SECTION_PAGES[screen] } },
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
      const albumArtistId = place._tag === "AtBox" ? place.albumArtistId : undefined;
      // NOTE: the pictured row is in its state, and every other row of its
      // list is at rest. The player holds a track while one sounds, and
      // while the menu is open, which the Foldkit app's picture opens with
      // the first track sounding: its menu then offers to queue the track.
      const saysOf = (each: TrackSummary): RowSays =>
        each.id === track.id
          ? {
              status: state.isSounding ? "Sounding" : "Elsewhere",
              presence: "OnScreen",
              albumArtistId,
              pages: state.isRefused
                ? { ...AT_REST, song: { _tag: "Failed", error: new CatalogUnavailable() } }
                : AT_REST,
              maybeQueued: Option.none(),
            }
          : {
              status: "Elsewhere",
              presence: "OnScreen",
              albumArtistId,
              pages: AT_REST,
              maybeQueued: Option.none(),
            };
      const rowView = (h: Html.H<PieceMessage>, row: TrackRowOf) => {
        const says = saysOf(row.track);
        return TrackRow(h, {
          row,
          says,
          onPlay: "PressedPlay",
          menuControl: [
            RowMenu(h, {
              track: row.track,
              says,
              from: state.list,
              isPlayerHolding: state.isSounding || state.isMenuOpen,
              isOpen: state.isMenuOpen && row.track.id === track.id,
              onChose: (action) => `Chose${action}`,
              onRequestedOpen: "RequestedOpenRowMenu",
              onRequestedClose: "RequestedCloseRowMenu",
            }),
          ],
        });
      };
      return {
        view: (h) => {
          if (place._tag === "AtBox") {
            return h.ol.attr("role", "list").children(
              rowView(h, {
                track,
                maybePosition: Option.some(index + 1),
                lead: place.lead,
                loading: index < place.rowsAtOnce ? "AtOnce" : "WhenNear",
                isColumnHead: false,
                isColumnFoot: false,
              }),
            );
          }
          const drawn = TrackSection(h, place.section, {
            tracks: place.tracks,
            row: (row) => rowView(h, row),
            onTurn: (way) => `Turned${way}`,
          });
          if (drawn === undefined) {
            throw new Error(`No tracks on ${state.list}`);
          }
          return drawn;
        },
        around: { place: place._tag === "AtBox" ? "AtBox" : { page: SECTION_PAGES[screen] } },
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
          const menuId = rowMenuId(state.list, track.id);
          expect(piece.querySelector(`#${menuId}-button`)).not.toBeNull();
          if (!state.isMenuOpen) {
            expect(document.querySelector('[role="menu"]')).toBeNull();
            return [piece];
          }
          return [piece, found(document, `#${menuId}-items[role="menu"]`)];
        },
      };
    }
    default:
      throw new Error(`No port yet of ${state.piece}`);
  }
};

type IslandState = Extract<PieceState, Readonly<{ piece: "Island" }>>;

/** The island's element in the app, held to its state. */
const islandOf =
  (state: IslandState, screen: ScreenName) =>
  (root: HTMLElement): ReadonlyArray<Element> => {
    const island = found(root, '[data-layout="island"]');
    expect(island.getAttribute("data-playback")).toBe("Sounding");
    expect(island.textContent).toContain(oneOf(tracks, state.trackId).title);
    for (const line of ["title", "artist"] as const) {
      const marquee = found(island, `[data-marquee="${line}"]`);
      expect(marquee.getAttribute("data-phase")).toBe("Standing");
      expect(marquee.hasAttribute("data-overflowing")).toBe(
        state.lines[screen][line] === "Travels",
      );
    }
    return [island];
  };

type SheetHeadState = Extract<PieceState, Readonly<{ piece: "SheetHead" }>>;

/** The head of the expanded player's sheet in the app, held to its state. */
const sheetHeadOf =
  (state: SheetHeadState) =>
  (root: HTMLElement): ReadonlyArray<Element> => {
    const head = found(root, '[data-layout="expanded"][data-pane="Artwork"] header');
    expect(head.querySelector("h1")?.textContent).toBe(oneOf(tracks, state.trackId).title);
    return [head];
  };

/** The control that plays a song of the queue: what its row or its card is drawn round. */
const queuePlay = (trackId: string): string => {
  const { title, artist } = oneOf(tracks, trackId);
  return `[aria-label="Play: ${title} by ${artist.name}"]`;
};

type QueueRowState = Extract<PieceState, Readonly<{ piece: "QueueRow" }>>;

/** A row of the queue in the app, on the sheet or in the column, held to its state. */
const queueRowOf =
  (state: QueueRowState) =>
  (root: HTMLElement): ReadonlyArray<Element> => {
    const row = foundIn(
      root,
      `:is(#${QUEUE_PANEL_ID}, #${QUEUE_COLUMN_ID} ol) ${queuePlay(state.trackId)}`,
      "li",
    );
    expect(row.textContent).toContain(`0${state.place}`);
    return [row];
  };

type QueueNextState = Extract<PieceState, Readonly<{ piece: "QueueNext" }>>;

/** The card of the song that plays next, at the head of the queue's column in the app. */
const queueNextOf =
  (state: QueueNextState) =>
  (root: HTMLElement): ReadonlyArray<Element> => [
    foundIn(root, `#${QUEUE_COLUMN_ID} ${queuePlay(state.trackId)}`, "h3 + div"),
  ];

/**
 * The pieces pictured in the whole app: the island, the expanded player and
 * the queue are components within the player, which plays through the engine
 * and draws nothing until it does, so what reaches their state on each
 * screen is a scenario, as in the Foldkit app's pictures.
 */
const IN_APP: Readonly<
  Partial<Record<PieceName, Readonly<Record<ScreenName, Scenarios.Scenario>>>>
> = {
  "island-sounding-title-fits": {
    Phone: Scenarios.soundingTitleFits,
    Desktop: Scenarios.soundingTitleFits,
  },
  "island-sounding-title-travels": {
    Phone: Scenarios.soundingTitleTravels,
    Desktop: Scenarios.soundingTitleTravels,
  },
  "sheet-head": { Phone: Scenarios.expanded, Desktop: Scenarios.expanded },
  // On a desktop's screen the queue is the column beside the page.
  "queue-row": { Phone: Scenarios.expandedQueue, Desktop: Scenarios.queueBeside },
  "queue-next-card": { Phone: Scenarios.expandedQueue, Desktop: Scenarios.queueBeside },
};

/** The elements of a piece pictured in the whole app, or nothing for one that is drawn alone. */
const inAppOf = (state: PieceState, screen: ScreenName) => {
  switch (state.piece) {
    case "Island":
      return islandOf(state, screen);
    case "SheetHead":
      return sheetHeadOf(state);
    case "QueueRow":
      return queueRowOf(state);
    case "QueueNext":
      return queueNextOf(state);
    default:
      return undefined;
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
        const scenario = IN_APP[name]?.[screen];
        const inApp = inAppOf(state, screen);
        if (scenario !== undefined && inApp !== undefined) {
          test(picture, () =>
            appLooksAs(picture, { scenario, screen, scheme, piece: { of: inApp, stage } }),
          );
          continue;
        }
        test(picture, () => {
          const { view, around, of } = portOf(state, screen);
          return pieceLooksAs(picture, { screen, scheme, stage, around, view, of });
        });
      }
    }
  });
}
