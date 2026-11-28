import { Router, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import { AppRoute } from "./routes.ts";

// APP

/** The route the app starts on, read from the Router as it mounts (`Router.props`). */
const AppProps = Schema.Struct({ route: AppRoute });

/** The route on screen. Every later route arrives through `Router.subscription`. */
const AppModel = Schema.Struct({ route: AppRoute });

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
});
export type AppMessage = typeof AppMessage.Type;

/** What a place is called on its frame: the route's tag, and what NotFound was given. */
const placeName = (route: AppRoute): string =>
  AppRoute.match(route, {
    Home: () => "Home",
    New: () => "New",
    Genres: () => "Genres",
    Radio: () => "Radio",
    Search: () => "Search",
    Track: () => "Track",
    Album: () => "Album",
    Artist: () => "Artist",
    Playlist: () => "Playlist",
    Genre: () => "Genre",
    Station: () => "Station",
    NotFound: ({ params }) => `NotFound /${params["*"]}`,
  });

/**
 * The shell, for now only the frame of the route on screen: one element per
 * place, which says which place it is.
 *
 * NOTE: `restore: false`, so that nothing of the shell is written into
 * `history.state` and a reload or Back starts it from `init` (playback rule
 * 9; `ui/AGENTS.md`, "History restore").
 */
export const App = Html.component({
  name: "App",
  props: AppProps,
  model: AppModel,
  message: AppMessage,
  restore: false,
}).make({
  init: ($) => ({ route: $.props.route }),
  update: (_, message) =>
    AppMessage.match(message, {
      ChangedRoute: ({ route }) => ({ route }),
    }),
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route })),
  ],
  view: (h, { route }) => h.main.attr("data-place", route._tag).children(h.h1(placeName(route))),
});
