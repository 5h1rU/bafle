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
  PAGE_SECTIONS_CLASS,
  Sections,
  detailTitleOf,
  kindOf,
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
import { type Words, wordsOf } from "../words/words.ts";

// A STATION

// A station's page (`/station/:stationId`): its picture, its title and how
// many songs it plays now, over those songs in the order it plays them. A
// component that watches its own query entry (`StationDetail`).
//
// NOTE: a station is dealt once for as long as the app is loaded: the shell
// never asks for it again (`loadForScreen` in `App.ts`), and its entry is
// never invalidated, so Back finds the list the listener left (navigation
// rules 4 and 9).

const kindIn = (words: Words): DetailKind => kindOf(words, "Station", PAGE_IDS.Station);

/** What the page is called: the station's title once the catalog has told it. */
export const titleOf = (words: Words, station: DetailResult<Station>): string =>
  detailTitleOf(kindIn(words), station, (found) => found.title);

/** The page a row's list is on, which tells its menu from the same track's elsewhere. */
const FROM = "Station";

const SONGS_ID = "station-songs";

/** The songs it plays now, in the order it plays them: they are what the page is. */
const songsIn = (words: Words): TrackSectionOf => ({
  id: SONGS_ID,
  title: words.headings.songs,
  order: "Unranked",
  spread: "Single",
});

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
const Placeholder = <M>(h: Html.H<M>, words: Words) =>
  h.div.children(
    DetailHeadPlaceholder(h, { shape: "Square", hasFacts: true }),
    h.div.class(PAGE_SECTIONS_CLASS).children(TrackSectionPlaceholder(h, songsIn(words))),
  );

/**
 * The station, and the songs it plays now in the order it plays them. Each
 * row plays, and the station's list is then the queue.
 */
const Found = (
  h: Html.H<StationPageMessage>,
  words: Words,
  station: Station,
  props: StationPageProps,
  player: PlayerReads,
) =>
  h.div.children(
    DetailHead(h, {
      kind: kindIn(words),
      picture: ThingHeadPicture(h, {
        kind: "Station",
        id: station.id,
        presence: props.presence,
        maybeArtwork: Option.fromNullishOr(station.picture),
      }),
      title: station.title,
      facts: { whose: words.kinds.Station.name, count: words.songCount(station.tracks.length) },
    }),
    Sections(
      h,
      [
        TrackSection(h, words, songsIn(words), {
          tracks: station.tracks,
          row: (row) =>
            ListRow(h, words, row, {
              from: FROM,
              presence: props.presence,
              rows: props.rows,
              player,
              tracks: station.tracks,
              messages: StationPageMessage,
            }),
          onTurn: (way) =>
            StationPageMessage.ClickedTurnRow({ rowId: turningRowIdOf(SONGS_ID), way }),
        }),
      ],
      words.nothing.Station,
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
    titleOnScreen(
      props.presence,
      titleOf(wordsOf(props.language), shownResult(queries.station, props.refusal)),
    ),
  view: (h) => {
    const words = wordsOf(h.props.language);
    return DetailPage(
      h,
      words,
      { kind: kindIn(words), key: h.props.stationId, presence: h.props.presence },
      {
        result: shownResult(h.queries.station, h.props.refusal),
        placeholder: () => Placeholder(h, words),
        found: (station) => Found(h, words, station, h.props, h.reads.player),
        onTryAgain: StationPageMessage.ClickedTryAgain(),
      },
    );
  },
});

/** A station's page, with the query it watches. */
export const StationPage = StationPageNoDeps.pipe(Component.provide(StationDetail.layer));
