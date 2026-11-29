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
import { PlayerProviderMessage } from "../player/PlayerProvider.ts";
import type { Presence } from "../view/layout.ts";
import { QueuePlace, type TrackStatus } from "../view/track.ts";

// WHAT THE ROWS OF EVERY LIST ARE TOLD

// Every page that lists songs (New, Search, an album's, an artist's, a
// playlist's, a genre's, a station's) draws its rows the same way, from what
// the shell tells it: which row's menu is open, which page a row asked for
// is on its way, what the catalog said of each page it was asked for, and
// which row each album was last asked from; and what it reads of the player
// itself (`reads` in each page). The Foldkit app reads the same from its
// Model (`listContext` in `src/view.ts`, `rowPagesOf` in
// `src/view/trackRow.ts`). A row says what was done with it. What is the
// player's, a track to play or to queue, the page sends to the player, and
// the rest it passes on to the shell, which does something about it.

/** What a row's menu offers that leads to a page. */
export const RowPageAction = Schema.Literals(["OpenAlbum", "OpenSong"]);
export type RowPageAction = typeof RowPageAction.Type;

/** What each thing a row's menu offers to queue its track does: where in the queue it is put. */
const QUEUE_PLACES: Readonly<Record<Exclude<RowAction, RowPageAction>, QueuePlace>> = {
  PlayNext: "Next",
  AddToQueue: "Last",
};

/** What the catalog said of a page the shell asked for, when it could not show it: none such, or why it could not be asked. */
export const PageRefusal = Schema.Literals(["Missing", "CatalogUnavailable", "Unreachable"]);
export type PageRefusal = typeof PageRefusal.Type;

/** The row an album was last asked from: the page its list is on, and its track. */
export const AlbumRow = Schema.Struct({ from: Schema.String, trackId: Schema.String });
export type AlbumRow = typeof AlbumRow.Type;

/** The row whose track has just been put in the queue, and where: its control shows it for a moment. */
export const QueuedRow = Schema.Struct({
  from: Schema.String,
  trackId: Schema.String,
  place: QueuePlace,
});
export type QueuedRow = typeof QueuedRow.Type;

/** What the shell tells every list of the pages its rows lead to, and of what was just done from one. */
export const RowsOf = Schema.Struct({
  /** The id of the row's menu that is open, if one is. */
  openMenu: Schema.NullOr(Schema.String),
  /** The address of the page the listener is waiting for, if any. */
  opening: Schema.NullOr(Schema.String),
  /** What the catalog said of each page it could not show, by address. */
  refused: Schema.Record(Schema.String, PageRefusal),
  /** The row each album was last asked from, by the album's id. */
  albumRows: Schema.Record(Schema.String, AlbumRow),
  /** The row that shows, for a moment, that its track was queued, if one does. */
  queued: Schema.NullOr(QueuedRow),
});
export type RowsOf = typeof RowsOf.Type;

/** Rows that have asked for nothing, with every menu closed. */
export const ROWS_AT_REST: RowsOf = {
  openMenu: null,
  opening: null,
  refused: {},
  albumRows: {},
  queued: null,
};

/** What a list reads of the player: the track it holds, what of it a row shows, and whether another can be queued. */
export type PlayerReads = Readonly<{
  playingTrackId: string | null;
  playingStatus: TrackStatus;
  canQueue: boolean;
}>;

/** What a track's row, or its page, shows of the player. */
export const trackStatusOf = (player: PlayerReads, trackId: string): TrackStatus =>
  player.playingTrackId === trackId ? player.playingStatus : "Elsewhere";

/** The messages a page hears from its rows. */
export const ROW_MESSAGES = {
  ClickedRow: { trackId: TrackId, list: Schema.Array(TrackSummary) },
  /** A page was chosen from a row's menu: the row's song's, or its album's. */
  ChoseRowAction: { track: TrackSummary, action: RowPageAction },
  /** A row's track was put in the queue from its menu. */
  QueuedTrack: { track: TrackSummary, place: QueuePlace },
  RequestedOpenRowMenu: { menuId: Schema.String },
  RequestedCloseRowMenu: {},
} as const;

/**
 * What the player is asked, as a page sends it (`$.send`): to play a row's
 * track, with the list it is in as the queue, and to queue one.
 */
export const ROW_REQUESTS = {
  ClickedRow: ({
    trackId,
    list,
  }: {
    readonly trackId: TrackId;
    readonly list: ReadonlyArray<TrackSummary>;
  }) => PlayerProviderMessage.RequestedTrack({ trackId, list }),
  QueuedTrack: ({ track, place }: { readonly track: TrackSummary; readonly place: QueuePlace }) =>
    PlayerProviderMessage.RequestedEnqueue({ track, place }),
} as const;

/** What a page says to the shell of its rows. */
export const ROW_EVENTS = {
  /** A page was chosen from a row's menu, for the row's track. */
  ChoseRowAction: { track: TrackSummary, action: RowPageAction },
  /** A track was sent to the player's queue: its row says so for a moment. */
  QueuedTrack: { track: TrackSummary, place: QueuePlace },
  RequestedOpenRowMenu: { menuId: Schema.String },
  RequestedCloseRowMenu: {},
} as const;

/** What a page's rows say, as its own messages. */
export type RowMessages<M> = Readonly<{
  ClickedRow: (fields: { trackId: TrackId; list: ReadonlyArray<TrackSummary> }) => M;
  ChoseRowAction: (fields: { track: TrackSummary; action: RowPageAction }) => M;
  QueuedTrack: (fields: { track: TrackSummary; place: QueuePlace }) => M;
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

/** What a list tells each of its rows: the page it is on, whether that is on screen, what the shell and the player say, and what the rows say back. */
export type ListOf<M> = Readonly<{
  /** The page the list is on, which tells its rows from the same tracks' elsewhere. */
  from: string;
  presence: Presence;
  rows: RowsOf;
  player: PlayerReads;
  /** The tracks of the list, in its order: what becomes the queue when one of them is played. */
  tracks: ReadonlyArray<TrackSummary>;
  /** The artist of the album the list is, whose name the rows then leave out. */
  albumArtistId?: ArtistId | undefined;
  messages: RowMessages<M>;
}>;

/** Where a row's track was just put in the queue, while its row shows it. */
export const queuedPlaceOf = (
  { queued }: RowsOf,
  from: string,
  trackId: string,
): Option.Option<QueuePlace> =>
  queued !== null && queued.from === from && queued.trackId === trackId
    ? Option.some(queued.place)
    : Option.none();

/** What was chosen from a row's menu, as its page hears it: a page to open, or a place in the queue. */
const choiceOf = <M>(messages: RowMessages<M>, track: TrackSummary, action: RowAction): M =>
  action === "OpenAlbum" || action === "OpenSong"
    ? messages.ChoseRowAction({ track, action })
    : messages.QueuedTrack({ track, place: QUEUE_PLACES[action] });

/**
 * One row of a list, with its menu, saying what the player does with its
 * track and what the shell knows of the pages it leads to.
 */
export const ListRow = <M>(h: Html.H<M>, row: TrackRowOf, list: ListOf<M>) => {
  const { track } = row;
  const { messages } = list;
  const says: RowSays = {
    status: trackStatusOf(list.player, track.id),
    presence: list.presence,
    albumArtistId: list.albumArtistId,
    pages: rowPagesOf(track, list.from, list.rows),
    maybeQueued: queuedPlaceOf(list.rows, list.from, track.id),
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
        isPlayerHolding: list.player.canQueue,
        isOpen: list.rows.openMenu === menuId,
        onChose: (action) => choiceOf(messages, track, action),
        onRequestedOpen: messages.RequestedOpenRowMenu({ menuId }),
        onRequestedClose: messages.RequestedCloseRowMenu(),
      }),
    ],
  });
};
