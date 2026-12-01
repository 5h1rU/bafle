import type { Playlist } from "@bafle/domain/Catalog/FullPlaylist";
import { PlaylistId } from "@bafle/domain/Catalog/Playlist";
import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { ThingHeadPicture } from "../components/Artwork.ts";
import {
  DetailHead,
  DetailHeadPlaceholder,
  type DetailKind,
  DetailPage,
  type DetailResult,
  PAGE_SECTIONS_CLASS,
  Sections,
  detailTitleOf,
  kindOf,
} from "../components/Page.ts";
import { TrackSectionPlaceholder } from "../components/Placeholders.ts";
import { TrackSection, type TrackSectionOf } from "../components/TrackList.ts";
import { TurnRow, turningRowIdOf } from "../components/Turning.ts";
import { PlayerProvider } from "../player/PlayerProvider.ts";
import { PlaylistDetail } from "../queries/PlaylistDetail.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import {
  DETAIL_EVENTS,
  DETAIL_MESSAGES,
  DETAIL_PROPS,
  askedUnlessRefusedAt,
  titleOnScreen,
} from "./detail.ts";
import { ListRow, type PlayerReads, ROW_REQUESTS } from "./rows.ts";
import { shownResult } from "./section.ts";
import { type Words, wordsOf } from "../words/words.ts";

// A PLAYLIST

// A playlist's page (`/playlist/:playlistId`): its picture, its title, who put
// it together and how many songs it has, over its songs in its own order. A
// component that watches its own query entry (`PlaylistDetail`).

const kindIn = (words: Words): DetailKind => kindOf(words, "Playlist", PAGE_IDS.Playlist);

/** What the page is called: the playlist's title once the catalog has told it. */
export const titleOf = (words: Words, playlist: DetailResult<Playlist>): string =>
  detailTitleOf(kindIn(words), playlist, (found) => found.title);

/** The page a row's list is on, which tells its menu from the same track's elsewhere. */
const FROM = "Playlist";

const SONGS_ID = "playlist-songs";

/** Its songs, in its own order: they are what the page is. */
const songsIn = (words: Words): TrackSectionOf => ({
  id: SONGS_ID,
  title: words.headings.songs,
  order: "Unranked",
  spread: "Single",
});

const PlaylistPageProps = Schema.Struct({ playlistId: PlaylistId, ...DETAIL_PROPS });
type PlaylistPageProps = typeof PlaylistPageProps.Type;

const PlaylistPageMessage = UiSchema.TaggedEnum(DETAIL_MESSAGES);
type PlaylistPageMessage = typeof PlaylistPageMessage.Type;

export const PlaylistPageEvents = UiSchema.TaggedEnum(DETAIL_EVENTS);

/**
 * The page before the catalog has answered: a block for the picture beside
 * lines for the title, the curator and the song count, then rows under the
 * list's title, which never depends on the catalog.
 */
const Placeholder = <M>(h: Html.H<M>, words: Words) =>
  h.div.children(
    DetailHeadPlaceholder(h, { shape: "Square", hasFacts: true }),
    h.div.class(PAGE_SECTIONS_CLASS).children(TrackSectionPlaceholder(h, songsIn(words))),
  );

/**
 * The playlist, and its songs in the playlist's order. Each row plays, and
 * the playlist is then the queue.
 */
const Found = (
  h: Html.H<PlaylistPageMessage>,
  words: Words,
  playlist: Playlist,
  props: PlaylistPageProps,
  player: PlayerReads,
) =>
  h.div.children(
    DetailHead(h, {
      kind: kindIn(words),
      picture: ThingHeadPicture(h, {
        kind: "Playlist",
        id: playlist.id,
        presence: props.presence,
        maybeArtwork: Option.fromNullishOr(playlist.picture),
      }),
      title: playlist.title,
      facts: { whose: playlist.curator, count: words.songCount(playlist.tracks.length) },
    }),
    Sections(
      h,
      [
        TrackSection(h, words, songsIn(words), {
          tracks: playlist.tracks,
          row: (row) =>
            ListRow(h, words, row, {
              from: FROM,
              presence: props.presence,
              rows: props.rows,
              player,
              tracks: playlist.tracks,
              messages: PlaylistPageMessage,
            }),
          onTurn: (way) =>
            PlaylistPageMessage.ClickedTurnRow({ rowId: turningRowIdOf(SONGS_ID), way }),
        }),
      ],
      words.nothing.Playlist,
    ),
  );

/**
 * The page is a list, so it is kept behind a page reached from it, as a
 * section is: `presence` says whether it is on screen.
 */
export const PlaylistPageNoDeps = Html.component({
  name: "PlaylistPage",
  props: PlaylistPageProps,
  model: Schema.Struct({}),
  message: PlaylistPageMessage,
  events: PlaylistPageEvents,
  reads: { player: PlayerProvider },
  queries: {
    playlist: {
      query: PlaylistDetail,
      args: ({ props }) => askedUnlessRefusedAt(props.refusal, { playlistId: props.playlistId }),
    },
  },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    PlaylistPageMessage.match(message, {
      ClickedLink: ({ route }) => $.emit(PlaylistPageEvents.RequestedPage({ route })),
      ClickedTryAgain: () => $.emit(PlaylistPageEvents.RequestedTryAgain()),
      ClickedTurnRow: ({ rowId, way }) => $.run(TurnRow.make({ rowId, way })),
      ClickedRow: (pressed) => $.send(PlayerProvider, ROW_REQUESTS.ClickedRow(pressed)),
      ChoseRowAction: ({ track, action }) =>
        $.emit(PlaylistPageEvents.ChoseRowAction({ track, action })),
      QueuedTrack: (queued) =>
        $.send(PlayerProvider, ROW_REQUESTS.QueuedTrack(queued)).emit(
          PlaylistPageEvents.QueuedTrack(queued),
        ),
      RequestedOpenRowMenu: ({ menuId }) =>
        $.emit(PlaylistPageEvents.RequestedOpenRowMenu({ menuId })),
      RequestedCloseRowMenu: () => $.emit(PlaylistPageEvents.RequestedCloseRowMenu()),
    }),
  head: ({ props, queries }) =>
    titleOnScreen(
      props.presence,
      titleOf(wordsOf(props.language), shownResult(queries.playlist, props.refusal)),
    ),
  view: (h) => {
    const words = wordsOf(h.props.language);
    return DetailPage(
      h,
      words,
      { kind: kindIn(words), key: h.props.playlistId, presence: h.props.presence },
      {
        result: shownResult(h.queries.playlist, h.props.refusal),
        placeholder: () => Placeholder(h, words),
        found: (playlist) => Found(h, words, playlist, h.props, h.reads.player),
        onTryAgain: PlaylistPageMessage.ClickedTryAgain(),
      },
    );
  },
});

/** A playlist's page, with the query it watches. */
export const PlaylistPage = PlaylistPageNoDeps.pipe(Component.provide(PlaylistDetail.layer));
