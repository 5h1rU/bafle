import { AlbumId, type AlbumSummary } from "@bafle/domain/Catalog/Album";
import { ArtistId, type ArtistSummary } from "@bafle/domain/Catalog/Artist";
import type { CatalogHealth } from "@bafle/domain/Catalog/CatalogHealth";
import type { Album } from "@bafle/domain/Catalog/FullAlbum";
import type { Artist } from "@bafle/domain/Catalog/FullArtist";
import type { Genre } from "@bafle/domain/Catalog/FullGenre";
import type { Playlist } from "@bafle/domain/Catalog/FullPlaylist";
import type { Station } from "@bafle/domain/Catalog/FullStation";
import { GenreId, type GenreSummary } from "@bafle/domain/Catalog/Genre";
import type {
  FeaturedMusic,
  MusicGenres,
  RadioStations,
  SearchResults,
  TrendingMusic,
} from "@bafle/domain/Catalog/MusicCatalog.external";
import { PlaylistId, type PlaylistSummary } from "@bafle/domain/Catalog/Playlist";
import { StationId, type StationSummary } from "@bafle/domain/Catalog/Station";
import { type Track, TrackId, type TrackSummary } from "@bafle/domain/Catalog/Track";

// What the catalog holds in the app's tests.

// CATALOG

const artwork = (name: string) => ({
  small: `https://img.test/${name}/small.jpg`,
  medium: `https://img.test/${name}/medium.jpg`,
  large: `https://img.test/${name}/large.jpg`,
  placeholder: null,
});

export const artist: ArtistSummary = {
  id: ArtistId.make("ar-1"),
  name: "Daft Punk",
  picture: artwork("ar-1"),
};

export const album: AlbumSummary = {
  id: AlbumId.make("al-1"),
  title: "Discovery",
  artist: { id: artist.id, name: artist.name },
  cover: artwork("al-1"),
  explicit: false,
};

export const track: TrackSummary = {
  id: TrackId.make("tr-1"),
  title: "Harder, Better, Faster, Stronger",
  artist: { id: artist.id, name: artist.name },
  album: { id: album.id, title: album.title, cover: album.cover },
  durationSeconds: 224,
  previewUrl: "https://audio.test/tr-1.mp3",
  explicit: false,
};

export const explicitTrack: TrackSummary = {
  id: TrackId.make("tr-2"),
  title: "Technologic",
  artist: { id: artist.id, name: artist.name },
  album: { id: AlbumId.make("al-2"), title: "Human After All", cover: null },
  durationSeconds: 245,
  previewUrl: "https://audio.test/tr-2.mp3",
  explicit: true,
};

/** A track the catalog lists and has nothing to play for. */
export const silentTrack: TrackSummary = {
  id: TrackId.make("tr-3"),
  title: "Veridis Quo",
  artist: { id: artist.id, name: artist.name },
  album: { id: album.id, title: album.title, cover: album.cover },
  durationSeconds: 345,
  previewUrl: null,
  explicit: false,
};

/** Credited on the track beside its main artist; the catalog has no picture of them. */
export const guest: ArtistSummary = {
  id: ArtistId.make("ar-2"),
  name: "Romanthony",
  picture: null,
};

/** The first track, as its own page shows it. */
export const fullTrack: Track = {
  ...track,
  artists: [artist, guest],
  releaseDate: "2001-03-12",
  trackNumber: 4,
};

/** The explicit track in full, with nothing the catalog could leave out. */
export const bareTrack: Track = {
  ...explicitTrack,
  artists: [artist],
  releaseDate: null,
  trackNumber: null,
};

/** The album's opening track: on no chart, so only the album's own page lists it. */
export const albumOpener: TrackSummary = {
  ...track,
  id: TrackId.make("tr-4"),
  title: "One More Time",
  durationSeconds: 320,
  previewUrl: "https://audio.test/tr-4.mp3",
};

/** The first album, as its own page shows it: three tracks, the last with nothing to play. */
export const fullAlbum: Album = {
  ...album,
  tracks: [albumOpener, track, silentTrack],
  releaseDate: "2001-03-07",
};

export const playlist: PlaylistSummary = {
  id: PlaylistId.make("pl-1"),
  title: "French Touch",
  curator: "Bafle Editors",
  picture: null,
  trackCount: 50,
};

/**
 * The first artist, as their own page shows them: two tracks played most,
 * each on an album of its own, and one album out.
 */
export const fullArtist: Artist = {
  ...artist,
  topTracks: [track, explicitTrack],
  albums: [album],
};

/** The playlist, as its own page shows it: three tracks, the last with nothing to play. */
export const fullPlaylist: Playlist = {
  id: playlist.id,
  title: playlist.title,
  curator: playlist.curator,
  picture: playlist.picture,
  tracks: [explicitTrack, track, silentTrack],
};

export const genre: GenreSummary = {
  id: GenreId.make("ge-1"),
  name: "Electro",
  picture: null,
};

/** A second genre, with a picture. */
export const otherGenre: GenreSummary = {
  id: GenreId.make("ge-2"),
  name: "Dance",
  picture: artwork("ge-2"),
};

export const allGenres: MusicGenres = { genres: [genre, otherGenre] };

/**
 * The first genre, as its own page shows it: two tracks played most, each on
 * an album of its own, and one album, one artist and one playlist.
 */
export const fullGenre: Genre = {
  ...genre,
  topTracks: [track, explicitTrack],
  albums: [album],
  artists: [artist],
  playlists: [playlist],
};

export const station: StationSummary = {
  id: StationId.make("st-1"),
  title: "French House",
  picture: null,
};

/** A second station, with a picture, under another genre. */
export const otherStation: StationSummary = {
  id: StationId.make("st-2"),
  title: "Club Classics",
  picture: artwork("st-2"),
};

export const allStations: RadioStations = {
  groups: [
    { genre: { id: genre.id, name: genre.name }, stations: [station] },
    { genre: { id: otherGenre.id, name: otherGenre.name }, stations: [otherStation] },
  ],
};

/** The first station, as its own page shows it: three songs, the last with nothing to play. */
export const fullStation: Station = {
  ...station,
  tracks: [explicitTrack, track, silentTrack],
};

export const featured: FeaturedMusic = {
  albums: [album],
  playlists: [playlist],
  artists: [artist],
};

/** What Home shows after a refresh brought something new. */
export const featuredLater: FeaturedMusic = {
  albums: [{ ...album, id: AlbumId.make("al-3"), title: "Random Access Memories" }],
  playlists: [playlist],
  artists: [artist],
};

export const trending: TrendingMusic = { tracks: [track, explicitTrack], albums: [album] };

/** A search that found every kind but playlists. */
export const found: SearchResults = {
  tracks: [track],
  albums: [album],
  artists: [artist],
  playlists: [],
};

export const foundMore: SearchResults = {
  tracks: [explicitTrack],
  albums: [],
  artists: [artist],
  playlists: [playlist],
};

export const nothingFound: SearchResults = { tracks: [], albums: [], artists: [], playlists: [] };

/** A catalog whose every part works. */
export const workingHealth: CatalogHealth = {
  answers: "Working",
  sound: "Working",
  pictures: "Working",
};

/** A catalog that answers, and whose sound and pictures do not come: Audius on 2026-12-02. */
export const soundlessHealth: CatalogHealth = {
  answers: "Working",
  sound: "Down",
  pictures: "Down",
};

/** A catalog that cannot be asked anything. */
export const downHealth: CatalogHealth = { answers: "Down", sound: "Down", pictures: "Down" };
