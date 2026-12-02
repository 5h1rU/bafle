import { AlbumId } from "@bafle/domain/Catalog/Album";
import { ArtistId } from "@bafle/domain/Catalog/Artist";
import { GenreId } from "@bafle/domain/Catalog/Genre";
import { PlaylistId } from "@bafle/domain/Catalog/Playlist";
import { StationId } from "@bafle/domain/Catalog/Station";
import { TrackId } from "@bafle/domain/Catalog/Track";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import { describe, expect, test } from "vite-plus/test";
import { AppRoute, tidiedAddress } from "../src/routes.ts";
import { ADDRESSES, type Place } from "./routeTable.ts";

// The app's routes held to the table of addresses, both ways.

const routeOf = (place: Place): AppRoute =>
  Match.valueTags(place, {
    Home: () => AppRoute.Home(),
    New: () => AppRoute.New(),
    Genres: () => AppRoute.Genres(),
    Radio: () => AppRoute.Radio(),
    Settings: () => AppRoute.Settings(),
    Search: ({ term }) =>
      term === null ? AppRoute.Search() : AppRoute.Search({ search: { q: term } }),
    Track: ({ trackId }) => AppRoute.Track({ params: { trackId: TrackId.make(trackId) } }),
    Album: ({ albumId }) => AppRoute.Album({ params: { albumId: AlbumId.make(albumId) } }),
    Artist: ({ artistId }) => AppRoute.Artist({ params: { artistId: ArtistId.make(artistId) } }),
    Playlist: ({ playlistId }) =>
      AppRoute.Playlist({ params: { playlistId: PlaylistId.make(playlistId) } }),
    Genre: ({ genreId }) => AppRoute.Genre({ params: { genreId: GenreId.make(genreId) } }),
    Station: ({ stationId }) =>
      AppRoute.Station({ params: { stationId: StationId.make(stationId) } }),
    // A catch-all's `"*"` param is the path less its leading slash.
    NotFound: ({ path }) => AppRoute.NotFound({ params: { "*": path.slice(1) } }),
  });

const parse = (address: string): AppRoute => Option.getOrThrow(AppRoute.parse(address));

// NOTE: Route prints a search value as a form does (`encodeSearchComponent`,
// `effect/src/ui/Route.ts:545`, `internal/url.ts:34-41`), so a space is
// written `+`, and reads a `%20` as a space too (`Route.ts:525-526`). It
// strips a trailing slash before it matches (`:849`), so `/track/` is the
// catch-all at `track`, the path `/track`. The BrowserRouter replaces an
// address with the one printed for its route, since `resolve` says it was
// normalised (`canonical` in `effect/src/ui/internal/url.ts:78`).

describe("every address", () => {
  for (const address of ADDRESSES) {
    test(`${address.given} leads where the table says`, () => {
      expect(parse(address.given)).toEqual(routeOf(address.place));
    });

    test(`the place of ${address.given} is written as the table says`, () => {
      expect(AppRoute.print(routeOf(address.place))).toBe(address.written);
    });

    test(`the address written for ${address.given} leads to the same place`, () => {
      expect(parse(address.written)).toEqual(routeOf(address.place));
    });
  }
});

/**
 * Addresses with an escape that does not decode, which the table does not
 * hold, and the place each leads to once the entry has tidied it
 * (`tidiedAddress`). Untidied, a path like these has no route at all, so the
 * Router dies on it, and a search pair like these makes the address NotFound.
 *
 * NOTE: Effect UI decodes the segment before its Schema sees it, and
 * `asWritten` writes it back as `encodeURIComponent` does, so the tidied
 * `%25` is the id `%25`, which names no track.
 */
const BROKEN_ESCAPES: ReadonlyArray<readonly [given: string, tidied: string, place: Place]> = [
  ["/track/%", "/track/%25", { _tag: "Track", trackId: "%25" }],
  ["/album/100%", "/album/100%25", { _tag: "Album", albumId: "100%25" }],
  ["/track/%E0%A4%A", "/track/%25E0%25A4%25A", { _tag: "Track", trackId: "%25E0%25A4%25A" }],
  ["/nowhere/%zz", "/nowhere/%25zz", { _tag: "NotFound", path: "/nowhere/%zz" }],
  ["/?utm=100%", "/?utm=100%25", { _tag: "Home" }],
  ["/new?x=%", "/new?x=%25", { _tag: "New" }],
  ["/search?q=%", "/search?q=%25", { _tag: "Search", term: "%" }],
  ["/search?q=a%20b&x=%", "/search?q=a%20b&x=%25", { _tag: "Search", term: "a b" }],
];

describe("an address with an escape that does not decode", () => {
  for (const [given, tidied, place] of BROKEN_ESCAPES) {
    test(`${given} is tidied to ${tidied}, which leads where it says`, () => {
      expect(tidiedAddress(given)).toBe(tidied);
      expect(parse(tidied)).toEqual(routeOf(place));
    });
  }

  test("an address that decodes is left as it is", () => {
    for (const address of ADDRESSES) {
      expect(tidiedAddress(address.given)).toBe(address.given);
      expect(tidiedAddress(address.written)).toBe(address.written);
    }
  });
});
