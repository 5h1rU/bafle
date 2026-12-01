import type { Query } from "@effect/ui";
import * as Effect from "effect/Effect";
import type { AsyncResult } from "effect/reactivity";
import type { CatalogError } from "../catalog/CatalogError.ts";
import { AppRoute, searchedTerm } from "../routes.ts";
import type { PageAnswer } from "../view/firstPictures.ts";
import { AlbumDetail } from "./AlbumDetail.ts";
import { ArtistDetail } from "./ArtistDetail.ts";
import { CatalogSearch } from "./CatalogSearch.ts";
import { GenreDetail } from "./GenreDetail.ts";
import { GenreList } from "./GenreList.ts";
import { HomeFeed } from "./HomeFeed.ts";
import { NewMusic } from "./NewMusic.ts";
import { PlaylistDetail } from "./PlaylistDetail.ts";
import { StationDetail } from "./StationDetail.ts";
import { StationList } from "./StationList.ts";
import { TrackDetail } from "./TrackDetail.ts";

// THE QUERY OF EACH PAGE

// Which entry of the catalog's queries a route's page is drawn from, and the
// three things the shell does with it: reads it without asking (`peek`),
// asks for it (`get`, which joins a call already on its way), and marks it
// to be asked again (`invalidate`). The pages watch the same entries in
// their own `queries`, so what the shell has asked for is what they draw.

/** Every query a page is drawn from: what `get` needs beside the cache. */
export type PageQueries =
  | HomeFeed
  | NewMusic
  | GenreList
  | StationList
  | CatalogSearch
  | TrackDetail
  | AlbumDetail
  | ArtistDetail
  | PlaylistDetail
  | GenreDetail
  | StationDetail;

/** The name of a page's query in the catalog's Api, which the waits are written under (`timing.ts`). */
export type QueryName =
  | "HomeFeed"
  | "NewMusic"
  | "GenreList"
  | "StationList"
  | "CatalogSearch"
  | "TrackDetail"
  | "AlbumDetail"
  | "ArtistDetail"
  | "PlaylistDetail"
  | "GenreDetail"
  | "StationDetail";

/** What the shell can do with the entry a page is drawn from. */
export type PageEntry = Readonly<{
  name: QueryName;
  get: Effect.Effect<PageAnswer, CatalogError, PageQueries | Query.Cache>;
  peek: Effect.Effect<AsyncResult.AsyncResult<unknown, CatalogError>, never, Query.Cache>;
  invalidate: Effect.Effect<void, never, Query.Cache>;
}>;

/** What the shell does with a query: what each of its classes offers. */
type Asking<A, Args, Self> = Readonly<{
  get: (args: Args) => Effect.Effect<A, CatalogError, Self | Query.Cache>;
  peek: (args: Args) => Effect.Effect<AsyncResult.AsyncResult<A, CatalogError>, never, Query.Cache>;
  invalidate: (args?: Args) => Effect.Effect<void, never, Query.Cache>;
}>;

/** A query and its args, as one entry, its answer named by the kind of page. */
const entryOf = <A, Args, Self extends PageQueries>(
  name: QueryName,
  query: Asking<A, Args, Self>,
  args: Args,
  answer: (value: A) => PageAnswer,
): PageEntry => ({
  name,
  get: Effect.map(query.get(args), answer),
  peek: query.peek(args),
  invalidate: query.invalidate(args),
});

/**
 * The entry a route's page is drawn from, or nothing for a page that needs
 * nothing of the catalog: a page that is not there, and Search with nothing
 * in its field.
 */
export const pageEntryOf = (route: AppRoute): PageEntry | undefined =>
  AppRoute.match(route, {
    Home: () => entryOf("HomeFeed", HomeFeed, {}, (value) => ({ kind: "Home", value })),
    New: () => entryOf("NewMusic", NewMusic, {}, (value) => ({ kind: "New", value })),
    Genres: () => entryOf("GenreList", GenreList, {}, (value) => ({ kind: "Genres", value })),
    Radio: () => entryOf("StationList", StationList, {}, (value) => ({ kind: "Radio", value })),
    Search: () => {
      const term = searchedTerm(route);
      return term === undefined
        ? undefined
        : entryOf("CatalogSearch", CatalogSearch, { term }, (answer) => ({
            kind: "Search",
            value: answer.results,
          }));
    },
    Track: ({ params }) =>
      entryOf("TrackDetail", TrackDetail, params, (value) => ({ kind: "Track", value })),
    Album: ({ params }) =>
      entryOf("AlbumDetail", AlbumDetail, params, (value) => ({ kind: "Album", value })),
    Artist: ({ params }) =>
      entryOf("ArtistDetail", ArtistDetail, params, (value) => ({ kind: "Artist", value })),
    Playlist: ({ params }) =>
      entryOf("PlaylistDetail", PlaylistDetail, params, (value) => ({ kind: "Playlist", value })),
    Genre: ({ params }) =>
      entryOf("GenreDetail", GenreDetail, params, (value) => ({ kind: "Genre", value })),
    Station: ({ params }) =>
      entryOf("StationDetail", StationDetail, params, (value) => ({ kind: "Station", value })),
    Settings: () => undefined,
    NotFound: () => undefined,
  });

/** Whether a page's answer says the catalog has no such thing: a page of one thing whose query answered `Option.none()`. */
export const isMissing = (answer: PageAnswer): boolean =>
  answer.kind === "Home" ||
  answer.kind === "New" ||
  answer.kind === "Genres" ||
  answer.kind === "Radio" ||
  answer.kind === "Search"
    ? false
    : answer.value._tag === "None";
