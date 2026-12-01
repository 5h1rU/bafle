import type { RadioStations } from "@bafle/domain/Catalog/MusicCatalog.external";
import type { StationGroup } from "@bafle/domain/Catalog/Station";
import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import { TurnWay } from "../turn.ts";
import { PAGE_SECTIONS_CLASS, SectionPage, Sections } from "../components/Page.ts";
import { UntitledShelfPlaceholder } from "../components/Placeholders.ts";
import { Shelf } from "../components/Shelf.ts";
import { stationTile } from "../components/Tile.ts";
import { TurnRow, turningRowIdOf } from "../components/Turning.ts";
import { StationList } from "../queries/StationList.ts";
import { AppRoute } from "../routes.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import { SHELVES_AT_HEAD } from "../view/firstPictures.ts";
import { SECTION_PROPS, askedUnlessRefused, shownResult, tileStateOf } from "./section.ts";
import { SPOKEN } from "../words/LanguageProvider.ts";
import { type Words, wordsOf } from "../words/words.ts";

// RADIO

// The fourth section (`/radio`): the catalog's stations, on a shelf for each
// genre that has any, each tile leading to its station's page. A component
// that watches its own query entry (`StationList`), written by the shell once
// it has asked for it.

const PAGE_ID = PAGE_IDS.Radio;

const PLACEHOLDER_SHELVES = 3;

const RadioPageProps = Schema.Struct(SECTION_PROPS);

const RadioPageMessage = UiSchema.TaggedEnum({
  ClickedLink: { route: AppRoute },
  ClickedTryAgain: {},
  ClickedTurnRow: { rowId: Schema.String, way: TurnWay },
});
type RadioPageMessage = typeof RadioPageMessage.Type;

export const RadioPageEvents = UiSchema.TaggedEnum({
  /** A tile was pressed: the listener chose the page it leads to. */
  RequestedPage: { route: AppRoute },
  /** The page could not be asked, and the listener pressed "Try again". */
  RequestedTryAgain: {},
});

/**
 * Radio before the catalog has answered: shelves of blocks, each under a
 * block for its title, since which genres have stations is the catalog's to say.
 */
const Placeholder = <M>(h: Html.H<M>) =>
  h.div
    .class(PAGE_SECTIONS_CLASS)
    .children(
      Array.from({ length: PLACEHOLDER_SHELVES }, () => UntitledShelfPlaceholder(h, "Square")),
    );

/** The id of a group's title: what names its shelf. */
const groupTitleId = (group: StationGroup): string => `radio-genre-${group.genre.id}`;

const onLink = (route: AppRoute): RadioPageMessage => RadioPageMessage.ClickedLink({ route });

/** One genre's stations: a shelf under the genre's name, kept by the genre's id. */
const Group = (
  h: Html.H<RadioPageMessage>,
  words: Words,
  group: StationGroup,
  index: number,
  props: typeof RadioPageProps.Type,
) => {
  const id = groupTitleId(group);
  const state = tileStateOf(props.opening, props.failed);
  const shelf = Shelf(h, words, {
    id,
    title: group.genre.name,
    shape: "Square",
    tiles: group.stations.map(
      stationTile(
        (stationId) => state(AppRoute.Station({ params: { stationId } })),
        props.presence,
      ),
    ),
    // The first genres' shelves are what the page opens with.
    place: index < SHELVES_AT_HEAD ? "AtHead" : "Below",
    layout: "Row",
    onTurn: (way) => RadioPageMessage.ClickedTurnRow({ rowId: turningRowIdOf(id), way }),
    onLink,
  });
  return shelf === undefined ? undefined : h.div.key(group.genre.id).children(shelf);
};

const Groups = (
  h: Html.H<RadioPageMessage>,
  words: Words,
  radio: RadioStations,
  props: typeof RadioPageProps.Type,
) =>
  Sections(
    h,
    radio.groups.map((group, index) => Group(h, words, group, index, props)),
    words.nothing.Radio,
  );

export const RadioPageNoDeps = Html.component({
  name: "RadioPage",
  props: RadioPageProps,
  model: Schema.Struct({}),
  message: RadioPageMessage,
  events: RadioPageEvents,
  reads: { language: SPOKEN },
  queries: { stations: { query: StationList, args: askedUnlessRefused } },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    RadioPageMessage.match(message, {
      ClickedLink: ({ route }) => $.emit(RadioPageEvents.RequestedPage({ route })),
      ClickedTryAgain: () => $.emit(RadioPageEvents.RequestedTryAgain()),
      ClickedTurnRow: ({ rowId, way }) => $.run(TurnRow.make({ rowId, way })),
    }),
  view: (h) => {
    const words = wordsOf(h.reads.language);
    return SectionPage(
      h,
      words,
      { pageId: PAGE_ID, title: words.pages.Radio, presence: h.props.presence, onLink },
      {
        result: shownResult(h.queries.stations, h.props.refusal),
        placeholder: () => Placeholder(h),
        content: (radio) => Groups(h, words, radio, h.props),
        onTryAgain: RadioPageMessage.ClickedTryAgain(),
      },
    );
  },
});

/** Radio, with the query it watches. */
export const RadioPage = RadioPageNoDeps.pipe(Component.provide(StationList.layer));
