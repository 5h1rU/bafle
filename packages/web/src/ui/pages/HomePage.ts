import type { FeaturedMusic } from "@bafle/domain/Catalog/MusicCatalog.external";
import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import { TurnWay } from "../../turn.ts";
import { About } from "../components/About.ts";
import { PAGE_SECTIONS_CLASS, SectionPage, Sections } from "../components/Page.ts";
import { ShelfPlaceholder } from "../components/Placeholders.ts";
import { Shelf } from "../components/Shelf.ts";
import { type TileState, albumTile, artistTile, playlistTile } from "../components/Tile.ts";
import { TurnRow, turningRowIdOf } from "../components/Turning.ts";
import { HomeFeed } from "../queries/HomeFeed.ts";
import { AppRoute, addressOf } from "../routes.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import { Presence } from "../view/layout.ts";

// HOME

// The first section (`/`): what the catalog recommends today, on three
// shelves, and on a narrow screen the control that says who made the app
// ("How it looks and installs", 14). The Foldkit app's (`src/page/home.ts`),
// as a component that watches its own query entry (`HomeFeed`). The shell
// writes it only once it has asked for Home, so its watch joins what the
// shell asked (navigation rule 1, spike 5f).

const TITLE = "Home";
const EDITORS_PICKS = "Editors' picks";
const TOP_PLAYLISTS = "Top playlists";
const TOP_ARTISTS = "Top artists";

const HomePageProps = Schema.Struct({
  presence: Presence,
  /** The address of the page a tile chose that is on its way, while it is. */
  opening: Schema.NullOr(Schema.String),
  /** The address of the page a tile chose that could not be asked. */
  failed: Schema.NullOr(Schema.String),
  /** Whether what Home's control opens, who made the app, is open: the shell's to say. */
  aboutOpen: Schema.Boolean,
});

const HomePageMessage = UiSchema.TaggedEnum({
  ClickedLink: { route: AppRoute },
  ClickedTryAgain: {},
  ClickedTurnRow: { rowId: Schema.String, way: TurnWay },
  RequestedOpenAbout: {},
  RequestedCloseAbout: {},
});
type HomePageMessage = typeof HomePageMessage.Type;

const HomePageEvents = UiSchema.TaggedEnum({
  /** A tile was pressed: the listener chose the page it leads to. */
  RequestedPage: { route: AppRoute },
  /** The page could not be asked, and the listener pressed "Try again". */
  RequestedTryAgain: {},
  RequestedOpenAbout: {},
  RequestedCloseAbout: {},
});

/** Home before the catalog has answered: its three shelves, titled, with blocks for tiles. */
const Placeholder = <M>(h: Html.H<M>) =>
  h.div
    .class(PAGE_SECTIONS_CLASS)
    .children(
      ShelfPlaceholder(h, EDITORS_PICKS, "Square"),
      ShelfPlaceholder(h, TOP_PLAYLISTS, "Square"),
      ShelfPlaceholder(h, TOP_ARTISTS, "Round"),
    );

/** Where the page a tile leads to stands, by its address: on its way, failed to be asked, or at rest. */
const stateOf =
  (opening: string | null, failed: string | null) =>
  (route: AppRoute): TileState => {
    const address = addressOf(route);
    if (address === opening) return "Opening";
    return address === failed ? "Failed" : "Resting";
  };

const onLink = (route: AppRoute): HomePageMessage => HomePageMessage.ClickedLink({ route });

const onTurnOf =
  (id: string) =>
  (way: TurnWay): HomePageMessage =>
    HomePageMessage.ClickedTurnRow({ rowId: turningRowIdOf(id), way });

const Shelves = (
  h: Html.H<HomePageMessage>,
  featured: FeaturedMusic,
  props: typeof HomePageProps.Type,
) => {
  const state = stateOf(props.opening, props.failed);
  return Sections(
    h,
    [
      Shelf(h, {
        id: "home-editors-picks",
        title: EDITORS_PICKS,
        shape: "Square",
        tiles: featured.albums.map(
          albumTile((albumId) => state(AppRoute.Album({ params: { albumId } })), props.presence),
        ),
        place: "AtHead",
        layout: "Row",
        onTurn: onTurnOf("home-editors-picks"),
        onLink,
      }),
      Shelf(h, {
        id: "home-top-playlists",
        title: TOP_PLAYLISTS,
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
      Shelf(h, {
        id: "home-top-artists",
        title: TOP_ARTISTS,
        shape: "Round",
        tiles: featured.artists.map(
          artistTile(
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
    "The catalog has nothing to recommend right now.",
  );
};

export const HomePageNoDeps = Html.component({
  name: "HomePage",
  props: HomePageProps,
  model: Schema.Struct({}),
  message: HomePageMessage,
  events: HomePageEvents,
  queries: { home: { query: HomeFeed, args: () => ({}) } },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    HomePageMessage.match(message, {
      ClickedLink: ({ route }) => $.emit(HomePageEvents.RequestedPage({ route })),
      ClickedTryAgain: () => $.emit(HomePageEvents.RequestedTryAgain()),
      ClickedTurnRow: ({ rowId, way }) => $.run(TurnRow.make({ rowId, way })),
      RequestedOpenAbout: () => $.emit(HomePageEvents.RequestedOpenAbout()),
      RequestedCloseAbout: () => $.emit(HomePageEvents.RequestedCloseAbout()),
    }),
  view: (h) =>
    SectionPage(
      h,
      {
        pageId: PAGE_IDS.Home,
        title: TITLE,
        presence: h.props.presence,
        // NOTE: Home is where the app says who made it, on a narrow screen: a
        // control at the far end of its title's row (`components/About.ts`).
        beside: About(h, {
          isOpen: h.props.aboutOpen,
          onRequestedOpen: HomePageMessage.RequestedOpenAbout(),
          onRequestedClose: HomePageMessage.RequestedCloseAbout(),
        }),
      },
      {
        result: h.queries.home,
        placeholder: () => Placeholder(h),
        content: (featured) => Shelves(h, featured, h.props),
        onTryAgain: HomePageMessage.ClickedTryAgain(),
      },
    ),
});

/** Home, with the query it watches. */
export const HomePage = HomePageNoDeps.pipe(Component.provide(HomeFeed.layer));
