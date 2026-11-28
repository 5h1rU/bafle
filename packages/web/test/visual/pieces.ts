import { albums, artists, genres, playlists, stations, tracks } from "./catalog.ts";
import type { Box, Edge, Ground, Scheme, ScreenName, Stage } from "./frame.ts";

// THE PIECES THE APP IS BUILT FROM, AS PLAIN VALUES

// Each piece looked at alone has a name, the state it is drawn in, said in
// values a view is given (which track, whether it sounds, whether its page
// could be asked), and for each screen it is drawn on, the stage its
// picture is taken on (`frame.ts`) and the pages, light or dark. Nothing
// here names a framework: whatever draws the pieces draws these, by these
// names, and is held to the same pictures.

const id = <A extends Readonly<{ id: string }>>(of: ReadonlyArray<A>, index: number): string => {
  const each = of[index];
  if (each === undefined) {
    throw new Error(`The catalog has nothing at ${index}`);
  }
  return each.id;
};

/** What a tile shows. */
export type TileKind = "Album" | "Artist" | "Playlist" | "Genre" | "Station";

/** Whether the page a tile leads to is on its way, or could not be asked. */
export type TilePage = "Rest" | "Opening" | "Failed";

/** The list a row is drawn in: New's chart, whose rows have thumbnails, or an album's, whose rows have none. */
export type RowList = "New" | "Album";

/** A line of the island's words: it fits, or it is too long for its place and travels. */
export type Line = "Fits" | "Travels";

/** What is drawn of one piece, and in what state. */
export type PieceState =
  | Readonly<{ piece: "Tile"; kind: TileKind; id: string; page: TilePage }>
  | Readonly<{
      piece: "Row";
      list: RowList;
      trackId: string;
      /** The track the player holds, sounding: the row is marked. */
      isSounding: boolean;
      /** The track's page asked for from the row's menu, and the catalog not answering. */
      isRefused: boolean;
      /** Whether the track has anything to play. */
      hasAudio: boolean;
      /** The row's menu open, with what it offers. */
      isMenuOpen: boolean;
    }>
  | Readonly<{
      piece: "Island";
      trackId: string;
      /** What the engine last said: sounding, this many seconds in, of a track this long. */
      positionSeconds: number;
      durationSeconds: number;
      /**
       * Whether the title fits, or is a marquee at rest before its first
       * pass, and the same of the line under it, on each screen: the island
       * is wider on a desktop's.
       */
      lines: Readonly<Record<ScreenName, Readonly<{ title: Line; artist: Line }>>>;
    }>
  | Readonly<{ piece: "SheetHead"; trackId: string }>
  | Readonly<{
      piece: "QueueRow";
      trackId: string;
      /** The song's place in all that is played. */
      place: number;
    }>
  | Readonly<{ piece: "QueueNext"; trackId: string }>;

/** Where a piece is drawn on one screen: its stage, and the pages it is looked at on. */
export type PieceOn = Readonly<{ stage: Stage; schemes: ReadonlyArray<Scheme> }>;

export type PieceDrawing = Readonly<{
  state: PieceState;
  on: Readonly<Partial<Record<ScreenName, PieceOn>>>;
}>;

/** The name of the picture of a piece on a screen and a page. */
export const pictureName = (name: string, screen: ScreenName, scheme: Scheme): string =>
  `${name}-${screen.toLowerCase()}${scheme === "dark" ? "-dark" : ""}`;

/**
 * A stage, written short: where the picture's top left corner stands on the
 * screen, the picture's width and height, each element's box in it (left,
 * top, width, height), the ground, and the edges of the picture where that
 * ground ends short of the room the piece wants.
 */
const stage = (
  [x, y]: readonly [number, number],
  [width, height]: readonly [number, number],
  boxes: ReadonlyArray<readonly [number, number, number, number]>,
  ground: Ground = "--color-canvas",
  cut: ReadonlyArray<Edge> = [],
): Stage => ({
  at: { x, y },
  frame: { width, height },
  boxes: boxes.map(([x, y, boxWidth, boxHeight]): Box => ({
    x,
    y,
    width: boxWidth,
    height: boxHeight,
  })),
  ground,
  cut,
});

const LIGHT_AND_DARK: ReadonlyArray<Scheme> = ["light", "dark"];
const LIGHT: ReadonlyArray<Scheme> = ["light"];

/** A tile or a row: looked at on a phone's screen, light and dark, and on a desktop's, light. */
const onBoth = (phone: Stage, desktop: Stage): PieceDrawing["on"] => ({
  Phone: { stage: phone, schemes: LIGHT_AND_DARK },
  Desktop: { stage: desktop, schemes: LIGHT },
});

const tile = (kind: TileKind, tileId: string, page: TilePage, phone: Stage, desktop: Stage) =>
  ({
    state: { piece: "Tile", kind, id: tileId, page },
    on: onBoth(phone, desktop),
  }) satisfies PieceDrawing;

type RowState = Extract<PieceState, Readonly<{ piece: "Row" }>>;

const ROW_AT_REST: Omit<RowState, "trackId"> = {
  piece: "Row",
  list: "New",
  isSounding: false,
  isRefused: false,
  hasAudio: true,
  isMenuOpen: false,
};

const row = (
  state: Partial<RowState> & Readonly<{ trackId: string }>,
  phone: Stage,
  desktop: Stage,
) => ({ state: { ...ROW_AT_REST, ...state }, on: onBoth(phone, desktop) }) satisfies PieceDrawing;

const island = (
  trackId: string,
  lines: Readonly<Record<ScreenName, Readonly<{ title: Line; artist: Line }>>>,
  phone: Stage,
  desktop: Stage,
) =>
  ({
    state: { piece: "Island", trackId, positionSeconds: 42, durationSeconds: 214, lines },
    on: {
      Phone: { stage: phone, schemes: LIGHT_AND_DARK },
      Desktop: { stage: desktop, schemes: LIGHT_AND_DARK },
    },
  }) satisfies PieceDrawing;

// NOTE: the stages are where the app draws each piece, read off the
// document: a piece that moves on the screen, or grows, or paints further,
// fails until its stage here says so.
export const PIECES = {
  // TILES
  "tile-album-rest": tile(
    "Album",
    id(albums, 0),
    "Rest",
    stage([4, 128], [176, 228], [[16, 16, 144, 196]]),
    stage([200, 136], [192, 244], [[16, 16, 160, 212]]),
  ),
  "tile-artist-rest": tile(
    "Artist",
    id(artists, 0),
    "Rest",
    stage([4, 520], [176, 228], [[16, 16, 144, 196]]),
    stage([200, 508], [192, 244], [[16, 16, 160, 212]]),
  ),
  "tile-playlist-rest": tile(
    "Playlist",
    id(playlists, 0),
    "Rest",
    stage([4, 424], [176, 228], [[16, 16, 144, 196]]),
    stage([200, 448], [192, 244], [[16, 16, 160, 212]]),
  ),
  "tile-genre-rest": tile(
    "Genre",
    id(genres, 0),
    "Rest",
    stage([4, 84], [197, 229], [[16, 16, 165, 197]]),
    stage([200, 92], [186, 218], [[16, 16, 154, 186]]),
  ),
  "tile-station-rest": tile(
    "Station",
    id(stations, 1),
    "Rest",
    stage([168, 128], [176, 208], [[16, 16, 144, 176]]),
    stage([380, 136], [192, 224], [[16, 16, 160, 192]]),
  ),
  // NOTE: the record come out past the sleeve is in the picture. The first
  // tile of its shelf stands near the phone's left edge, and its sleeve
  // moved aside takes the room round it past that edge.
  "tile-album-opening": tile(
    "Album",
    id(albums, 0),
    "Opening",
    stage([0, 128], [220, 228], [[20, 16, 144, 196]], "--color-canvas", ["left"]),
    stage([190, 136], [246, 244], [[26, 16, 160, 212]]),
  ),
  "tile-album-failed": tile(
    "Album",
    id(albums, 0),
    "Failed",
    stage([0, 128], [234, 228], [[20, 16, 144, 196]], "--color-canvas", ["left"]),
    stage([190, 136], [262, 244], [[26, 16, 160, 212]]),
  ),

  // ROWS
  // NOTE: a row's surface and the line under it stand out of the row on
  // either side, and on a phone's screen the room round them reaches past
  // both its edges.
  "row-rest": row(
    { trackId: id(tracks, 1) },
    stage([0, 185], [390, 97], [[20, 16, 350, 65]], "--color-canvas", ["right", "left"]),
    stage([192, 193], [516, 97], [[24, 16, 468, 65]]),
  ),
  "row-album-rest": row(
    { list: "Album", trackId: id(tracks, 1) },
    stage([0, 500], [390, 86], [[22, 16.64, 346, 53]], "--color-canvas", ["right", "left"]),
    stage([236, 465], [984, 85], [[24.8, 16, 934.41, 53]]),
  ),
  "row-sounding": row(
    { trackId: id(tracks, 0), isSounding: true },
    stage([0, 120], [390, 97], [[20, 16, 350, 65]], "--color-canvas", ["right", "left"]),
    stage([192, 128], [516, 97], [[24, 16, 468, 65]]),
  ),
  "row-failed": row(
    { trackId: id(tracks, 1), isRefused: true },
    stage([0, 185], [390, 97], [[20, 16, 350, 65]], "--color-canvas", ["right", "left"]),
    stage([192, 193], [516, 97], [[24, 16, 468, 65]]),
  ),
  "row-no-audio": row(
    { trackId: id(tracks, 2), hasAudio: false },
    stage([0, 250], [390, 97], [[20, 16, 350, 65]], "--color-canvas", ["right", "left"]),
    stage([192, 258], [516, 97], [[24, 16, 468, 65]]),
  ),
  // NOTE: the first track sounds, so the menu offers to queue this one.
  // The menu is the second box, and its shadow reaches past the screen's
  // edge on a phone's.
  "row-menu-open": row(
    { trackId: id(tracks, 1), isMenuOpen: true },
    stage(
      [0, 185],
      [390, 336],
      [
        [20, 16, 350, 65],
        [138, 74, 240, 195],
      ],
      "--color-canvas",
      ["right", "left"],
    ),
    stage(
      [192, 193],
      [557, 336],
      [
        [24, 16, 468, 65],
        [260, 74, 240, 195],
      ],
    ),
  ),

  // THE PLAYER
  // NOTE: the island stands across a phone's screen, and its shadow is cut
  // at both its edges and at its foot; on a desktop's it stands near the
  // screen's foot, and its shadow is cut there.
  "island-sounding-title-fits": island(
    id(tracks, 1),
    {
      Phone: { title: "Fits", artist: "Fits" },
      Desktop: { title: "Fits", artist: "Fits" },
    },
    stage([0, 634], [390, 210], [[20, 84, 350, 44]], "--color-canvas", ["right", "bottom", "left"]),
    stage([336, 636], [776, 164], [[56, 84, 672, 69]], "--color-canvas", ["bottom"]),
  ),
  "island-sounding-title-travels": island(
    id(tracks, 6),
    {
      Phone: { title: "Travels", artist: "Travels" },
      Desktop: { title: "Travels", artist: "Fits" },
    },
    stage([0, 634], [390, 210], [[20, 84, 350, 44]], "--color-canvas", ["right", "bottom", "left"]),
    stage([336, 636], [776, 164], [[56, 84, 672, 69]], "--color-canvas", ["bottom"]),
  ),
  // NOTE: the head is as wide as the sheet, which is as wide as the screen,
  // and stands at the sheet's top, with the sheet's handle over it (put out
  // of sight).
  "sheet-head": {
    state: { piece: "SheetHead", trackId: id(tracks, 0) },
    on: {
      Phone: {
        stage: stage([0, 12], [390, 543], [[0, 0, 390, 526.5]], "--color-canvas", [
          "top",
          "right",
          "left",
        ]),
        schemes: LIGHT_AND_DARK,
      },
    },
  },

  // THE QUEUE
  // NOTE: on a phone's screen the queue is a face of the expanded player's
  // sheet; on a desktop's it is the column beside the page, on its panel,
  // and a row's room round it is cut where the panel ends.
  "queue-row": {
    state: { piece: "QueueRow", trackId: id(tracks, 3), place: 3 },
    on: {
      Phone: { stage: stage([0, 189], [390, 91], [[24, 16.19, 342, 58]]), schemes: LIGHT_AND_DARK },
      Desktop: {
        stage: stage([897, 244], [383, 86], [[22, 16.39, 339, 53]], "--color-panel", [
          "right",
          "left",
        ]),
        schemes: LIGHT_AND_DARK,
      },
    },
  },
  "queue-next-card": {
    state: { piece: "QueueNext", trackId: id(tracks, 1) },
    on: {
      Desktop: {
        stage: stage([903, 105], [371, 117], [[16, 16.89, 339, 84]], "--color-panel"),
        schemes: LIGHT_AND_DARK,
      },
    },
  },
} as const satisfies Readonly<Record<string, PieceDrawing>>;

export type PieceName = keyof typeof PIECES;
