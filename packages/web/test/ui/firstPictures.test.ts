import { AlbumId } from "@bafle/domain/Catalog/Album";
import { ArtistId } from "@bafle/domain/Catalog/Artist";
import { GenreId } from "@bafle/domain/Catalog/Genre";
import { PlaylistId } from "@bafle/domain/Catalog/Playlist";
import { StationId } from "@bafle/domain/Catalog/Station";
import { TrackId } from "@bafle/domain/Catalog/Track";
import * as Option from "effect/Option";
import { expect, test } from "vite-plus/test";
import {
  COLUMN_ROWS_AT_ONCE,
  GRID_TILES_AT_ONCE,
  ROWS_AT_ONCE,
  SHELVES_AT_HEAD,
  TILES_AT_ONCE,
  firstPicturesOf,
} from "../../src/ui/view/firstPictures.ts";
import {
  album,
  allGenres,
  allStations,
  artist,
  explicitTrack,
  featured,
  found,
  fullAlbum,
  fullArtist,
  fullGenre,
  fullPlaylist,
  fullStation,
  fullTrack,
  otherGenre,
  otherStation,
  playlist,
  track,
  trending,
} from "./catalogFixtures.ts";

// The pictures a page waits for, keyed by the kind of page and what its
// query answered: the same choices as the Foldkit app's (`test/firstPictures.test.ts`
// holds those to the same answers), each case of which is written again here.

test("as many of each as the Foldkit app waits for", () => {
  expect({
    TILES_AT_ONCE,
    SHELVES_AT_HEAD,
    GRID_TILES_AT_ONCE,
    ROWS_AT_ONCE,
    COLUMN_ROWS_AT_ONCE,
  }).toEqual({
    TILES_AT_ONCE: 4,
    SHELVES_AT_HEAD: 2,
    GRID_TILES_AT_ONCE: 8,
    ROWS_AT_ONCE: 8,
    COLUMN_ROWS_AT_ONCE: 10,
  });
});

test("a list of shelves waits for the first tiles of its first two shelves", () => {
  const pictured = { ...playlist, picture: otherGenre.picture };
  expect(firstPicturesOf({ kind: "Home", value: { ...featured, playlists: [pictured] } })).toEqual([
    album.cover?.medium,
    otherGenre.picture?.medium,
  ]);
});

test("Search prepares the large artist portrait with the album tiles and song thumbnails", () => {
  expect(firstPicturesOf({ kind: "Search", value: found })).toEqual([
    artist.picture?.large,
    album.cover?.medium,
    track.album.cover?.small,
  ]);
});

test("a page with a head waits for the small rendition under its picture, and the thumbnails of its first rows", () => {
  // The genre has no picture; its first track's album has a cover, the second's has none.
  expect(firstPicturesOf({ kind: "Genre", value: Option.some(fullGenre) })).toEqual([
    track.album.cover?.small,
  ]);
  expect(firstPicturesOf({ kind: "Album", value: Option.some(fullAlbum) })).toEqual([
    fullAlbum.cover?.small,
  ]);
  expect(firstPicturesOf({ kind: "Track", value: Option.some(fullTrack) })).toEqual([
    fullTrack.album.cover?.small,
  ]);
  // The artist's picture, then the thumbnails of their first rows, each once.
  expect(firstPicturesOf({ kind: "Artist", value: Option.some(fullArtist) })).toEqual([
    fullArtist.picture?.small,
    track.album.cover?.small,
  ]);
  // No picture of the playlist's or the station's own: only their rows' thumbnails.
  expect(firstPicturesOf({ kind: "Playlist", value: Option.some(fullPlaylist) })).toEqual([
    track.album.cover?.small,
  ]);
  expect(firstPicturesOf({ kind: "Station", value: Option.some(fullStation) })).toEqual([
    track.album.cover?.small,
  ]);
});

test("a grid of genres and the shelves of stations wait for the pictures they have", () => {
  expect(firstPicturesOf({ kind: "Genres", value: allGenres })).toEqual([
    otherGenre.picture?.medium,
  ]);
  expect(firstPicturesOf({ kind: "Radio", value: allStations })).toEqual([
    otherStation.picture?.medium,
  ]);
});

test("only the rows a screen holds are waited for, and a picture once", () => {
  const many = Array.from({ length: ROWS_AT_ONCE + 4 }, () => track);
  expect(firstPicturesOf({ kind: "New", value: { ...trending, tracks: many } })).toEqual([
    track.album.cover?.small,
  ]);
});

test("only the first rows, tiles and shelves are waited for", () => {
  const coveredTrack = (index: number) => ({
    ...track,
    id: TrackId.make(`tr-${index}`),
    album: { ...track.album, cover: { ...artworkNamed(`al-${index}`) } },
  });
  const tracks = Array.from({ length: COLUMN_ROWS_AT_ONCE + 2 }, (_, index) => coveredTrack(index));
  const smallOf = (index: number) => `https://img.test/al-${index}/small.jpg`;
  // A list in columns waits for its first ten rows, a list in one column for its first eight.
  expect(firstPicturesOf({ kind: "New", value: { tracks, albums: [] } })).toEqual(
    tracks.slice(0, COLUMN_ROWS_AT_ONCE).map((_, index) => smallOf(index)),
  );
  expect(
    firstPicturesOf({ kind: "Playlist", value: Option.some({ ...fullPlaylist, tracks }) }),
  ).toEqual(tracks.slice(0, ROWS_AT_ONCE).map((_, index) => smallOf(index)));

  const albums = Array.from({ length: TILES_AT_ONCE + 2 }, (_, index) => ({
    ...album,
    id: AlbumId.make(`al-${index}`),
    cover: artworkNamed(`al-${index}`),
  }));
  expect(firstPicturesOf({ kind: "Home", value: { ...featured, albums, playlists: [] } })).toEqual(
    albums.slice(0, TILES_AT_ONCE).map((_, index) => `https://img.test/al-${index}/medium.jpg`),
  );

  const group = (index: number) => ({
    genre: { id: otherGenre.id, name: `${otherGenre.name} ${index}` },
    stations: [
      { ...otherStation, id: StationId.make(`st-${index}`), picture: artworkNamed(`st-${index}`) },
    ],
  });
  const groups = Array.from({ length: SHELVES_AT_HEAD + 1 }, (_, index) => group(index));
  expect(firstPicturesOf({ kind: "Radio", value: { groups } })).toEqual(
    groups.slice(0, SHELVES_AT_HEAD).map((_, index) => `https://img.test/st-${index}/medium.jpg`),
  );
});

test("each page waits for as many as it draws at once, after the small picture of its head", () => {
  const many = 12;
  const covered = (index: number) => ({
    ...track,
    id: TrackId.make(`tr-${index}`),
    album: { ...track.album, cover: artworkNamed(`row-${index}`) },
  });
  const tracks = Array.from({ length: many }, (_, index) => covered(index));
  const rowsUpTo = (count: number) =>
    tracks.slice(0, count).map((_, index) => `https://img.test/row-${index}/small.jpg`);
  const tilesUpTo = (name: string, count: number) =>
    Array.from({ length: count }, (_, index) => `https://img.test/${name}-${index}/medium.jpg`);
  const head = artworkNamed("head");

  // A grid of genres: the two across of four rows.
  const genres = Array.from({ length: many }, (_, index) => ({
    ...otherGenre,
    id: GenreId.make(`ge-${index}`),
    picture: artworkNamed(`genre-${index}`),
  }));
  expect(firstPicturesOf({ kind: "Genres", value: { genres } })).toEqual(
    tilesUpTo("genre", GRID_TILES_AT_ONCE),
  );

  // Home: the first tiles of the albums' shelf, then of the playlists'.
  const albums = Array.from({ length: many }, (_, index) => ({
    ...album,
    id: AlbumId.make(`al-${index}`),
    cover: artworkNamed(`album-${index}`),
  }));
  const playlists = Array.from({ length: many }, (_, index) => ({
    ...playlist,
    id: PlaylistId.make(`pl-${index}`),
    picture: artworkNamed(`playlist-${index}`),
  }));
  expect(firstPicturesOf({ kind: "Home", value: { ...featured, albums, playlists } })).toEqual([
    ...tilesUpTo("album", TILES_AT_ONCE),
    ...tilesUpTo("playlist", TILES_AT_ONCE),
  ]);

  // Search: the large portrait of the artist found first and of no other,
  // the first album tiles, and the rows of one column.
  const artists = [
    { ...artist, picture: artworkNamed("found-first") },
    { ...artist, id: ArtistId.make("ar-9"), picture: artworkNamed("found-next") },
  ];
  expect(
    firstPicturesOf({ kind: "Search", value: { tracks, albums, artists, playlists } }),
  ).toEqual([
    "https://img.test/found-first/large.jpg",
    ...tilesUpTo("album", TILES_AT_ONCE),
    ...rowsUpTo(ROWS_AT_ONCE),
  ]);

  // The pages whose songs are a chart in columns.
  expect(
    firstPicturesOf({
      kind: "Artist",
      value: Option.some({ ...fullArtist, picture: head, topTracks: tracks }),
    }),
  ).toEqual([head.small, ...rowsUpTo(COLUMN_ROWS_AT_ONCE)]);
  expect(
    firstPicturesOf({
      kind: "Genre",
      value: Option.some({ ...fullGenre, picture: head, topTracks: tracks }),
    }),
  ).toEqual([head.small, ...rowsUpTo(COLUMN_ROWS_AT_ONCE)]);

  // The pages whose songs are one column.
  expect(
    firstPicturesOf({
      kind: "Playlist",
      value: Option.some({ ...fullPlaylist, picture: head, tracks }),
    }),
  ).toEqual([head.small, ...rowsUpTo(ROWS_AT_ONCE)]);
  expect(
    firstPicturesOf({
      kind: "Station",
      value: Option.some({ ...fullStation, picture: head, tracks }),
    }),
  ).toEqual([head.small, ...rowsUpTo(ROWS_AT_ONCE)]);

  // Radio: the first tiles of its first shelves.
  const groups = Array.from({ length: SHELVES_AT_HEAD + 1 }, (_, shelf) => ({
    genre: { id: GenreId.make(`ge-${shelf}`), name: `${otherGenre.name} ${shelf}` },
    stations: Array.from({ length: many }, (_, index) => ({
      ...otherStation,
      id: StationId.make(`st-${shelf}-${index}`),
      picture: artworkNamed(`station-${shelf}-${index}`),
    })),
  }));
  expect(firstPicturesOf({ kind: "Radio", value: { groups } })).toEqual(
    Array.from({ length: SHELVES_AT_HEAD }, (_, shelf) =>
      tilesUpTo(`station-${shelf}`, TILES_AT_ONCE),
    ).flat(),
  );
});

test("a thing the catalog does not have waits for no picture", () => {
  expect(firstPicturesOf({ kind: "Track", value: Option.none() })).toEqual([]);
  expect(firstPicturesOf({ kind: "Album", value: Option.none() })).toEqual([]);
  expect(firstPicturesOf({ kind: "Station", value: Option.none() })).toEqual([]);
});

test("a song with no cover waits for nothing in its place", () => {
  expect(firstPicturesOf({ kind: "New", value: { tracks: [explicitTrack], albums: [] } })).toEqual(
    [],
  );
});

/** A picture of the catalog's, in every rendition, under `name`, as the fixtures draw one. */
function artworkNamed(name: string) {
  return {
    small: `https://img.test/${name}/small.jpg`,
    medium: `https://img.test/${name}/medium.jpg`,
    large: `https://img.test/${name}/large.jpg`,
    placeholder: null,
  };
}
