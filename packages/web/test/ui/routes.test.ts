import { AlbumId } from "@bafle/domain/Catalog/Album";
import { ArtistId } from "@bafle/domain/Catalog/Artist";
import { GenreId } from "@bafle/domain/Catalog/Genre";
import { PlaylistId } from "@bafle/domain/Catalog/Playlist";
import { StationId } from "@bafle/domain/Catalog/Station";
import { TrackId } from "@bafle/domain/Catalog/Track";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import { describe, expect, test } from "vite-plus/test";
import { AppRoute, tidiedAddress } from "../../src/ui/routes.ts";
import { ADDRESSES, type Place } from "../routeTable.ts";

// The Effect UI routes held to the same table of addresses as the Foldkit
// routes (`route.test.ts`), both ways.

const routeOf = (place: Place): AppRoute =>
  Match.valueTags(place, {
    Home: () => AppRoute.Home(),
    New: () => AppRoute.New(),
    Genres: () => AppRoute.Genres(),
    Radio: () => AppRoute.Radio(),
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

/**
 * The address the Effect UI app writes for a place: the table's, but for a
 * search's spaces.
 *
 * NOTE: Route prints a search value with `encodeURIComponent`
 * (`@effect/ui/src/Route.ts:532-543`, `:538`), so a space is written `%20`
 * where the Foldkit app writes `+` (`/search?q=daft%20punk`), and a Schema
 * on `q` cannot help: whatever it encodes to is escaped again, a `+` as
 * `%2B`. Both forms are read as the same term (`:515-520`), so the Effect UI
 * app keeps its own (`EFFECT_UI_MIGRATION.md`, step 13). The table keeps the
 * Foldkit app's, which `route.test.ts` holds that app to, until that app
 * goes (step 20). A `+` the term holds is `%2B` in both, so every `+` the
 * table writes in a search is a space.
 */
const writtenByEffectUi = (written: string): string =>
  written.startsWith("/search?") ? written.replaceAll("+", "%20") : written;

/**
 * The addresses Effect UI's Route cannot make what the table says: whether
 * the address written for the given one's place differs from the table's
 * (`printed`), and whether the address the table writes leads elsewhere
 * (`written`). Each is a known failure, so that the plan can decide on it; it
 * passes the day the snapshot does what the table says, and fails the run
 * then. That the given address leads to the table's place is held for every
 * entry, none of them excused.
 */
const NOT_AS_THE_TABLE: ReadonlyMap<string, { printed: boolean; written: boolean }> = new Map([
  // NOTE: Route strips a trailing slash before it matches (`Route.ts:849-851`),
  // so `/track/` is the catch-all at `track`, the path `/track`, and is
  // printed `/track` (`:791-797`): the BrowserRouter replaces the address
  // with that one, since `resolve` says it was normalised (`:898`;
  // `canonical` in `@effect/ui/src/internal/url.ts:73`). The written
  // `/track/` leads there too. Every other route takes the trailing slash off
  // as the table does (`/new/`, `/genres/`); only NotFound, which carries
  // the path, tells the two apart. So the place itself differs here, and its
  // parse is excused below.
  ["/track/", { printed: true, written: true }],
]);

/** The given addresses whose place differs from the table's (see `/track/` above). */
const PLACED_ELSEWHERE: ReadonlySet<string> = new Set(["/track/"]);

describe("every address", () => {
  for (const address of ADDRESSES) {
    const known = NOT_AS_THE_TABLE.get(address.given);

    (PLACED_ELSEWHERE.has(address.given) ? test.fails : test)(
      `${address.given} leads where the table says`,
      () => {
        expect(parse(address.given)).toEqual(routeOf(address.place));
      },
    );

    (known?.printed === true ? test.fails : test)(
      `the place of ${address.given} is written as the table says`,
      () => {
        expect(AppRoute.print(routeOf(address.place))).toBe(writtenByEffectUi(address.written));
      },
    );

    if (writtenByEffectUi(address.written) !== address.written) {
      test(`the address the Effect UI app writes for ${address.given} leads to the same place as the table's`, () => {
        expect(parse(writtenByEffectUi(address.written))).toEqual(parse(address.written));
      });
    }

    (known?.written === true ? test.fails : test)(
      `the address written for ${address.given} leads to the same place`,
      () => {
        expect(parse(address.written)).toEqual(routeOf(address.place));
      },
    );
  }
});

/**
 * Addresses with an escape that does not decode, which the table does not
 * hold, and the place each leads to once the entry has tidied it
 * (`tidiedAddress`). Untidied, a path like these has no route at all, so the
 * Router dies on it, and a search pair like these makes the address NotFound.
 *
 * NOTE: the ids differ from the Foldkit app's, which keeps the segment as it
 * stands (`%`, `100%`): Effect UI decodes the segment before its Schema sees
 * it, and `asWritten` writes it back as `encodeURIComponent` does, so the
 * tidied `%25` is the id `%25`. Neither names a track.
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
