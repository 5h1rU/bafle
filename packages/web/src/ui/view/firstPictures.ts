import type { Artwork } from "@bafle/domain/Catalog/Artwork";
import type { Album } from "@bafle/domain/Catalog/FullAlbum";
import type { Artist } from "@bafle/domain/Catalog/FullArtist";
import type { Genre } from "@bafle/domain/Catalog/FullGenre";
import type { Playlist } from "@bafle/domain/Catalog/FullPlaylist";
import type { Station } from "@bafle/domain/Catalog/FullStation";
import type {
  FeaturedMusic,
  MusicGenres,
  RadioStations,
  SearchResults,
  TrendingMusic,
} from "@bafle/domain/Catalog/MusicCatalog.external";
import type { Track, TrackSummary } from "@bafle/domain/Catalog/Track";
import * as Array from "effect/Array";
import * as Match from "effect/Match";
import * as Option from "effect/Option";

// The Foldkit app's `firstPicturesOf` (`src/view/firstPictures.ts`), keyed by
// the kind of page and what its query answered, in place of the catalog's
// reply Message. It chooses the same pictures, in the same order, for the
// same answer.
//
// NOTE: ported, not imported. The Foldkit app's reads the type of its
// Messages from `src/catalog.ts`, which is Alchemy's Foldkit bridge
// (`DomainFoldkit.make`), and the Effect UI app imports nothing of Foldkit.

/**
 * The pictures a page draws on its first screen, worked out from the
 * catalog's answer before the page is drawn. The page is held until these
 * are loaded and decoded, so that it takes the screen with them already
 * painted, and none of them is seen as an empty box that fills a moment
 * later (navigation rule 1). The views draw these same pictures `AtOnce`:
 * asked for first, and decoded as they are drawn, since they are ready.
 */
// NOTE: a page's head has two renditions of its picture, the small one under
// the larger. Only the small one is waited for: it is the one drawn first, and
// the larger one comes over it when it arrives, as the head has always done.

/** The tiles at the head of a shelf drawn at once: as many as a phone shows across. */
export const TILES_AT_ONCE = 4;

/** The shelves a page of shelves alone opens with: as many as a phone's screen shows. */
export const SHELVES_AT_HEAD = 2;

/** The tiles of a grid drawn at once: the rows of two that a phone's screen holds. */
export const GRID_TILES_AT_ONCE = 8;

/** The rows of a list drawn at once: about as many as a phone's screen holds. */
export const ROWS_AT_ONCE = 8;

/** The rows of a list in columns drawn at once: the two columns of five that a wide page shows. */
export const COLUMN_ROWS_AT_ONCE = 10;

/**
 * What a page's query answered, by the kind of page (the route's tag in
 * `routes.ts`). A page of one thing holds the query's own answer, which is
 * `Option.none()` when the catalog does not have it (`askingDetail` in
 * `queries/asking.ts`).
 */
export type PageAnswer =
  | { readonly kind: "Home"; readonly value: FeaturedMusic }
  | { readonly kind: "New"; readonly value: TrendingMusic }
  | { readonly kind: "Genres"; readonly value: MusicGenres }
  | { readonly kind: "Radio"; readonly value: RadioStations }
  | { readonly kind: "Search"; readonly value: SearchResults }
  | { readonly kind: "Track"; readonly value: Option.Option<Track> }
  | { readonly kind: "Album"; readonly value: Option.Option<Album> }
  | { readonly kind: "Artist"; readonly value: Option.Option<Artist> }
  | { readonly kind: "Playlist"; readonly value: Option.Option<Playlist> }
  | { readonly kind: "Genre"; readonly value: Option.Option<Genre> }
  | { readonly kind: "Station"; readonly value: Option.Option<Station> };

type Rendition = keyof Pick<Artwork, "small" | "medium" | "large">;

const rendition =
  (size: Rendition) =>
  (artwork: Artwork | null): ReadonlyArray<string> =>
    artwork === null ? [] : [artwork[size]];

const headOf = rendition("small");
const heroOf = rendition("large");

const tilesOf = <A>(
  items: ReadonlyArray<A>,
  artworkOf: (item: A) => Artwork | null,
  count: number = TILES_AT_ONCE,
): ReadonlyArray<string> =>
  Array.flatMap(Array.take(items, count), (item) => rendition("medium")(artworkOf(item)));

const rowsOf = (
  tracks: ReadonlyArray<TrackSummary>,
  count: number = ROWS_AT_ONCE,
): ReadonlyArray<string> =>
  Array.flatMap(Array.take(tracks, count), (track) => rendition("small")(track.album.cover));

const coverOf = (album: { readonly cover: Artwork | null }): Artwork | null => album.cover;

const pictureOf = (item: { readonly picture: Artwork | null }): Artwork | null => item.picture;

/**
 * The pictures of a page of one thing, when the catalog has the thing. A
 * thing it does not have has none: what the page says needs no picture, as
 * the Foldkit app's failed reply has none.
 */
const ofFound = <A>(
  found: Option.Option<A>,
  picturesOf: (value: A) => ReadonlyArray<string>,
): ReadonlyArray<string> =>
  Option.match(found, { onNone: (): ReadonlyArray<string> => [], onSome: picturesOf });

/**
 * The pictures to have ready before the page an answer is for takes the
 * screen, each once. A failure has none, and is never asked: what it says
 * needs no picture.
 */
export const firstPicturesOf = (answer: PageAnswer): ReadonlyArray<string> =>
  Array.dedupe(
    Match.value(answer).pipe(
      Match.discriminatorsExhaustive("kind")({
        Home: ({ value }) => [
          ...tilesOf(value.albums, coverOf),
          ...tilesOf(value.playlists, pictureOf),
        ],
        New: ({ value }) => rowsOf(value.tracks, COLUMN_ROWS_AT_ONCE),
        // NOTE: Search opens with the artist it found first, on a card of
        // their own, then the first albums and the first songs.
        Search: ({ value }) => [
          ...heroOf(value.artists[0]?.picture ?? null),
          ...tilesOf(value.albums, coverOf),
          ...rowsOf(value.tracks),
        ],
        Track: ({ value }) => ofFound(value, (track) => headOf(track.album.cover)),
        Album: ({ value }) => ofFound(value, (album) => headOf(album.cover)),
        Artist: ({ value }) =>
          ofFound(value, (artist) => [
            ...headOf(artist.picture),
            ...rowsOf(artist.topTracks, COLUMN_ROWS_AT_ONCE),
          ]),
        Playlist: ({ value }) =>
          ofFound(value, (playlist) => [...headOf(playlist.picture), ...rowsOf(playlist.tracks)]),
        Genres: ({ value }) => tilesOf(value.genres, pictureOf, GRID_TILES_AT_ONCE),
        Genre: ({ value }) =>
          ofFound(value, (genre) => [
            ...headOf(genre.picture),
            ...rowsOf(genre.topTracks, COLUMN_ROWS_AT_ONCE),
          ]),
        Radio: ({ value }) =>
          Array.flatMap(Array.take(value.groups, SHELVES_AT_HEAD), (group) =>
            tilesOf(group.stations, pictureOf),
          ),
        Station: ({ value }) =>
          ofFound(value, (station) => [...headOf(station.picture), ...rowsOf(station.tracks)]),
      }),
    ),
  );
