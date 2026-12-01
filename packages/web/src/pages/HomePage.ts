import type { FeaturedMusic } from "@bafle/domain/Catalog/MusicCatalog.external";
import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import { TurnWay } from "../turn.ts";
import { PAGE_SECTIONS_CLASS, SectionPage, Sections } from "../components/Page.ts";
import { ShelfPlaceholder } from "../components/Placeholders.ts";
import { SettingsControl } from "../components/SettingsLink.ts";
import { Shelf } from "../components/Shelf.ts";
import { albumTile, artistTile, playlistTile } from "../components/Tile.ts";
import { TurnRow, turningRowIdOf } from "../components/Turning.ts";
import { HomeFeed } from "../queries/HomeFeed.ts";
import { AppRoute } from "../routes.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import { SPOKEN } from "../words/LanguageProvider.ts";
import { type Words, wordsOf } from "../words/words.ts";
import { SECTION_PROPS, askedUnlessRefused, shownResult, tileStateOf } from "./section.ts";

// HOME

// The first section (`/`): what the catalog recommends today, on three
// shelves, and on a narrow screen the way to Settings ("How it looks and
// installs", 14). A component that watches its own query entry
// (`HomeFeed`). The shell writes it only once it has asked for Home, so its
// watch joins what the shell asked (navigation rule 1, spike 5f).

const HomePageProps = Schema.Struct(SECTION_PROPS);

const HomePageMessage = UiSchema.TaggedEnum({
  ClickedLink: { route: AppRoute },
  ClickedTryAgain: {},
  ClickedTurnRow: { rowId: Schema.String, way: TurnWay },
});
type HomePageMessage = typeof HomePageMessage.Type;

export const HomePageEvents = UiSchema.TaggedEnum({
  /** A tile was pressed: the listener chose the page it leads to. */
  RequestedPage: { route: AppRoute },
  /** The page could not be asked, and the listener pressed "Try again". */
  RequestedTryAgain: {},
});

/** Home before the catalog has answered: its three shelves, titled, with blocks for tiles. */
const Placeholder = <M>(h: Html.H<M>, words: Words) =>
  h.div
    .class(PAGE_SECTIONS_CLASS)
    .children(
      ShelfPlaceholder(h, words.home.editorsPicks, "Square"),
      ShelfPlaceholder(h, words.headings.topPlaylists, "Square"),
      ShelfPlaceholder(h, words.headings.topArtists, "Round"),
    );

const onLink = (route: AppRoute): HomePageMessage => HomePageMessage.ClickedLink({ route });

const onTurnOf =
  (id: string) =>
  (way: TurnWay): HomePageMessage =>
    HomePageMessage.ClickedTurnRow({ rowId: turningRowIdOf(id), way });

const Shelves = (
  h: Html.H<HomePageMessage>,
  words: Words,
  featured: FeaturedMusic,
  props: typeof HomePageProps.Type,
) => {
  const state = tileStateOf(props.opening, props.failed);
  return Sections(
    h,
    [
      Shelf(h, words, {
        id: "home-editors-picks",
        title: words.home.editorsPicks,
        shape: "Square",
        tiles: featured.albums.map(
          albumTile((albumId) => state(AppRoute.Album({ params: { albumId } })), props.presence),
        ),
        place: "AtHead",
        layout: "Row",
        onTurn: onTurnOf("home-editors-picks"),
        onLink,
      }),
      Shelf(h, words, {
        id: "home-top-playlists",
        title: words.headings.topPlaylists,
        shape: "Square",
        tiles: featured.playlists.map(
          playlistTile(
            (playlistId) => state(AppRoute.Playlist({ params: { playlistId } })),
            props.presence,
          ),
        ),
        place: "AtHead",
        layout: "Row",
        onTurn: onTurnOf("home-top-playlists"),
        onLink,
      }),
      Shelf(h, words, {
        id: "home-top-artists",
        title: words.headings.topArtists,
        shape: "Round",
        tiles: featured.artists.map(
          artistTile(
            words,
            (artistId) => state(AppRoute.Artist({ params: { artistId } })),
            props.presence,
          ),
        ),
        place: "Below",
        layout: "Row",
        onTurn: onTurnOf("home-top-artists"),
        onLink,
      }),
    ],
    words.home.nothing,
  );
};

export const HomePageNoDeps = Html.component({
  name: "HomePage",
  props: HomePageProps,
  model: Schema.Struct({}),
  message: HomePageMessage,
  events: HomePageEvents,
  reads: { language: SPOKEN },
  queries: { home: { query: HomeFeed, args: askedUnlessRefused } },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    HomePageMessage.match(message, {
      ClickedLink: ({ route }) => $.emit(HomePageEvents.RequestedPage({ route })),
      ClickedTryAgain: () => $.emit(HomePageEvents.RequestedTryAgain()),
      ClickedTurnRow: ({ rowId, way }) => $.run(TurnRow.make({ rowId, way })),
    }),
  view: (h) => {
    const words = wordsOf(h.reads.language);
    return SectionPage(
      h,
      words,
      {
        pageId: PAGE_IDS.Home,
        title: words.pages.Home,
        presence: h.props.presence,
        // NOTE: Home is where the way to Settings is, on a narrow screen: a
        // cog at the far end of its title's row (`components/SettingsLink.ts`).
        beside: SettingsControl(h, words, onLink),
      },
      {
        result: shownResult(h.queries.home, h.props.refusal),
        placeholder: () => Placeholder(h, words),
        content: (featured) => Shelves(h, words, featured, h.props),
        onTryAgain: HomePageMessage.ClickedTryAgain(),
      },
    );
  },
});

/** Home, with the query it watches. */
export const HomePage = HomePageNoDeps.pipe(Component.provide(HomeFeed.layer));
