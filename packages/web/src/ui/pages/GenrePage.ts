import type { Genre } from "@bafle/domain/Catalog/FullGenre";
import { GenreId } from "@bafle/domain/Catalog/Genre";
import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type { TurnWay } from "../../turn.ts";
import { ThingHeadPicture } from "../components/Artwork.ts";
import {
  DetailHead,
  DetailHeadPlaceholder,
  type DetailKind,
  DetailPage,
  type DetailResult,
  GONE,
  PAGE_SECTIONS_CLASS,
  Sections,
  detailTitleOf,
} from "../components/Page.ts";
import { ShelfPlaceholder, TrackSectionPlaceholder } from "../components/Placeholders.ts";
import { Shelf } from "../components/Shelf.ts";
import { albumTile, artistTile, playlistTile } from "../components/Tile.ts";
import { TrackSection, type TrackSectionOf } from "../components/TrackList.ts";
import { TurnRow, turningRowIdOf } from "../components/Turning.ts";
import { PlayerProvider } from "../player/PlayerProvider.ts";
import { GenreDetail } from "../queries/GenreDetail.ts";
import { AppRoute } from "../routes.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import {
  DETAIL_EVENTS,
  DETAIL_MESSAGES,
  DETAIL_PROPS,
  TILE_PROPS,
  askedUnlessRefusedAt,
  titleOnScreen,
} from "./detail.ts";
import { ListRow, type PlayerReads, ROW_REQUESTS } from "./rows.ts";
import { shownResult, tileStateOf } from "./section.ts";

// A GENRE

// A genre's page (`/genre/:genreId`): what is played most in it, its top
// songs and shelves of its albums, its artists and its playlists. The
// Foldkit app's (`src/page/genre.ts`), as a component that watches its own
// query entry (`GenreDetail`).

const KIND: DetailKind = {
  pageId: PAGE_IDS.Genre,
  name: "Genre",
  notAvailable: "This genre is not available",
  gone: GONE,
};

/** What the page is called: the genre's name once the catalog has told it. */
export const titleOf = (genre: DetailResult<Genre>): string =>
  detailTitleOf(KIND, genre, (found) => found.name);

const TOP_ALBUMS = "Top albums";
const TOP_ARTISTS = "Top artists";
const TOP_PLAYLISTS = "Top playlists";

/** The page a row's list is on, which tells its menu from the same track's elsewhere. */
const FROM = "Genre";

/** What is played most in the genre, in order: a chart, laid out as every chart is. */
const TOP_SONGS: TrackSectionOf = {
  id: "genre-top-songs",
  title: "Top songs",
  order: "Ranked",
  spread: "Columns",
};

const GenrePageProps = Schema.Struct({ genreId: GenreId, ...DETAIL_PROPS, ...TILE_PROPS });
type GenrePageProps = typeof GenrePageProps.Type;

const GenrePageMessage = UiSchema.TaggedEnum(DETAIL_MESSAGES);
type GenrePageMessage = typeof GenrePageMessage.Type;

export const GenrePageEvents = UiSchema.TaggedEnum(DETAIL_EVENTS);

/**
 * The page before the catalog has answered: a block for the picture beside
 * a line for the name, then rows and tiles under the titles of the list and
 * the shelves, which never depend on the catalog.
 */
const Placeholder = <M>(h: Html.H<M>) =>
  h.div.children(
    DetailHeadPlaceholder(h, { shape: "Square", hasFacts: false }),
    h.div
      .class(PAGE_SECTIONS_CLASS)
      .children(
        TrackSectionPlaceholder(h, TOP_SONGS),
        ShelfPlaceholder(h, TOP_ALBUMS, "Square"),
        ShelfPlaceholder(h, TOP_ARTISTS, "Round"),
        ShelfPlaceholder(h, TOP_PLAYLISTS, "Square"),
      ),
  );

const onTurnOf =
  (id: string) =>
  (way: TurnWay): GenrePageMessage =>
    GenrePageMessage.ClickedTurnRow({ rowId: turningRowIdOf(id), way });

const onLink = (route: AppRoute): GenrePageMessage => GenrePageMessage.ClickedLink({ route });

/**
 * The genre, and what is played most in it: its songs in order, numbered,
 * then its albums, its artists and its playlists, each on a shelf. Each row
 * plays, and those songs are then the queue; each tile leads to the page of
 * what it shows. A kind with nothing popular has no shelf.
 */
const Found = (
  h: Html.H<GenrePageMessage>,
  genre: Genre,
  props: GenrePageProps,
  player: PlayerReads,
) => {
  const state = tileStateOf(props.opening, props.failed);
  return h.div.children(
    DetailHead(h, {
      kind: KIND,
      picture: ThingHeadPicture(h, {
        kind: "Genre",
        id: genre.id,
        presence: props.presence,
        maybeArtwork: Option.fromNullishOr(genre.picture),
      }),
      title: genre.name,
    }),
    Sections(
      h,
      [
        TrackSection(h, TOP_SONGS, {
          tracks: genre.topTracks,
          row: (row) =>
            ListRow(h, row, {
              from: FROM,
              presence: props.presence,
              rows: props.rows,
              player,
              tracks: genre.topTracks,
              messages: GenrePageMessage,
            }),
          onTurn: onTurnOf(TOP_SONGS.id),
        }),
        Shelf(h, {
          id: "genre-top-albums",
          title: TOP_ALBUMS,
          shape: "Square",
          tiles: genre.albums.map(
            albumTile((albumId) => state(AppRoute.Album({ params: { albumId } })), props.presence),
          ),
          place: "Below",
          layout: "Row",
          onTurn: onTurnOf("genre-top-albums"),
          onLink,
        }),
        Shelf(h, {
          id: "genre-top-artists",
          title: TOP_ARTISTS,
          shape: "Round",
          tiles: genre.artists.map(
            artistTile(
              (artistId) => state(AppRoute.Artist({ params: { artistId } })),
              props.presence,
            ),
          ),
          place: "Below",
          layout: "Row",
          onTurn: onTurnOf("genre-top-artists"),
          onLink,
        }),
        Shelf(h, {
          id: "genre-top-playlists",
          title: TOP_PLAYLISTS,
          shape: "Square",
          tiles: genre.playlists.map(
            playlistTile(
              (playlistId) => state(AppRoute.Playlist({ params: { playlistId } })),
              props.presence,
            ),
          ),
          place: "Below",
          layout: "Row",
          onTurn: onTurnOf("genre-top-playlists"),
          onLink,
        }),
      ],
      "The catalog lists nothing popular in this genre right now.",
    ),
  );
};

/**
 * The page is a list and shelves, so it is kept behind a page reached from
 * it, as a section is: `presence` says whether it is on screen.
 */
export const GenrePageNoDeps = Html.component({
  name: "GenrePage",
  props: GenrePageProps,
  model: Schema.Struct({}),
  message: GenrePageMessage,
  events: GenrePageEvents,
  reads: { player: PlayerProvider },
  queries: {
    genre: {
      query: GenreDetail,
      args: ({ props }) => askedUnlessRefusedAt(props.refusal, { genreId: props.genreId }),
    },
  },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    GenrePageMessage.match(message, {
      ClickedLink: ({ route }) => $.emit(GenrePageEvents.RequestedPage({ route })),
      ClickedTryAgain: () => $.emit(GenrePageEvents.RequestedTryAgain()),
      ClickedTurnRow: ({ rowId, way }) => $.run(TurnRow.make({ rowId, way })),
      ClickedRow: (pressed) => $.send(PlayerProvider, ROW_REQUESTS.ClickedRow(pressed)),
      ChoseRowAction: ({ track, action }) =>
        $.emit(GenrePageEvents.ChoseRowAction({ track, action })),
      QueuedTrack: (queued) =>
        $.send(PlayerProvider, ROW_REQUESTS.QueuedTrack(queued)).emit(
          GenrePageEvents.QueuedTrack(queued),
        ),
      RequestedOpenRowMenu: ({ menuId }) =>
        $.emit(GenrePageEvents.RequestedOpenRowMenu({ menuId })),
      RequestedCloseRowMenu: () => $.emit(GenrePageEvents.RequestedCloseRowMenu()),
    }),
  head: ({ props, queries }) =>
    titleOnScreen(props.presence, titleOf(shownResult(queries.genre, props.refusal))),
  view: (h) =>
    DetailPage(
      h,
      { kind: KIND, key: h.props.genreId, presence: h.props.presence },
      {
        result: shownResult(h.queries.genre, h.props.refusal),
        placeholder: () => Placeholder(h),
        found: (genre) => Found(h, genre, h.props, h.reads.player),
        onTryAgain: GenrePageMessage.ClickedTryAgain(),
      },
    ),
});

/** A genre's page, with the query it watches. */
export const GenrePage = GenrePageNoDeps.pipe(Component.provide(GenreDetail.layer));
