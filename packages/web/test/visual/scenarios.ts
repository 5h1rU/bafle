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
import type { Track, TrackId, TrackSummary } from "@bafle/domain/Catalog/Track";
import type { EnginePhase } from "../../src/player/audioEngine.ts";
import {
  allGenres,
  allStations,
  featured,
  firstTrack,
  found,
  foundNoArtist,
  fullAlbum,
  fullArtist,
  fullGenre,
  fullPlaylist,
  fullStation,
  fullTrack,
  secondTrack,
  shortAlbum,
  tracks,
  trending,
} from "./catalog.ts";

// THE APP AS IT IS LOOKED AT

// Each scenario is what happens to the app before its picture is taken: the
// address it is opened at, how the catalog answers what it is asked, and what
// the listener and the engine do then, one after the other. It is plain data
// and names no framework: the driver (`draw.ts`) plays it to the app with a
// catalog and an engine of its own.

/**
 * How the catalog answers one time a query is asked: with a value, that it
 * does not have the thing (a query of one thing only), with its own refusal,
 * or not at all, so that whatever asked is still waiting. The shape is the
 * one the tests' fake catalog takes (`Answer` in `test/layers.ts`).
 */
export type Answer<A> =
  | Readonly<{ _tag: "Value"; value: A }>
  | Readonly<{ _tag: "NotFound" }>
  | Readonly<{ _tag: "Unavailable" }>
  | Readonly<{ _tag: "Unanswered" }>;

export const value = <A>(answered: A): Answer<A> => ({ _tag: "Value", value: answered });
export const missing: Answer<never> = { _tag: "NotFound" };
export const unavailable: Answer<never> = { _tag: "Unavailable" };
export const waiting: Answer<never> = { _tag: "Unanswered" };

/** What each query of Bafle's Api answers with, by the query's own name. */
export type Answers = {
  readonly HomeFeed: FeaturedMusic;
  readonly NewMusic: TrendingMusic;
  readonly GenreList: MusicGenres;
  readonly StationList: RadioStations;
  readonly CatalogSearch: SearchResults;
  readonly TrackDetail: Track;
  readonly AlbumDetail: Album;
  readonly ArtistDetail: Artist;
  readonly PlaylistDetail: Playlist;
  readonly GenreDetail: Genre;
  readonly StationDetail: Station;
};

export type Query = keyof Answers;

/**
 * The answers of each query, in the order it is asked: the first time has
 * the first, the second the second, and every time past the last has the
 * last again. A query with no answers is never answered. A section asked
 * for ahead of the listener is asked like any other, and answered so.
 */
export type CatalogAnswers = { readonly [Name in Query]?: ReadonlyArray<Answer<Answers[Name]>> };

/** What the engine says of the latest order it was given. */
export type EngineSaid = Readonly<{
  phase: EnginePhase;
  positionSeconds: number;
  durationSeconds: number;
  bufferedSeconds: number;
}>;

/** The page a track is played from: its list there is what plays after it. */
export type PlayOrigin =
  | "New"
  | "Search"
  | "Track"
  | "Album"
  | "Artist"
  | "Playlist"
  | "Genre"
  | "Station";

/** What a listener can do from a row's menu, and from the expanded player's. */
export type RowAction = "PlayNext" | "AddToQueue" | "OpenAlbum" | "OpenSong";
export type PlayerAction = "OpenAlbum" | "SongDetails";

/** One thing that happens to the app: something the listener does, or something the engine says. */
export type Step =
  /** A link pressed: a tile, a navigation item, the island. */
  | Readonly<{ step: "PressedLink"; path: string }>
  /** A row pressed, which plays its track from the list it is in. */
  | Readonly<{ step: "PlayedTrack"; trackId: TrackId; from: PlayOrigin }>
  /** The page scrolled down far enough for the navigation to draw back. */
  | Readonly<{ step: "ScrolledDown" }>
  | Readonly<{ step: "ChoseFromRowMenu"; from: PlayOrigin; trackId: TrackId; action: RowAction }>
  | Readonly<{ step: "ChoseFromPlayerMenu"; action: PlayerAction }>
  /** The expanded player turned to its queue. */
  | Readonly<{ step: "OpenedQueue" }>
  /** The queue opened in its column, beside the page, on a desktop's screen. */
  | Readonly<{ step: "OpenedQueueColumn" }>
  | Readonly<{ step: "EngineSaid"; said: EngineSaid }>;

export type Scenario = Readonly<{
  /** Where the app is opened, as a direct link or a reload would open it. */
  url: string;
  catalog: CatalogAnswers;
  /** What happens once the app is open, in order. Each step is taken once the catalog has answered all it answers. */
  steps?: ReadonlyArray<Step>;
}>;

const pressedLink = (path: string): Step => ({ step: "PressedLink", path });

const played = (track: TrackSummary, from: PlayOrigin): Step => ({
  step: "PlayedTrack",
  trackId: track.id,
  from,
});

/** The engine says it sounds, 42 seconds into a track of 214. */
const sounds: Step = {
  step: "EngineSaid",
  said: { phase: "Sounding", positionSeconds: 42, durationSeconds: 214, bufferedSeconds: 120 },
};

/** The scenario with more done after it, and the catalog answering more. */
const then = (
  scenario: Scenario,
  catalog: CatalogAnswers,
  ...steps: ReadonlyArray<Step>
): Scenario => ({
  url: scenario.url,
  catalog: { ...scenario.catalog, ...catalog },
  steps: [...(scenario.steps ?? []), ...steps],
});

const trackPath = (trackId: TrackId): string => `/track/${trackId}`;
const albumPath = `/album/${fullAlbum.id}`;

// SECTIONS

export const home: Scenario = { url: "/", catalog: { HomeFeed: [value(featured)] } };
export const homeWaiting: Scenario = { url: "/", catalog: {} };
export const homeFailed: Scenario = { url: "/", catalog: { HomeFeed: [unavailable] } };
export const homeEmpty: Scenario = {
  url: "/",
  catalog: { HomeFeed: [value({ albums: [], playlists: [], artists: [] })] },
};

export const newMusic: Scenario = { url: "/new", catalog: { NewMusic: [value(trending)] } };
export const newWaiting: Scenario = { url: "/new", catalog: {} };

export const genres: Scenario = { url: "/genres", catalog: { GenreList: [value(allGenres)] } };
export const genresWaiting: Scenario = { url: "/genres", catalog: {} };

export const radio: Scenario = { url: "/radio", catalog: { StationList: [value(allStations)] } };
export const radioWaiting: Scenario = { url: "/radio", catalog: {} };

/** Settings asks nothing of the catalog. */
export const settings: Scenario = { url: "/settings", catalog: {} };

// SEARCH

export const searchEmpty: Scenario = { url: "/search", catalog: {} };
export const searchAsking: Scenario = { url: "/search?q=daft", catalog: {} };
export const searchFound: Scenario = {
  url: "/search?q=daft",
  catalog: { CatalogSearch: [value(found)] },
};
export const searchFoundNoArtist: Scenario = {
  url: "/search?q=daft",
  catalog: { CatalogSearch: [value(foundNoArtist)] },
};
export const searchNothing: Scenario = {
  url: "/search?q=daft",
  catalog: { CatalogSearch: [value({ tracks: [], albums: [], artists: [], playlists: [] })] },
};
export const searchFailed: Scenario = {
  url: "/search?q=daft",
  catalog: { CatalogSearch: [unavailable] },
};

// PAGES

export const track: Scenario = {
  url: trackPath(firstTrack.id),
  catalog: { TrackDetail: [value(fullTrack)] },
};
export const trackWaiting: Scenario = { url: trackPath(firstTrack.id), catalog: {} };
export const trackMissing: Scenario = {
  url: trackPath(firstTrack.id),
  catalog: { TrackDetail: [missing] },
};

/** Home with the first album's tile chosen, and its page on its way: the tile's record is out. */
export const albumOpening: Scenario = then(home, {}, pressedLink(albumPath));
/** The album's page, opened from its tile on Home: Home is behind it. */
export const album: Scenario = then(albumOpening, { AlbumDetail: [value(fullAlbum)] });
/** Home still on screen: the album's tile could not ask for its page, and its record broke. */
export const albumFailedFromTile: Scenario = then(albumOpening, { AlbumDetail: [unavailable] });
export const albumWaiting: Scenario = { url: albumPath, catalog: {} };
export const albumMissing: Scenario = { url: albumPath, catalog: { AlbumDetail: [missing] } };
export const albumFailed: Scenario = { url: albumPath, catalog: { AlbumDetail: [unavailable] } };
export const albumOfOneSong: Scenario = {
  url: `/album/${shortAlbum.id}`,
  catalog: { AlbumDetail: [value(shortAlbum)] },
};

export const artist: Scenario = {
  url: `/artist/${fullArtist.id}`,
  catalog: { ArtistDetail: [value(fullArtist)] },
};
export const artistWaiting: Scenario = { url: `/artist/${fullArtist.id}`, catalog: {} };

export const playlist: Scenario = {
  url: `/playlist/${fullPlaylist.id}`,
  catalog: { PlaylistDetail: [value(fullPlaylist)] },
};
export const playlistWaiting: Scenario = { url: `/playlist/${fullPlaylist.id}`, catalog: {} };

export const genre: Scenario = {
  url: `/genre/${fullGenre.id}`,
  catalog: { GenreDetail: [value(fullGenre)] },
};
export const genreWaiting: Scenario = { url: `/genre/${fullGenre.id}`, catalog: {} };

export const station: Scenario = {
  url: `/station/${fullStation.id}`,
  catalog: { StationDetail: [value(fullStation)] },
};
export const stationWaiting: Scenario = { url: `/station/${fullStation.id}`, catalog: {} };

export const notFound: Scenario = { url: "/nowhere/at/all", catalog: {} };

// THE PLAYER

/** New on screen, its first track sounding: the island is there, and the track's row is marked. */
export const sounding: Scenario = then(newMusic, {}, played(firstTrack, "New"), sounds);

/** The same with the page scrolled down: the navigation drawn back to its circle, the island in its row. */
export const soundingScrolled: Scenario = then(sounding, {}, { step: "ScrolledDown" });

/** The island pressed: the player expanded on the track it holds, with what the catalog knows of it. */
export const expanded: Scenario = then(
  sounding,
  { TrackDetail: [value(fullTrack)] },
  pressedLink(trackPath(firstTrack.id)),
);

export const expandedQueue: Scenario = then(expanded, {}, { step: "OpenedQueue" });

export const expandedDetails: Scenario = then(
  expanded,
  {},
  { step: "ChoseFromPlayerMenu", action: "SongDetails" },
);

/** The queue open beside the page, which is where it opens on a desktop's screen. */
export const queueBeside: Scenario = then(sounding, {}, { step: "OpenedQueueColumn" });

// THE CATALOG NOT ANSWERING

/**
 * Home held, and a refresh behind it that failed: the notice over the
 * page's foot. New was asked for ahead once Home had the screen, so it is
 * held when it is chosen, and Home is held when it is chosen again: the
 * second time Home is asked, the catalog cannot be.
 */
export const homeStale: Scenario = then(
  home,
  { HomeFeed: [value(featured), unavailable], NewMusic: [value(trending)] },
  pressedLink("/new"),
  pressedLink("/"),
);

// PIECES

/** New, with its second song's page asked from its row's menu and the catalog not answering: the row says so. */
export const rowFailed: Scenario = then(
  newMusic,
  { TrackDetail: [unavailable] },
  { step: "ChoseFromRowMenu", from: "New", trackId: secondTrack.id, action: "OpenSong" },
);

const soundingFrom = (playedTrack: TrackSummary): Scenario =>
  then(newMusic, {}, played(playedTrack, "New"), sounds);

/** New, a song sounding whose title and artist fit on the island. */
export const soundingTitleFits: Scenario = soundingFrom(secondTrack);

/** New, a song sounding whose title is too long for the island, and on a phone its artist too: each such line a marquee, at rest. */
export const soundingTitleTravels: Scenario = soundingFrom(tracks[6]!);
