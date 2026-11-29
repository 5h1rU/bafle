import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import type { ArtistId } from "@bafle/domain/Catalog/Artist";
import { TrackId, TrackSummary } from "@bafle/domain/Catalog/Track";
import type { Html } from "@effect/ui/html";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Unreachable } from "../catalog/CatalogError.ts";
import { type RowAction, RowMenu, rowMenuId } from "../components/RowMenu.ts";
import {
  OPENABLE,
  type RowPage,
  type RowPages,
  type RowSays,
  TrackRow,
  type TrackRowOf,
} from "../components/TrackRow.ts";
import { AppRoute, addressOf } from "../routes.ts";
import type { Presence } from "../view/layout.ts";

// WHAT THE ROWS OF EVERY LIST ARE TOLD

// Every page that lists songs (New, Search, an album's, an artist's, a
// playlist's, a genre's, a station's) draws its rows the same way, from what
// the shell tells it: which row's menu is open, which page a row asked for
// is on its way, what the catalog said of each page it was asked for, and
// which row each album was last asked from. The Foldkit app reads the same
// from its Model (`listContext` in `src/view.ts`, `rowPagesOf` in
// `src/view/trackRow.ts`). A row says what was done with it, and the page
// passes that on to the shell, which does something about it.

export const RowActionSchema = Schema.Literals(["PlayNext", "AddToQueue", "OpenAlbum", "OpenSong"]);

/** What the catalog said of a page the shell asked for, when it could not show it: none such, or why it could not be asked. */
export const PageRefusal = Schema.Literals(["Missing", "CatalogUnavailable", "Unreachable"]);
export type PageRefusal = typeof PageRefusal.Type;

/** The row an album was last asked from: the page its list is on, and its track. */
export const AlbumRow = Schema.Struct({ from: Schema.String, trackId: Schema.String });
export type AlbumRow = typeof AlbumRow.Type;

/** What the shell tells every list of the pages its rows lead to. */
export const RowsOf = Schema.Struct({
  /** The id of the row's menu that is open, if one is. */
  openMenu: Schema.NullOr(Schema.String),
  /** The address of the page the listener is waiting for, if any. */
  opening: Schema.NullOr(Schema.String),
  /** What the catalog said of each page it could not show, by address. */
  refused: Schema.Record(Schema.String, PageRefusal),
  /** The row each album was last asked from, by the album's id. */
  albumRows: Schema.Record(Schema.String, AlbumRow),
});
export type RowsOf = typeof RowsOf.Type;

/** Rows that have asked for nothing, with every menu closed. */
export const ROWS_AT_REST: RowsOf = { openMenu: null, opening: null, refused: {}, albumRows: {} };

/** The messages a page hears from its rows. */
export const ROW_MESSAGES = {
  ClickedRow: { trackId: TrackId, list: Schema.Array(TrackSummary) },
  ChoseRowAction: { track: TrackSummary, action: RowActionSchema },
  RequestedOpenRowMenu: { menuId: Schema.String },
  RequestedCloseRowMenu: {},
} as const;

/** What a page says to the shell of its rows. */
export const ROW_EVENTS = {
  /** A row was pressed: its track is to play, and the list it is in to be the queue. */
  RequestedPlay: { trackId: TrackId, list: Schema.Array(TrackSummary) },
  /** Something was chosen from a row's menu, for the row's track. */
  ChoseRowAction: { track: TrackSummary, action: RowActionSchema },
  RequestedOpenRowMenu: { menuId: Schema.String },
  RequestedCloseRowMenu: {},
} as const;

/** What a page's rows say, as its own messages. */
export type RowMessages<M> = Readonly<{
  ClickedRow: (fields: { trackId: TrackId; list: ReadonlyArray<TrackSummary> }) => M;
  ChoseRowAction: (fields: { track: TrackSummary; action: RowAction }) => M;
  RequestedOpenRowMenu: (fields: { menuId: string }) => M;
  RequestedCloseRowMenu: () => M;
}>;

const errorOf = (refusal: "CatalogUnavailable" | "Unreachable") =>
  refusal === "Unreachable" ? new Unreachable() : new CatalogUnavailable();

/** What a row has to say of one page it leads to: on its way, failed, not to be had, or nothing. */
const rowPageOf = (rows: RowsOf, route: AppRoute): RowPage => {
  const address = addressOf(route);
  if (address === rows.opening) return { _tag: "Opening" };
  const refusal = rows.refused[address];
  if (refusal === undefined) return OPENABLE;
  return refusal === "Missing"
    ? { _tag: "NotAvailable" }
    : { _tag: "Failed", error: errorOf(refusal) };
};

/**
 * What a row has to say of its track's page and its album's. What is said
 * of the album is said by the row it was last asked from alone; that the
 * catalog does not have the album is true of every row, and the others stop
 * offering it. On the album's own page there is no album to go to.
 */
export const rowPagesOf = (track: TrackSummary, from: string, rows: RowsOf): RowPages => {
  const album = AppRoute.Album({ params: { albumId: track.album.id } });
  const asked = rows.albumRows[track.album.id];
  const isAsked = asked !== undefined && asked.from === from && asked.trackId === track.id;
  return {
    song: rowPageOf(rows, AppRoute.Track({ params: { trackId: track.id } })),
    album: isAsked ? rowPageOf(rows, album) : OPENABLE,
    isAlbumOffered: from !== "Album" && (isAsked || rows.refused[addressOf(album)] !== "Missing"),
  };
};

/** What a list tells each of its rows: the page it is on, whether that is on screen, what the shell says, and what the rows say back. */
export type ListOf<M> = Readonly<{
  /** The page the list is on, which tells its rows from the same tracks' elsewhere. */
  from: string;
  presence: Presence;
  rows: RowsOf;
  /** The tracks of the list, in its order: what becomes the queue when one of them is played. */
  tracks: ReadonlyArray<TrackSummary>;
  /** The artist of the album the list is, whose name the rows then leave out. */
  albumArtistId?: ArtistId | undefined;
  messages: RowMessages<M>;
}>;

/** One row of a list, with its menu, saying what the shell knows of the pages it leads to. */
export const ListRow = <M>(h: Html.H<M>, row: TrackRowOf, list: ListOf<M>) => {
  const { track } = row;
  const { messages } = list;
  const says: RowSays = {
    // NOTE: the player comes in step 15 of the move: until then nothing is
    // playing, and no row is the player's.
    status: "Elsewhere",
    presence: list.presence,
    albumArtistId: list.albumArtistId,
    pages: rowPagesOf(track, list.from, list.rows),
    maybeQueued: Option.none(),
  };
  const menuId = rowMenuId(list.from, track.id);
  return TrackRow(h, {
    row,
    says,
    onPlay: messages.ClickedRow({ trackId: track.id, list: list.tracks }),
    menuControl: [
      RowMenu(h, {
        track,
        says,
        from: list.from,
        isPlayerHolding: false,
        isOpen: list.rows.openMenu === menuId,
        onChose: (action) => messages.ChoseRowAction({ track, action }),
        onRequestedOpen: messages.RequestedOpenRowMenu({ menuId }),
        onRequestedClose: messages.RequestedCloseRowMenu(),
      }),
    ],
  });
};
