import type { Station } from "@bafle/domain/Catalog/FullStation";
import { StationId } from "@bafle/domain/Catalog/Station";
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
  GONE,
  PAGE_SECTIONS_CLASS,
  Sections,
  detailTitleOf,
  songCount,
} from "../components/Page.ts";
import { TrackSectionPlaceholder } from "../components/Placeholders.ts";
import { TrackSection, type TrackSectionOf } from "../components/TrackList.ts";
import { TurnRow, turningRowIdOf } from "../components/Turning.ts";
import { PlayerProvider } from "../player/PlayerProvider.ts";
import { StationDetail } from "../queries/StationDetail.ts";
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

// A STATION

// A station's page (`/station/:stationId`): its picture, its title and how
// many songs it plays now, over those songs in the order it plays them. The
// Foldkit app's (`src/page/station.ts`), as a component that watches its own
// query entry (`StationDetail`).
//
// NOTE: a station is dealt once for as long as the app is loaded: the shell
// never asks for it again (`loadForScreen` in `App.ts`), and its entry is
// never invalidated, so Back finds the list the listener left (navigation
// rules 4 and 9).

const KIND: DetailKind = {
  pageId: PAGE_IDS.Station,
  name: "Station",
  notAvailable: "This station is not available",
  gone: GONE,
};

/** What the page is called: the station's title once the catalog has told it. */
export const titleOf = (station: DetailResult<Station>): string =>
  detailTitleOf(KIND, station, (found) => found.title);

/** The page a row's list is on, which tells its menu from the same track's elsewhere. */
const FROM = "Station";

/** The songs it plays now, in the order it plays them: they are what the page is. */
const SONGS: TrackSectionOf = {
  id: "station-songs",
  title: "Songs",
  order: "Unranked",
  spread: "Single",
};

const StationPageProps = Schema.Struct({ stationId: StationId, ...DETAIL_PROPS });
type StationPageProps = typeof StationPageProps.Type;

const StationPageMessage = UiSchema.TaggedEnum(DETAIL_MESSAGES);
type StationPageMessage = typeof StationPageMessage.Type;

export const StationPageEvents = UiSchema.TaggedEnum(DETAIL_EVENTS);

/**
 * The page before the catalog has answered: a block for the picture beside
 * lines for the title, what it is and the song count, then rows under the
 * list's title, which never depends on the catalog.
 */
const Placeholder = <M>(h: Html.H<M>) =>
  h.div.children(
    DetailHeadPlaceholder(h, { shape: "Square", hasFacts: true }),
    h.div.class(PAGE_SECTIONS_CLASS).children(TrackSectionPlaceholder(h, SONGS)),
  );

/**
 * The station, and the songs it plays now in the order it plays them. Each
 * row plays, and the station's list is then the queue.
 */
const Found = (
  h: Html.H<StationPageMessage>,
  station: Station,
  props: StationPageProps,
  player: PlayerReads,
) =>
  h.div.children(
    DetailHead(h, {
      kind: KIND,
      picture: ThingHeadPicture(h, {
        kind: "Station",
        id: station.id,
        presence: props.presence,
        maybeArtwork: Option.fromNullishOr(station.picture),
      }),
      title: station.title,
      facts: { whose: KIND.name, count: songCount(station.tracks.length) },
    }),
    Sections(
      h,
      [
        TrackSection(h, SONGS, {
          tracks: station.tracks,
          row: (row) =>
            ListRow(h, row, {
              from: FROM,
              presence: props.presence,
              rows: props.rows,
              player,
              tracks: station.tracks,
              messages: StationPageMessage,
            }),
          onTurn: (way) =>
            StationPageMessage.ClickedTurnRow({ rowId: turningRowIdOf(SONGS.id), way }),
        }),
      ],
      "The catalog lists no songs for this station.",
    ),
  );

/**
 * The page is a list, so it is kept behind a page reached from it, as a
 * section is: `presence` says whether it is on screen.
 */
export const StationPageNoDeps = Html.component({
  name: "StationPage",
  props: StationPageProps,
  model: Schema.Struct({}),
  message: StationPageMessage,
  events: StationPageEvents,
  reads: { player: PlayerProvider },
  queries: {
    station: {
      query: StationDetail,
      args: ({ props }) => askedUnlessRefusedAt(props.refusal, { stationId: props.stationId }),
    },
  },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    StationPageMessage.match(message, {
      ClickedLink: ({ route }) => $.emit(StationPageEvents.RequestedPage({ route })),
      ClickedTryAgain: () => $.emit(StationPageEvents.RequestedTryAgain()),
      ClickedTurnRow: ({ rowId, way }) => $.run(TurnRow.make({ rowId, way })),
      ClickedRow: (pressed) => $.send(PlayerProvider, ROW_REQUESTS.ClickedRow(pressed)),
      ChoseRowAction: ({ track, action }) =>
        $.emit(StationPageEvents.ChoseRowAction({ track, action })),
      QueuedTrack: (queued) =>
        $.send(PlayerProvider, ROW_REQUESTS.QueuedTrack(queued)).emit(
          StationPageEvents.QueuedTrack(queued),
        ),
      RequestedOpenRowMenu: ({ menuId }) =>
        $.emit(StationPageEvents.RequestedOpenRowMenu({ menuId })),
      RequestedCloseRowMenu: () => $.emit(StationPageEvents.RequestedCloseRowMenu()),
    }),
  head: ({ props, queries }) =>
    titleOnScreen(props.presence, titleOf(shownResult(queries.station, props.refusal))),
  view: (h) =>
    DetailPage(
      h,
      { kind: KIND, key: h.props.stationId, presence: h.props.presence },
      {
        result: shownResult(h.queries.station, h.props.refusal),
        placeholder: () => Placeholder(h),
        found: (station) => Found(h, station, h.props, h.reads.player),
        onTryAgain: StationPageMessage.ClickedTryAgain(),
      },
    ),
});

/** A station's page, with the query it watches. */
export const StationPage = StationPageNoDeps.pipe(Component.provide(StationDetail.layer));
