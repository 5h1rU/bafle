import { AlbumId } from "@bafle/domain/Catalog/Album";
import type { Album } from "@bafle/domain/Catalog/FullAlbum";
import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  AlbumCover,
  Artwork,
  VEIL_CLASS,
  albumHeadFlight,
  flightOf,
} from "../components/Artwork.ts";
import {
  type DetailKind,
  DetailPage,
  type DetailResult,
  detailTitleOf,
  kindOf,
  pageTitleIdOf,
} from "../components/Page.ts";
import { TrackListPlaceholder } from "../components/Placeholders.ts";
import { TrackList, type TrackListOf } from "../components/TrackList.ts";
import { ExplicitMarker } from "../components/TrackRow.ts";
import { TurnRow, turningRowIdOf } from "../components/Turning.ts";
import { PlayerProvider } from "../player/PlayerProvider.ts";
import { AlbumDetail } from "../queries/AlbumDetail.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import { SECTION_HEADING_CLASS } from "../view/layout.ts";
import {
  DETAIL_EVENTS,
  DETAIL_MESSAGES,
  DETAIL_PROPS,
  askedUnlessRefusedAt,
  holdsFound,
  showsPlaceholders,
  titleOnScreen,
} from "./detail.ts";
import { ListRow, type PlayerReads, ROW_REQUESTS } from "./rows.ts";
import { shownResult } from "./section.ts";
import { type Words, wordsOf } from "../words/words.ts";

// AN ALBUM

// An album's page (`/album/:albumId`): its cover from edge to edge under its
// words, which draws back to a bar as the page is scrolled, and its songs. A
// component that watches its own query entry (`AlbumDetail`). The head's way
// to the bar is the style sheet's, by the scroll (`page/album.css`), and finds
// the pieces by the classes that say nothing of their look (`album-hero`,
// `album-caption`, `album-toolbar`, `album-compact`, `album-detail`).

const kindIn = (words: Words): DetailKind => kindOf(words, "Album", PAGE_IDS.Album);

/** What the page is called: the album's title once the catalog has told it. */
export const titleOf = (words: Words, album: DetailResult<Album>): string =>
  detailTitleOf(kindIn(words), album, (found) => found.title);

/** The page a row's list is on, which tells its menu from the same track's elsewhere. */
const FROM = "Album";

/**
 * The album's songs, in the album's order. They have one cover between them,
 * the one at the page's head, so a row leads with its number.
 */
const SONGS_LIST: TrackListOf = {
  labelledBy: "album-songs",
  order: "Ranked",
  spread: "Single",
  lead: "Number",
};

/**
 * The head: the cover from edge to edge, with the album's words over its
 * foot.
 */
// NOTE: over every scroll timeline the head is under the bar from the start,
// and the bar is clear until the head has drawn back to it. Without them the
// cover slides over the bar and uncovers it as it leaves.
//
// What the head stands on, found, is the night the veil ends in, in both
// themes: the cover draws back over it as the page is scrolled, and the white
// words stand on it. Waiting, it is the panel, with nothing to draw back.
// `album-hero` is what the style sheet follows the scroll by and draws back
// to the bar (album.css), and it is the found head's alone. That sheet turns
// the head's ground from the night to the bar's colour along the way, by an
// animation that holds its first frame before the scroll starts it: on the
// head that waits, it put the night over the panel for as long as the page
// waited, wherever motion was allowed.
const HERO_CLASSES = {
  Found: `relative isolate grid min-h-[clamp(19rem,103.5vw,35rem)] items-end overflow-hidden md:min-h-[clamp(20rem,46svh,34rem)] not-scroll-timelines:z-3 album-hero bg-night text-on-night catalog-art ${VEIL_CLASS}`,
  Waiting:
    "relative isolate grid min-h-[clamp(19rem,103.5vw,35rem)] items-end overflow-hidden md:min-h-[clamp(20rem,46svh,34rem)] not-scroll-timelines:z-3 bg-panel text-on-night",
} as const;

// NOTE: the words stand over the foot of the cover, clear of the bar the
// head draws back to. `album-caption` is what the style sheet moves as the
// page is scrolled (album.css).
const CAPTION_CLASS =
  "album-caption z-1 px-album-gutter pt-[calc(var(--spacing-album-bar)+1.5rem)] pb-6 wrap-anywhere md:pb-8";

const HEAD_TITLE_CLASS =
  "max-w-[26ch] text-[clamp(2.65rem,14.4vw,4.75rem)]/[1.02] font-bold tracking-[-0.059em] text-balance";

/**
 * The bar the head draws back to: as high as a bar of the system's, over the
 * top of the page, with a ground and a line of its own (`before:`) that the
 * style sheet brings in when the head has arrived.
 */
// NOTE: no inset for the top of the screen is added. The page is drawn under
// the screen's top already, in a browser and installed alike, and a browser
// that draws its own bar over the page can report that inset to a page that
// is not under it: the bar was then twice its height.
const BAR_CLASS =
  "album-toolbar pointer-events-none sticky top-0 z-3 -mb-album-bar flex h-album-bar items-center gap-3 px-album-gutter before:absolute before:inset-0 before:-z-1 before:border-b before:border-line before:bg-panel not-scroll-timelines:z-2";

/** What the bar says: the cover as a thumbnail that leaves it a little room above and below, at its near end, and the album's name. */
const BAR_WORDS_CLASS =
  "album-compact flex min-w-0 items-center gap-2.5 *:first:w-8 *:first:flex-none";

/**
 * The songs' place on the page.
 */
// NOTE: every album's songs are at least as tall as what the screen has left
// under the bar and over the room at the page's foot, however few they are.
// The head draws back to the bar by the scroll, and a page too short to be
// scrolled that far would be left with its head part of the way there for
// good: its cover on its way to the bar, and the bar's title half come.
//
// That is as far as a short album scrolls, and no further: its first song
// comes to rest right under the bar. The room at the page's foot
// (`--page-foot`, `PageBox`) is the page's own and comes after the songs, so
// it is taken off here. Left in, an album was scrolled that much past its
// head's end: a short one had a screen's worth of nothing under its last
// song, and one of a single song went up under the bar and out of sight.
//
// One pixel more than that: the head's height is a share of the screen's
// width and seldom a whole number of pixels, a page scrolls by whole ones,
// and the bar takes over only at the very end of the way
// (`album-bar-takes-over`). A page that fell a part of a pixel short of it
// never showed its bar.
const SONGS_CLASS =
  "mx-auto min-h-[calc(100dvh-var(--spacing-album-bar)-var(--page-foot,0px)+1px)] max-w-5xl px-album-gutter pt-2";

/** What the page says when the catalog lists no songs for the album. */
const NO_SONGS_CLASS =
  "mx-auto min-h-[calc(100dvh-var(--spacing-album-bar)-var(--page-foot,0px)+1px)] max-w-5xl px-album-gutter pt-2 text-muted";

/** The list's title, as high as the bar the head draws back to: the two meet as the page is scrolled. */
const SONGS_HEADING_CLASS = `${SECTION_HEADING_CLASS} flex min-h-12 items-center`;

/** Where the page's content starts when it has no head: where any page's title does. */
const HEADLESS_BODY_CLASS = "px-album-gutter pt-8 pb-4 md:pt-10";

const BLOCK_CLASS = "animate-pulse bg-tile motion-reduce:animate-none";

const AlbumPageProps = Schema.Struct({ albumId: AlbumId, ...DETAIL_PROPS });
type AlbumPageProps = typeof AlbumPageProps.Type;

const AlbumPageMessage = UiSchema.TaggedEnum(DETAIL_MESSAGES);
type AlbumPageMessage = typeof AlbumPageMessage.Type;

export const AlbumPageEvents = UiSchema.TaggedEnum(DETAIL_EVENTS);

const Placeholder = <M>(h: Html.H<M>, words: Words) =>
  h.div.children(
    h.div
      .attr("aria-hidden", "true")
      .class(HERO_CLASSES.Waiting)
      .children(
        h.div
          .class(CAPTION_CLASS)
          .children(
            h.div.class(BLOCK_CLASS, "h-12 w-3/4 rounded"),
            h.div.class(BLOCK_CLASS, "mt-3 h-5 w-1/3 rounded"),
          ),
      ),
    h.section
      .class(SONGS_CLASS)
      .children(
        h.h2.class(SONGS_HEADING_CLASS).children(words.headings.songs),
        TrackListPlaceholder(h, SONGS_LIST.spread),
      ),
  );

/** The year an album came out, and how many songs it has: only what the catalog knows. */
const Facts = <M>(h: Html.H<M>, words: Words, album: Album) =>
  h.p.class("mt-[0.3rem] text-sm/[1.5] text-on-night/87").children(
    Option.match(Option.fromNullishOr(album.releaseDate), {
      onNone: () => [words.songCount(album.tracks.length)],
      onSome: (releaseDate) => [
        h.time.attr("datetime", releaseDate).children(releaseDate.slice(0, 4)),
        ` · ${words.songCount(album.tracks.length)}`,
      ],
    }),
  );

const Head = <M>(
  h: Html.H<M>,
  words: Words,
  album: Album,
  presence: AlbumPageProps["presence"],
) => {
  const flight = albumHeadFlight(album.id, presence);
  return h.header
    .attr("data-flight", flightOf(flight))
    .style(flight)
    .class(HERO_CLASSES.Found)
    .children(
      AlbumCover(h, Option.fromNullishOr(album.cover)),
      h.div.class(CAPTION_CLASS).children(
        h.h1
          .attr("id", pageTitleIdOf(PAGE_IDS.Album))
          .class(HEAD_TITLE_CLASS)
          .children(album.title, album.explicit ? ExplicitMarker(h, words) : undefined),
        h.p
          .class("mt-[0.2rem] text-[clamp(1.25rem,5.7vw,1.65rem)]/[1.25] font-demi tracking-tight")
          .children(album.artist.name),
        Facts(h, words, album),
      ),
    );
};

const Toolbar = <M>(h: Html.H<M>, album: Album) =>
  h.div.class(BAR_CLASS).children(
    h.div
      .attr("aria-hidden", "true")
      .class(BAR_WORDS_CLASS)
      .children(
        Artwork(h, {
          maybeArtwork: Option.fromNullishOr(album.cover),
          shape: "Square",
          size: "small",
        }),
        h.div
          .class("min-w-0")
          .children(
            h.p
              .class("truncate text-15/[1.2] font-[650] tracking-[-0.015em]")
              .children(album.title),
            h.p.class("truncate text-xs/[1.25] text-muted").children(album.artist.name),
          ),
      ),
  );

const Found = (
  h: Html.H<AlbumPageMessage>,
  words: Words,
  album: Album,
  props: AlbumPageProps,
  player: PlayerReads,
) =>
  h.div.class("album-detail").children(
    Toolbar(h, album),
    Head(h, words, album, props.presence),
    album.tracks.length === 0
      ? h.p.class(NO_SONGS_CLASS).children(words.nothing.Album)
      : h.section.class(SONGS_CLASS).children(
          // NOTE: there is no control here to play the album. Any row does
          // it: pressed, it plays its song and the songs under it are what
          // comes next (playback rule 1).
          h.h2
            .attr("id", SONGS_LIST.labelledBy)
            .class(SONGS_HEADING_CLASS)
            .children(words.headings.songs),
          TrackList(h, words, SONGS_LIST, {
            tracks: album.tracks,
            row: (row) =>
              ListRow(h, words, row, {
                from: FROM,
                presence: props.presence,
                rows: props.rows,
                player,
                tracks: album.tracks,
                albumArtistId: album.artist.id,
                messages: AlbumPageMessage,
              }),
            onTurn: (way) =>
              AlbumPageMessage.ClickedTurnRow({
                rowId: turningRowIdOf(SONGS_LIST.labelledBy),
                way,
              }),
          }),
        ),
  );

/**
 * The page is a list, so it is kept behind a page reached from it, as a
 * section is: `presence` says whether it is on screen. Its head reaches the
 * screen's edges, so the page lays its own content out; with no album there
 * is no head, and what the page says instead starts where any page's title
 * does.
 */
export const AlbumPageNoDeps = Html.component({
  name: "AlbumPage",
  props: AlbumPageProps,
  model: Schema.Struct({}),
  message: AlbumPageMessage,
  events: AlbumPageEvents,
  reads: { player: PlayerProvider },
  queries: {
    album: {
      query: AlbumDetail,
      args: ({ props }) => askedUnlessRefusedAt(props.refusal, { albumId: props.albumId }),
    },
  },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    AlbumPageMessage.match(message, {
      ClickedLink: ({ route }) => $.emit(AlbumPageEvents.RequestedPage({ route })),
      ClickedTryAgain: () => $.emit(AlbumPageEvents.RequestedTryAgain()),
      ClickedTurnRow: ({ rowId, way }) => $.run(TurnRow.make({ rowId, way })),
      ClickedRow: (pressed) => $.send(PlayerProvider, ROW_REQUESTS.ClickedRow(pressed)),
      ChoseRowAction: ({ track, action }) =>
        $.emit(AlbumPageEvents.ChoseRowAction({ track, action })),
      QueuedTrack: (queued) =>
        $.send(PlayerProvider, ROW_REQUESTS.QueuedTrack(queued)).emit(
          AlbumPageEvents.QueuedTrack(queued),
        ),
      RequestedOpenRowMenu: ({ menuId }) =>
        $.emit(AlbumPageEvents.RequestedOpenRowMenu({ menuId })),
      RequestedCloseRowMenu: () => $.emit(AlbumPageEvents.RequestedCloseRowMenu()),
    }),
  head: ({ props, queries }) =>
    titleOnScreen(
      props.presence,
      titleOf(wordsOf(props.language), shownResult(queries.album, props.refusal)),
    ),
  view: (h) => {
    const words = wordsOf(h.props.language);
    const result = shownResult(h.queries.album, h.props.refusal);
    const hasHead = holdsFound(result) || showsPlaceholders(result);
    return DetailPage(
      h,
      words,
      {
        kind: kindIn(words),
        key: h.props.albumId,
        presence: h.props.presence,
        edges: "ToEdge",
        ...(hasHead ? {} : { bodyClass: HEADLESS_BODY_CLASS }),
      },
      {
        result,
        placeholder: () => Placeholder(h, words),
        found: (album) => Found(h, words, album, h.props, h.reads.player),
        onTryAgain: AlbumPageMessage.ClickedTryAgain(),
      },
    );
  },
});

/** An album's page, with the query it watches. */
export const AlbumPage = AlbumPageNoDeps.pipe(Component.provide(AlbumDetail.layer));
