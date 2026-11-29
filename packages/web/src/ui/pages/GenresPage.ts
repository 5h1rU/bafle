import type { MusicGenres } from "@bafle/domain/Catalog/MusicCatalog.external";
import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import { QUIET_LINE_CLASS, SectionPage, pageTitleIdOf } from "../components/Page.ts";
import { TileGridPlaceholder } from "../components/Placeholders.ts";
import { TileGrid } from "../components/Shelf.ts";
import { genreTile } from "../components/Tile.ts";
import { GenreList } from "../queries/GenreList.ts";
import { AppRoute } from "../routes.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import { SECTION_PROPS, askedUnlessRefused, shownResult, tileStateOf } from "./section.ts";

// GENRES

// The third section (`/genres`): every genre the catalog files music under,
// as tiles in a grid, each leading to its genre's page. The Foldkit app's
// (`src/page/genres.ts`), as a component that watches its own query entry
// (`GenreList`), written by the shell once it has asked for it.

const PAGE_ID = PAGE_IDS.Genres;
const TITLE = "Genres";

const GenresPageProps = Schema.Struct(SECTION_PROPS);

const GenresPageMessage = UiSchema.TaggedEnum({
  ClickedLink: { route: AppRoute },
  ClickedTryAgain: {},
});
type GenresPageMessage = typeof GenresPageMessage.Type;

export const GenresPageEvents = UiSchema.TaggedEnum({
  /** A tile was pressed: the listener chose the page it leads to. */
  RequestedPage: { route: AppRoute },
  /** The page could not be asked, and the listener pressed "Try again". */
  RequestedTryAgain: {},
});

const onLink = (route: AppRoute): GenresPageMessage => GenresPageMessage.ClickedLink({ route });

/**
 * Every genre as a tile, in the catalog's order. The page shows nothing
 * else, so its title names the grid.
 */
const Grid = (
  h: Html.H<GenresPageMessage>,
  all: MusicGenres,
  props: typeof GenresPageProps.Type,
) => {
  const state = tileStateOf(props.opening, props.failed);
  return (
    TileGrid(h, {
      labelledBy: pageTitleIdOf(PAGE_ID),
      shape: "Square",
      tiles: all.genres.map(
        genreTile((genreId) => state(AppRoute.Genre({ params: { genreId } })), props.presence),
      ),
      onLink,
    }) ?? h.p.class(QUIET_LINE_CLASS).children("The catalog lists no genres right now.")
  );
};

export const GenresPageNoDeps = Html.component({
  name: "GenresPage",
  props: GenresPageProps,
  model: Schema.Struct({}),
  message: GenresPageMessage,
  events: GenresPageEvents,
  queries: { genres: { query: GenreList, args: askedUnlessRefused } },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    GenresPageMessage.match(message, {
      ClickedLink: ({ route }) => $.emit(GenresPageEvents.RequestedPage({ route })),
      ClickedTryAgain: () => $.emit(GenresPageEvents.RequestedTryAgain()),
    }),
  view: (h) =>
    SectionPage(
      h,
      { pageId: PAGE_ID, title: TITLE, presence: h.props.presence },
      {
        result: shownResult(h.queries.genres, h.props.refusal),
        // Blocks where the tiles will be, in the grid they will stand in.
        placeholder: () => TileGridPlaceholder(h, "Square"),
        content: (all) => Grid(h, all, h.props),
        onTryAgain: GenresPageMessage.ClickedTryAgain(),
      },
    ),
});

/** Genres, with the query it watches. */
export const GenresPage = GenresPageNoDeps.pipe(Component.provide(GenreList.layer));
