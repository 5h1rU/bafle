import { ArtistId } from "@bafle/domain/Catalog/Artist";
import type { Artist } from "@bafle/domain/Catalog/FullArtist";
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
  PAGE_SECTIONS_CLASS,
  Sections,
  detailTitleOf,
} from "../components/Page.ts";
import { ShelfPlaceholder, TrackSectionPlaceholder } from "../components/Placeholders.ts";
import { Shelf } from "../components/Shelf.ts";
import { albumTile } from "../components/Tile.ts";
import { TrackSection, type TrackSectionOf } from "../components/TrackList.ts";
import { TurnRow, turningRowIdOf } from "../components/Turning.ts";
import { PlayerProvider } from "../player/PlayerProvider.ts";
import { ArtistDetail } from "../queries/ArtistDetail.ts";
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

// AN ARTIST

// An artist's page (`/artist/:artistId`): their picture and name, their most
// played songs and a shelf of their albums. The Foldkit app's
// (`src/page/artist.ts`), as a component that watches its own query entry
// (`ArtistDetail`).

const KIND: DetailKind = {
  pageId: PAGE_IDS.Artist,
  name: "Artist",
  notAvailable: "This artist is not available",
  gone: "The catalog no longer has them, or the link to them is wrong.",
};

/** What the page is called: the artist's name once the catalog has told it. */
export const titleOf = (artist: DetailResult<Artist>): string =>
  detailTitleOf(KIND, artist, (found) => found.name);

const ALBUMS = "Albums";

/** The page a row's list is on, which tells its menu from the same track's elsewhere. */
const FROM = "Artist";

/** Their most played songs, in order: a chart, laid out as every chart is. */
const TOP_SONGS: TrackSectionOf = {
  id: "artist-top-songs",
  title: "Top songs",
  order: "Ranked",
  spread: "Columns",
};

const ArtistPageProps = Schema.Struct({ artistId: ArtistId, ...DETAIL_PROPS, ...TILE_PROPS });
type ArtistPageProps = typeof ArtistPageProps.Type;

const ArtistPageMessage = UiSchema.TaggedEnum(DETAIL_MESSAGES);
type ArtistPageMessage = typeof ArtistPageMessage.Type;

export const ArtistPageEvents = UiSchema.TaggedEnum(DETAIL_EVENTS);

/**
 * The page before the catalog has answered: a round block for the picture
 * beside a line for the name, then rows and tiles under the titles of the
 * list and the shelf, which never depend on the catalog.
 */
const Placeholder = <M>(h: Html.H<M>) =>
  h.div.children(
    DetailHeadPlaceholder(h, { shape: "Round", hasFacts: false }),
    h.div
      .class(PAGE_SECTIONS_CLASS)
      .children(TrackSectionPlaceholder(h, TOP_SONGS), ShelfPlaceholder(h, ALBUMS, "Square")),
  );

const onTurnOf =
  (id: string) =>
  (way: TurnWay): ArtistPageMessage =>
    ArtistPageMessage.ClickedTurnRow({ rowId: turningRowIdOf(id), way });

/**
 * The artist, their most played songs in order, numbered, and their albums
 * on a shelf. Each row plays, and those songs are then the queue; each tile
 * leads to its album's page.
 */
const Found = (
  h: Html.H<ArtistPageMessage>,
  artist: Artist,
  props: ArtistPageProps,
  player: PlayerReads,
) => {
  const state = tileStateOf(props.opening, props.failed);
  return h.div.children(
    DetailHead(h, {
      kind: KIND,
      picture: ThingHeadPicture(h, {
        kind: "Artist",
        id: artist.id,
        presence: props.presence,
        maybeArtwork: Option.fromNullishOr(artist.picture),
      }),
      title: artist.name,
    }),
    Sections(
      h,
      [
        TrackSection(h, TOP_SONGS, {
          tracks: artist.topTracks,
          row: (row) =>
            ListRow(h, row, {
              from: FROM,
              presence: props.presence,
              rows: props.rows,
              player,
              tracks: artist.topTracks,
              messages: ArtistPageMessage,
            }),
          onTurn: onTurnOf(TOP_SONGS.id),
        }),
        Shelf(h, {
          id: "artist-albums",
          title: ALBUMS,
          shape: "Square",
          tiles: artist.albums.map(
            albumTile((albumId) => state(AppRoute.Album({ params: { albumId } })), props.presence),
          ),
          place: "Below",
          layout: "Row",
          onTurn: onTurnOf("artist-albums"),
          onLink: (route) => ArtistPageMessage.ClickedLink({ route }),
        }),
      ],
      "The catalog lists no songs or albums for this artist.",
    ),
  );
};

/**
 * The page is a list and a shelf, so it is kept behind a page reached from
 * it, as a section is: `presence` says whether it is on screen.
 */
export const ArtistPageNoDeps = Html.component({
  name: "ArtistPage",
  props: ArtistPageProps,
  model: Schema.Struct({}),
  message: ArtistPageMessage,
  events: ArtistPageEvents,
  reads: { player: PlayerProvider },
  queries: {
    artist: {
      query: ArtistDetail,
      args: ({ props }) => askedUnlessRefusedAt(props.refusal, { artistId: props.artistId }),
    },
  },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    ArtistPageMessage.match(message, {
      ClickedLink: ({ route }) => $.emit(ArtistPageEvents.RequestedPage({ route })),
      ClickedTryAgain: () => $.emit(ArtistPageEvents.RequestedTryAgain()),
      ClickedTurnRow: ({ rowId, way }) => $.run(TurnRow.make({ rowId, way })),
      ClickedRow: (pressed) => $.send(PlayerProvider, ROW_REQUESTS.ClickedRow(pressed)),
      ChoseRowAction: ({ track, action }) =>
        $.emit(ArtistPageEvents.ChoseRowAction({ track, action })),
      QueuedTrack: (queued) =>
        $.send(PlayerProvider, ROW_REQUESTS.QueuedTrack(queued)).emit(
          ArtistPageEvents.QueuedTrack(queued),
        ),
      RequestedOpenRowMenu: ({ menuId }) =>
        $.emit(ArtistPageEvents.RequestedOpenRowMenu({ menuId })),
      RequestedCloseRowMenu: () => $.emit(ArtistPageEvents.RequestedCloseRowMenu()),
    }),
  head: ({ props, queries }) =>
    titleOnScreen(props.presence, titleOf(shownResult(queries.artist, props.refusal))),
  view: (h) =>
    DetailPage(
      h,
      { kind: KIND, key: h.props.artistId, presence: h.props.presence },
      {
        result: shownResult(h.queries.artist, h.props.refusal),
        placeholder: () => Placeholder(h),
        found: (artist) => Found(h, artist, h.props, h.reads.player),
        onTryAgain: ArtistPageMessage.ClickedTryAgain(),
      },
    ),
});

/** An artist's page, with the query it watches. */
export const ArtistPage = ArtistPageNoDeps.pipe(Component.provide(ArtistDetail.layer));
