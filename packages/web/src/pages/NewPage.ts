import type { TrendingMusic } from "@bafle/domain/Catalog/MusicCatalog.external";
import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import { TurnWay } from "../turn.ts";
import { PAGE_SECTIONS_CLASS, SectionPage, Sections } from "../components/Page.ts";
import { ShelfPlaceholder, TrackSectionPlaceholder } from "../components/Placeholders.ts";
import { Shelf } from "../components/Shelf.ts";
import { albumTile } from "../components/Tile.ts";
import { TrackSection, type TrackSectionOf } from "../components/TrackList.ts";
import { TurnRow, turningRowIdOf } from "../components/Turning.ts";
import { PlayerProvider } from "../player/PlayerProvider.ts";
import { NewMusic } from "../queries/NewMusic.ts";
import { AppRoute } from "../routes.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import {
  ListRow,
  type PlayerReads,
  ROW_EVENTS,
  ROW_MESSAGES,
  ROW_REQUESTS,
  RowsOf,
} from "./rows.ts";
import { SECTION_PROPS, askedUnlessRefused, shownResult, tileStateOf } from "./section.ts";
import { SPOKEN } from "../words/LanguageProvider.ts";
import { type Words, wordsOf } from "../words/words.ts";

// NEW

// The second section (`/new`): what is played most right now, the catalog's
// chart of songs over a shelf of albums. A component that watches its own
// query entry (`NewMusic`), written by the shell once it has asked for it.
//
// NOTE: the rows say what the shell tells them of the pages they lead to
// (`rows.ts`), each with its menu, whose being open is the shell's to keep.
// A press of a row, and queueing its track, is sent to the player.

const PAGE_ID = PAGE_IDS.New;

/** The page a row's list is on, which tells its menu from the same track's elsewhere. */
const FROM = "New";

const TOP_SONGS_SECTION_ID = "new-top-songs";

/** What is played most, in order: the catalog's chart. */
const topSongsSectionIn = (words: Words): TrackSectionOf => ({
  id: TOP_SONGS_SECTION_ID,
  title: words.headings.topSongs,
  order: "Ranked",
  spread: "Columns",
});

const NewPageProps = Schema.Struct({
  ...SECTION_PROPS,
  /** What the shell says of the pages the rows lead to. */
  rows: RowsOf,
});

const NewPageMessage = UiSchema.TaggedEnum({
  ClickedLink: { route: AppRoute },
  ClickedTryAgain: {},
  ClickedTurnRow: { rowId: Schema.String, way: TurnWay },
  ...ROW_MESSAGES,
});
type NewPageMessage = typeof NewPageMessage.Type;

export const NewPageEvents = UiSchema.TaggedEnum({
  /** A tile was pressed: the listener chose the page it leads to. */
  RequestedPage: { route: AppRoute },
  /** The page could not be asked, and the listener pressed "Try again". */
  RequestedTryAgain: {},
  ...ROW_EVENTS,
});

/** New before the catalog has answered: a list of rows under its title, then a shelf. */
const Placeholder = <M>(h: Html.H<M>, words: Words) =>
  h.div
    .class(PAGE_SECTIONS_CLASS)
    .children(
      TrackSectionPlaceholder(h, topSongsSectionIn(words)),
      ShelfPlaceholder(h, words.headings.topAlbums, "Square"),
    );

const onLink = (route: AppRoute): NewPageMessage => NewPageMessage.ClickedLink({ route });

const onTurnOf =
  (id: string) =>
  (way: TurnWay): NewPageMessage =>
    NewPageMessage.ClickedTurnRow({ rowId: turningRowIdOf(id), way });

const Charts = (
  h: Html.H<NewPageMessage>,
  words: Words,
  trending: TrendingMusic,
  props: typeof NewPageProps.Type,
  player: PlayerReads,
) => {
  const state = tileStateOf(props.opening, props.failed);
  return Sections(
    h,
    [
      TrackSection(h, words, topSongsSectionIn(words), {
        tracks: trending.tracks,
        row: (row) =>
          ListRow(h, words, row, {
            from: FROM,
            presence: props.presence,
            rows: props.rows,
            player,
            tracks: trending.tracks,
            messages: NewPageMessage,
          }),
        onTurn: onTurnOf(TOP_SONGS_SECTION_ID),
      }),
      Shelf(h, words, {
        id: "new-top-albums",
        title: words.headings.topAlbums,
        shape: "Square",
        tiles: trending.albums.map(
          albumTile((albumId) => state(AppRoute.Album({ params: { albumId } })), props.presence),
        ),
        place: "Below",
        layout: "Row",
        onTurn: onTurnOf("new-top-albums"),
        onLink,
      }),
    ],
    words.nothing.New,
  );
};

export const NewPageNoDeps = Html.component({
  name: "NewPage",
  props: NewPageProps,
  model: Schema.Struct({}),
  message: NewPageMessage,
  events: NewPageEvents,
  reads: { player: PlayerProvider, language: SPOKEN },
  queries: { trending: { query: NewMusic, args: askedUnlessRefused } },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    NewPageMessage.match(message, {
      ClickedLink: ({ route }) => $.emit(NewPageEvents.RequestedPage({ route })),
      ClickedTryAgain: () => $.emit(NewPageEvents.RequestedTryAgain()),
      ClickedTurnRow: ({ rowId, way }) => $.run(TurnRow.make({ rowId, way })),
      ClickedRow: (pressed) => $.send(PlayerProvider, ROW_REQUESTS.ClickedRow(pressed)),
      ChoseRowAction: ({ track, action }) =>
        $.emit(NewPageEvents.ChoseRowAction({ track, action })),
      QueuedTrack: (queued) =>
        $.send(PlayerProvider, ROW_REQUESTS.QueuedTrack(queued)).emit(
          NewPageEvents.QueuedTrack(queued),
        ),
      RequestedOpenRowMenu: ({ menuId }) => $.emit(NewPageEvents.RequestedOpenRowMenu({ menuId })),
      RequestedCloseRowMenu: () => $.emit(NewPageEvents.RequestedCloseRowMenu()),
    }),
  view: (h) => {
    const words = wordsOf(h.reads.language);
    return SectionPage(
      h,
      words,
      { pageId: PAGE_ID, title: words.pages.New, presence: h.props.presence, onLink },
      {
        result: shownResult(h.queries.trending, h.props.refusal),
        placeholder: () => Placeholder(h, words),
        content: (trending) => Charts(h, words, trending, h.props, h.reads.player),
        onTryAgain: NewPageMessage.ClickedTryAgain(),
      },
    );
  },
});

/** New, with the query it watches. */
export const NewPage = NewPageNoDeps.pipe(Component.provide(NewMusic.layer));
