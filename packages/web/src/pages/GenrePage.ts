import type { Genre } from "@bafle/domain/Catalog/FullGenre";
import { GenreId } from "@bafle/domain/Catalog/Genre";
import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type { TurnWay } from "../turn.ts";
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
import { type Words, wordsOf } from "../words/words.ts";

// A GENRE

// A genre's page (`/genre/:genreId`): what is played most in it, its top songs
// and shelves of its albums, its artists and its playlists. A component that
// watches its own query entry (`GenreDetail`).

const kindIn = (words: Words): DetailKind => kindOf(words, "Genre", PAGE_IDS.Genre);

/** What the page is called: the genre's name once the catalog has told it. */
export const titleOf = (words: Words, genre: DetailResult<Genre>): string =>
  detailTitleOf(kindIn(words), genre, (found) => found.name);

/** The page a row's list is on, which tells its menu from the same track's elsewhere. */
const FROM = "Genre";

const TOP_SONGS_ID = "genre-top-songs";

/** What is played most in the genre, in order: a chart, laid out as every chart is. */
const topSongsIn = (words: Words): TrackSectionOf => ({
  id: TOP_SONGS_ID,
  title: words.headings.topSongs,
  order: "Ranked",
  spread: "Columns",
});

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
const Placeholder = <M>(h: Html.H<M>, words: Words) =>
  h.div.children(
    DetailHeadPlaceholder(h, { shape: "Square", hasFacts: false }),
    h.div
      .class(PAGE_SECTIONS_CLASS)
      .children(
        TrackSectionPlaceholder(h, topSongsIn(words)),
        ShelfPlaceholder(h, words.headings.topAlbums, "Square"),
        ShelfPlaceholder(h, words.headings.topArtists, "Round"),
        ShelfPlaceholder(h, words.headings.topPlaylists, "Square"),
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
  words: Words,
  genre: Genre,
  props: GenrePageProps,
  player: PlayerReads,
) => {
  const state = tileStateOf(props.opening, props.failed);
  return h.div.children(
    DetailHead(h, {
      kind: kindIn(words),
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
        TrackSection(h, words, topSongsIn(words), {
          tracks: genre.topTracks,
          row: (row) =>
            ListRow(h, words, row, {
              from: FROM,
              presence: props.presence,
              rows: props.rows,
              player,
              tracks: genre.topTracks,
              messages: GenrePageMessage,
            }),
          onTurn: onTurnOf(TOP_SONGS_ID),
        }),
        Shelf(h, words, {
          id: "genre-top-albums",
          title: words.headings.topAlbums,
          shape: "Square",
          tiles: genre.albums.map(
            albumTile((albumId) => state(AppRoute.Album({ params: { albumId } })), props.presence),
          ),
          place: "Below",
          layout: "Row",
          onTurn: onTurnOf("genre-top-albums"),
          onLink,
        }),
        Shelf(h, words, {
          id: "genre-top-artists",
          title: words.headings.topArtists,
          shape: "Round",
          tiles: genre.artists.map(
            artistTile(
              words,
              (artistId) => state(AppRoute.Artist({ params: { artistId } })),
              props.presence,
            ),
          ),
          place: "Below",
          layout: "Row",
          onTurn: onTurnOf("genre-top-artists"),
          onLink,
        }),
        Shelf(h, words, {
          id: "genre-top-playlists",
          title: words.headings.topPlaylists,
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
      words.nothing.Genre,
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
    titleOnScreen(
      props.presence,
      titleOf(wordsOf(props.language), shownResult(queries.genre, props.refusal)),
    ),
  view: (h) => {
    const words = wordsOf(h.props.language);
    return DetailPage(
      h,
      words,
      { kind: kindIn(words), key: h.props.genreId, presence: h.props.presence },
      {
        result: shownResult(h.queries.genre, h.props.refusal),
        placeholder: () => Placeholder(h, words),
        found: (genre) => Found(h, words, genre, h.props, h.reads.player),
        onTryAgain: GenrePageMessage.ClickedTryAgain(),
      },
    );
  },
});

/** A genre's page, with the query it watches. */
export const GenrePage = GenrePageNoDeps.pipe(Component.provide(GenreDetail.layer));
