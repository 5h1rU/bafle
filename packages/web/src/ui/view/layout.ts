import * as Schema from "effect/Schema";

// What the pieces of the app say of where they stand and what they show,
// shared by the views that draw them.
//
// NOTE: the Foldkit app's own (`TileKind`, `TILE_ATTRIBUTES` and `Presence`
// in `src/view/layout.ts`), written again with the same values: that module
// is a Foldkit view module, replaced when the pages are ported.

/** The kinds of thing that have a tile, and a page of their own that the tile leads to. */
export type TileKind = "Album" | "Artist" | "Playlist" | "Genre" | "Station";

/**
 * The data attribute that marks a tile with what it shows, so the focus can
 * be given back to it.
 */
// NOTE: a kind of tile has an attribute of its own because the catalog's ids
// are only told apart within a kind: Search shelves artists, albums and
// playlists on one page, and an artist can have the id an album has.
export const TILE_ATTRIBUTES: Readonly<Record<TileKind, string>> = {
  Album: "album-tile",
  Artist: "artist-tile",
  Playlist: "playlist-tile",
  Genre: "genre-tile",
  Station: "station-tile",
};

/**
 * Whether a page is the one on screen, or kept behind it. A kept page stays
 * in the document, laid out and scrolled as the listener left it, so that
 * coming back to it rebuilds nothing: it is only hidden. `Uncovered` is a
 * kept page that is seen all the same: the one behind the expanded player,
 * while the player's sheet is on its way off the screen. It is drawn as it
 * was left, and is not yet a page to act on.
 */
export const Presence = Schema.Literals(["OnScreen", "Uncovered", "Kept"]);
export type Presence = typeof Presence.Type;

/**
 * The data attribute that marks a row's last control with the track of its
 * row, so the focus can be given back to it.
 */
export const TRACK_ROW_ATTRIBUTE = "track-row";

/** The heading of a section of a page: a shelf's title, or a list's. */
export const SECTION_HEADING_CLASS = "text-xl font-semibold tracking-tight";
