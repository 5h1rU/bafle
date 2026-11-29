import type { TrendingMusic } from "@bafle/domain/Catalog/MusicCatalog.external";
import { TrackId } from "@bafle/domain/Catalog/Track";
import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { TurnWay } from "../../turn.ts";
import { PAGE_SECTIONS_CLASS, SectionPage, Sections } from "../components/Page.ts";
import { ShelfPlaceholder, TrackSectionPlaceholder } from "../components/Placeholders.ts";
import { type RowAction, RowMenu, rowMenuId } from "../components/RowMenu.ts";
import { Shelf } from "../components/Shelf.ts";
import { albumTile } from "../components/Tile.ts";
import { TrackSection, type TrackSectionOf } from "../components/TrackList.ts";
import { AT_REST, type RowSays, TrackRow, type TrackRowOf } from "../components/TrackRow.ts";
import { TurnRow, turningRowIdOf } from "../components/Turning.ts";
import { NewMusic } from "../queries/NewMusic.ts";
import { AppRoute } from "../routes.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import { SECTION_PROPS, askedUnlessRefused, shownResult, tileStateOf } from "./section.ts";

// NEW

// The second section (`/new`): what is played most right now, the catalog's
// chart of songs over a shelf of albums. The Foldkit app's
// (`src/page/newMusic.ts`), as a component that watches its own query entry
// (`NewMusic`), written by the shell once it has asked for it.
//
// NOTE: the rows are drawn at rest, each with its menu, whose being open is
// the shell's to keep (`openRowMenu`). What a press of a row and a choice
// from its menu ask for is said to the shell, which hears it once the player
// and the rows' pages are moved (steps 14 and 15 of the move).

const PAGE_ID = PAGE_IDS.New;
const TITLE = "New";
const TOP_SONGS = "Top songs";
const TOP_ALBUMS = "Top albums";

/** The page a row's list is on, which tells its menu from the same track's elsewhere. */
const FROM = "New";

/** What is played most, in order: the catalog's chart. */
const TOP_SONGS_SECTION: TrackSectionOf = {
  id: "new-top-songs",
  title: TOP_SONGS,
  order: "Ranked",
  spread: "Columns",
};

const RowActionSchema = Schema.Literals(["PlayNext", "AddToQueue", "OpenAlbum", "OpenSong"]);

const NewPageProps = Schema.Struct({
  ...SECTION_PROPS,
  /** The id of the row's menu that is open, if one is: the shell's to say. */
  openRowMenu: Schema.NullOr(Schema.String),
});

const NewPageMessage = UiSchema.TaggedEnum({
  ClickedLink: { route: AppRoute },
  ClickedTryAgain: {},
  ClickedTurnRow: { rowId: Schema.String, way: TurnWay },
  ClickedRow: { trackId: TrackId },
  ChoseRowAction: { trackId: TrackId, action: RowActionSchema },
  RequestedOpenRowMenu: { menuId: Schema.String },
  RequestedCloseRowMenu: {},
});
type NewPageMessage = typeof NewPageMessage.Type;

export const NewPageEvents = UiSchema.TaggedEnum({
  /** A tile was pressed: the listener chose the page it leads to. */
  RequestedPage: { route: AppRoute },
  /** The page could not be asked, and the listener pressed "Try again". */
  RequestedTryAgain: {},
  /** A row was pressed: its track is to play, and the chart is to be the queue. */
  RequestedPlay: { trackId: TrackId },
  /** Something was chosen from a row's menu. */
  ChoseRowAction: { trackId: TrackId, action: RowActionSchema },
  RequestedOpenRowMenu: { menuId: Schema.String },
  RequestedCloseRowMenu: {},
});

/** New before the catalog has answered: a list of rows under its title, then a shelf. */
const Placeholder = <M>(h: Html.H<M>) =>
  h.div
    .class(PAGE_SECTIONS_CLASS)
    .children(
      TrackSectionPlaceholder(h, TOP_SONGS_SECTION),
      ShelfPlaceholder(h, TOP_ALBUMS, "Square"),
    );

const onLink = (route: AppRoute): NewPageMessage => NewPageMessage.ClickedLink({ route });

const onTurnOf =
  (id: string) =>
  (way: TurnWay): NewPageMessage =>
    NewPageMessage.ClickedTurnRow({ rowId: turningRowIdOf(id), way });

/** One row of the chart, at rest, with its menu. */
const ChartRow = (h: Html.H<NewPageMessage>, row: TrackRowOf, props: typeof NewPageProps.Type) => {
  const { track } = row;
  const says: RowSays = {
    status: "Elsewhere",
    presence: props.presence,
    pages: AT_REST,
    maybeQueued: Option.none(),
  };
  const menuId = rowMenuId(FROM, track.id);
  return TrackRow(h, {
    row,
    says,
    onPlay: NewPageMessage.ClickedRow({ trackId: track.id }),
    menuControl: [
      RowMenu(h, {
        track,
        says,
        from: FROM,
        isPlayerHolding: false,
        isOpen: props.openRowMenu === menuId,
        onChose: (action: RowAction) =>
          NewPageMessage.ChoseRowAction({ trackId: track.id, action }),
        onRequestedOpen: NewPageMessage.RequestedOpenRowMenu({ menuId }),
        onRequestedClose: NewPageMessage.RequestedCloseRowMenu(),
      }),
    ],
  });
};

const Charts = (
  h: Html.H<NewPageMessage>,
  trending: TrendingMusic,
  props: typeof NewPageProps.Type,
) => {
  const state = tileStateOf(props.opening, props.failed);
  return Sections(
    h,
    [
      TrackSection(h, TOP_SONGS_SECTION, {
        tracks: trending.tracks,
        row: (row) => ChartRow(h, row, props),
        onTurn: onTurnOf(TOP_SONGS_SECTION.id),
      }),
      Shelf(h, {
        id: "new-top-albums",
        title: TOP_ALBUMS,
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
    "The catalog has no charts right now.",
  );
};

export const NewPageNoDeps = Html.component({
  name: "NewPage",
  props: NewPageProps,
  model: Schema.Struct({}),
  message: NewPageMessage,
  events: NewPageEvents,
  queries: { trending: { query: NewMusic, args: askedUnlessRefused } },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    NewPageMessage.match(message, {
      ClickedLink: ({ route }) => $.emit(NewPageEvents.RequestedPage({ route })),
      ClickedTryAgain: () => $.emit(NewPageEvents.RequestedTryAgain()),
      ClickedTurnRow: ({ rowId, way }) => $.run(TurnRow.make({ rowId, way })),
      ClickedRow: ({ trackId }) => $.emit(NewPageEvents.RequestedPlay({ trackId })),
      ChoseRowAction: ({ trackId, action }) =>
        $.emit(NewPageEvents.ChoseRowAction({ trackId, action })),
      RequestedOpenRowMenu: ({ menuId }) => $.emit(NewPageEvents.RequestedOpenRowMenu({ menuId })),
      RequestedCloseRowMenu: () => $.emit(NewPageEvents.RequestedCloseRowMenu()),
    }),
  view: (h) =>
    SectionPage(
      h,
      { pageId: PAGE_ID, title: TITLE, presence: h.props.presence },
      {
        result: shownResult(h.queries.trending, h.props.refusal),
        placeholder: () => Placeholder(h),
        content: (trending) => Charts(h, trending, h.props),
        onTryAgain: NewPageMessage.ClickedTryAgain(),
      },
    ),
});

/** New, with the query it watches. */
export const NewPage = NewPageNoDeps.pipe(Component.provide(NewMusic.layer));
