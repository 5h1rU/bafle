import { AlbumId } from "@bafle/domain/Catalog/Album";
import { ArtistId } from "@bafle/domain/Catalog/Artist";
import { GenreId } from "@bafle/domain/Catalog/Genre";
import { PlaylistId } from "@bafle/domain/Catalog/Playlist";
import { StationId } from "@bafle/domain/Catalog/Station";
import { TrackId } from "@bafle/domain/Catalog/Track";
import { Route } from "@effect/ui";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";

// ROUTE

/** `text` with its escapes undone, or `undefined` when it holds one `decodeURIComponent` refuses. */
const decoded = (text: string): string | undefined => {
  try {
    return decodeURIComponent(text);
  } catch {
    return undefined;
  }
};

/** `text` with its escapes undone, or as it stands when it holds one that is not valid. */
const unescaped = (text: string): string => decoded(text) ?? text;

/**
 * An id as it stands in the address, escapes and all.
 *
 * NOTE: Effect UI undoes a path segment's escapes before it decodes the
 * segment's Schema (`resolve` in `@effect/ui/src/Route.ts:852-859`), and
 * escapes the encoded value again as it prints (`:789`), so a plain id would
 * be the track `a b` at `/track/a%20b`, where the Foldkit app reads the track
 * `a%20b` (`test/routeTable.ts`). This Schema escapes the segment back as it
 * decodes it and undoes that as it encodes, so the id is the one in the
 * address (`test/routeTable.ts` holds both apps to it). It is the address as
 * `encodeURIComponent` writes it, so it differs from the Foldkit app's
 * where an address is written otherwise: `/track/a:b` is the id `a%3Ab`
 * and `/track/%c3%b1` the id `%C3%B1`, where the Foldkit app keeps `a:b`
 * and `%c3%b1`. An id holding a `%` that starts no escape (`100%`) is
 * printed with that `%` escaped, and reads back as another id (`100%25`).
 * No id the catalog hands out has a character that would
 * be escaped, so none of these ever names a track.
 */
const asWritten = <Id extends Schema.Codec<string, string>>(id: Id) =>
  Schema.String.pipe(
    Schema.decodeTo(
      id,
      SchemaTransformation.transform({ decode: encodeURIComponent, encode: unescaped }),
    ),
  );

/**
 * Whether `text` holds an escape `decodeURIComponent` refuses: a `%` that
 * starts none, or one of bytes that are no UTF-8.
 *
 * NOTE: it reads the decoded text. A `try` around a bare call whose result
 * goes unused is taken out by the build's minifier, which counts
 * `decodeURIComponent` free of effects, and then every text was said to
 * decode.
 */
const holdsBrokenEscape = (text: string): boolean => decoded(text) === undefined;

/** `text` with every `%` escaped, so that it reads back as written. */
const escapingPercents = (text: string): string => text.replaceAll("%", "%25");

/**
 * `address` (a path and its search, no hash) with each escape that does not
 * decode written so that it does: every `%` of a path segment, or of a search
 * pair, that `decodeURIComponent` refuses is written `%25`. Every other part
 * is left as it stands, so an address that decodes is returned unchanged.
 *
 * NOTE: Effect UI's `resolve` gives no route at all for a path segment that
 * does not decode (`@effect/ui/src/Route.ts:853-857`), the catch-all
 * included, and the BrowserRouter dies while it is built on such an address
 * (`Router.ts:1467-1473`): `/track/%` was a blank page. A search pair that
 * does not decode makes the whole address the catch-all (`Route.ts:513-521`,
 * `:859`): `/new?x=%` was NotFound. The entry tidies the address with this
 * before the Router reads it, so that the path decides the place, as it does
 * in the Foldkit app. A link inside the app to such an address is loaded
 * whole by the Router (`Router.ts:1853-1857`), and so tidied the same way.
 * The id read from a tidied segment is the segment as `encodeURIComponent`
 * writes it (`asWritten`): `/track/%` is the track `%25`, which the Foldkit
 * app calls `%`. Neither names a track, so the page says the catalog does
 * not have it.
 */
export const tidiedAddress = (address: string): string => {
  const searchAt = address.indexOf("?");
  const path = searchAt < 0 ? address : address.slice(0, searchAt);
  const search = searchAt < 0 ? "" : address.slice(searchAt + 1);
  const tidiedPath = path
    .split("/")
    .map((segment) => (holdsBrokenEscape(segment) ? escapingPercents(segment) : segment))
    .join("/");
  const tidiedSearch = search
    .split("&")
    .map((pair) =>
      pair.split("=").some((part) => holdsBrokenEscape(part.replaceAll("+", " ")))
        ? escapingPercents(pair)
        : pair,
    )
    .join("&");
  return searchAt < 0 ? tidiedPath : `${tidiedPath}?${tidiedSearch}`;
};

/**
 * Every place in the app. Search carries what the listener typed (`q`), so a
 * reload or a shared link restores it; an address with no `q` is Search
 * with nothing typed. Anything else is NotFound, which carries the path it
 * was given, less its leading slash (the `"*"` param of a catch-all,
 * `Route.ts:595-600`).
 */
export const AppRoute = Route.union({
  Home: Route.make("/"),
  New: Route.make("/new"),
  Genres: Route.make("/genres"),
  Radio: Route.make("/radio"),
  Search: Route.make("/search", { search: { q: Schema.optional(Schema.String) } }),
  Track: Route.make("/track/:trackId", { params: { trackId: asWritten(TrackId) } }),
  Album: Route.make("/album/:albumId", { params: { albumId: asWritten(AlbumId) } }),
  Artist: Route.make("/artist/:artistId", { params: { artistId: asWritten(ArtistId) } }),
  Playlist: Route.make("/playlist/:playlistId", {
    params: { playlistId: asWritten(PlaylistId) },
  }),
  Genre: Route.make("/genre/:genreId", { params: { genreId: asWritten(GenreId) } }),
  Station: Route.make("/station/:stationId", { params: { stationId: asWritten(StationId) } }),
  NotFound: Route.make("/*"),
});
export type AppRoute = typeof AppRoute.Type;

// WHAT A ROUTE SAYS OF ITSELF

// The Foldkit app's helpers over its routes (`src/route.ts`), over these.

/** The address of a route, which is also what names it among the others: two routes with one address are one place. */
export const addressOf = (route: AppRoute): string => AppRoute.print(route);

export const isSameRoute = (one: AppRoute, other: AppRoute): boolean =>
  addressOf(one) === addressOf(other);

/**
 * Whether two routes are places within one page. Search is one page whatever
 * was typed into it; every track has a page of its own, and so has every
 * album, every artist, every playlist, every genre and every station.
 */
export const isSamePage = (one: AppRoute, other: AppRoute): boolean =>
  one._tag === "Search" && other._tag === "Search" ? true : isSameRoute(one, other);

/** The term Search asks the catalog for: what its field holds, less the spaces round it, when that is anything. */
export const searchedTerm = (route: AppRoute): string | undefined =>
  AppRoute.match(route, {
    Search: ({ search }) => {
      const term = search?.q?.trim() ?? "";
      return term === "" ? undefined : term;
    },
    Home: () => undefined,
    New: () => undefined,
    Genres: () => undefined,
    Radio: () => undefined,
    Track: () => undefined,
    Album: () => undefined,
    Artist: () => undefined,
    Playlist: () => undefined,
    Genre: () => undefined,
    Station: () => undefined,
    NotFound: () => undefined,
  });

/**
 * The sections of the navigation's menu. Search is a section too, and stands
 * apart from them on a narrow screen: a control of its own at the far end,
 * there whether the menu is whole or drawn back.
 */
export type MenuSection = "Home" | "New" | "Genres" | "Radio";

export const maybeMenuSection = (route: AppRoute): MenuSection | undefined =>
  route._tag === "Home" || route._tag === "New" || route._tag === "Genres" || route._tag === "Radio"
    ? route._tag
    : undefined;

/** The sections: the pages the navigation leads to. */
export const isSection = (route: AppRoute): boolean =>
  maybeMenuSection(route) !== undefined || route._tag === "Search";

/**
 * The section the navigation's circle shows: the one on screen, or, on a
 * page that is none of the menu's, the nearest one behind it, and Home when
 * there is none.
 */
export const circleSectionOf = (route: AppRoute, behind: ReadonlyArray<AppRoute>): MenuSection =>
  maybeMenuSection(route) ??
  behind.map(maybeMenuSection).findLast((section) => section !== undefined) ??
  "Home";

/** The route of a section of the menu. */
export const menuSectionRoute = (section: MenuSection): AppRoute => {
  switch (section) {
    case "Home":
      return AppRoute.Home();
    case "New":
      return AppRoute.New();
    case "Genres":
      return AppRoute.Genres();
    case "Radio":
      return AppRoute.Radio();
  }
};
