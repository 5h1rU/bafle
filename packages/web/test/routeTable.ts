// EVERY ADDRESS, AND WHERE IT LEADS

// What the app makes of an address and how it writes one back, as plain
// data that names no framework: the routes are held to it, both ways, by
// `routes.test.ts`.
//
// Each entry is an address the browser may hold, the place it leads to, and
// the address the app writes for that place. Where the two addresses differ,
// the app tidies the one it was given: a trailing slash goes, and a search's
// spaces, read as `%20` or as `+`, are written `%20`.
//
// NOTE: an id is kept as it stands in the address, escapes and all
// (`/track/a%20b` is the track `a%20b`): no id the catalog hands out has a
// character that would be escaped, so an escaped one names no track, and its
// page says the catalog does not have it.

/** A place in the app, written as plain data. `term` is Search's, `null` when the address has none. */
export type Place =
  | Readonly<{ _tag: "Home" | "New" | "Genres" | "Radio" | "Settings" }>
  | Readonly<{ _tag: "Search"; term: string | null }>
  | Readonly<{ _tag: "Track"; trackId: string }>
  | Readonly<{ _tag: "Album"; albumId: string }>
  | Readonly<{ _tag: "Artist"; artistId: string }>
  | Readonly<{ _tag: "Playlist"; playlistId: string }>
  | Readonly<{ _tag: "Genre"; genreId: string }>
  | Readonly<{ _tag: "Station"; stationId: string }>
  | Readonly<{ _tag: "NotFound"; path: string }>;

export type Address = Readonly<{ given: string; place: Place; written: string }>;

const same = (given: string, place: Place): Address => ({ given, place, written: given });

export const ADDRESSES: ReadonlyArray<Address> = [
  same("/", { _tag: "Home" }),
  same("/new", { _tag: "New" }),
  same("/genres", { _tag: "Genres" }),
  same("/radio", { _tag: "Radio" }),
  { given: "/new/", place: { _tag: "New" }, written: "/new" },
  { given: "/genres/", place: { _tag: "Genres" }, written: "/genres" },
  { given: "/new?x=1", place: { _tag: "New" }, written: "/new" },
  same("/settings", { _tag: "Settings" }),
  { given: "/settings/", place: { _tag: "Settings" }, written: "/settings" },
  same("/settings/language", { _tag: "NotFound", path: "/settings/language" }),

  same("/search", { _tag: "Search", term: null }),
  same("/search?q=", { _tag: "Search", term: "" }),
  same("/search?q=daft", { _tag: "Search", term: "daft" }),
  same("/search?q=daft%20punk", { _tag: "Search", term: "daft punk" }),
  {
    given: "/search?q=daft+punk",
    place: { _tag: "Search", term: "daft punk" },
    written: "/search?q=daft%20punk",
  },
  same("/search?q=a%26b", { _tag: "Search", term: "a&b" }),
  same("/search?q=%C3%B1and%C3%BA", { _tag: "Search", term: "ñandú" }),
  same("/search?q=%20%20", { _tag: "Search", term: "  " }),
  { given: "/search?q=++", place: { _tag: "Search", term: "  " }, written: "/search?q=%20%20" },
  { given: "/search?x=1", place: { _tag: "Search", term: null }, written: "/search" },

  same("/track/t-1", { _tag: "Track", trackId: "t-1" }),
  same("/track/123abc", { _tag: "Track", trackId: "123abc" }),
  same("/track/a%20b", { _tag: "Track", trackId: "a%20b" }),
  same("/track/a%2Fb", { _tag: "Track", trackId: "a%2Fb" }),
  same("/track/%C3%B1", { _tag: "Track", trackId: "%C3%B1" }),
  same("/album/al-1", { _tag: "Album", albumId: "al-1" }),
  same("/album/single-t-1", { _tag: "Album", albumId: "single-t-1" }),
  same("/artist/ar-1", { _tag: "Artist", artistId: "ar-1" }),
  same("/playlist/pl-1", { _tag: "Playlist", playlistId: "pl-1" }),
  same("/genre/electronic", { _tag: "Genre", genreId: "electronic" }),
  same("/genre/hip-hop%2Frap", { _tag: "Genre", genreId: "hip-hop%2Frap" }),
  same("/station/week-electronic", { _tag: "Station", stationId: "week-electronic" }),

  same("/nowhere/at/all", { _tag: "NotFound", path: "/nowhere/at/all" }),
  same("/track", { _tag: "NotFound", path: "/track" }),
  { given: "/track/", place: { _tag: "NotFound", path: "/track" }, written: "/track" },
  same("/track/a/b", { _tag: "NotFound", path: "/track/a/b" }),
  same("/NEW", { _tag: "NotFound", path: "/NEW" }),
];
