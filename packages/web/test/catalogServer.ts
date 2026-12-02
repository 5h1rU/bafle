import * as Domain from "@alchemy.run/domain";
import { Bafle, BafleHandlers } from "@bafle/domain/Bafle.model";
import { AlbumNotFound } from "@bafle/domain/Catalog/AlbumNotFound.rejection";
import { ArtistNotFound } from "@bafle/domain/Catalog/ArtistNotFound.rejection";
import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import { GenreNotFound } from "@bafle/domain/Catalog/GenreNotFound.rejection";
import { MusicCatalog } from "@bafle/domain/Catalog/MusicCatalog.external";
import { PlaylistNotFound } from "@bafle/domain/Catalog/PlaylistNotFound.rejection";
import { StationNotFound } from "@bafle/domain/Catalog/StationNotFound.rejection";
import { TrackNotFound } from "@bafle/domain/Catalog/TrackNotFound.rejection";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpEffect from "effect/http/HttpEffect";
import * as Layer from "effect/Layer";
import {
  allGenres,
  allStations,
  downHealth,
  featured,
  found,
  fullAlbum,
  fullArtist,
  fullGenre,
  fullPlaylist,
  fullStation,
  fullTrack,
  trending,
  workingHealth,
} from "./catalogFixtures.ts";

// Bafle's Api hosted in memory over a catalog of the test's, and the app's
// client connected to it over plain HTTP with only the network replaced.

/** A catalog that has one of each thing, and answers that it has no other. */
export const WorkingCatalog = MusicCatalog.toLayer(
  Effect.succeed({
    featured: () => Effect.succeed(featured),
    trending: () => Effect.succeed(trending),
    search: () => Effect.succeed(found),
    track: ({ trackId }) =>
      trackId === fullTrack.id
        ? Effect.succeed(fullTrack)
        : Effect.fail(new TrackNotFound({ trackId })),
    album: ({ albumId }) =>
      albumId === fullAlbum.id
        ? Effect.succeed(fullAlbum)
        : Effect.fail(new AlbumNotFound({ albumId })),
    artist: ({ artistId }) =>
      artistId === fullArtist.id
        ? Effect.succeed(fullArtist)
        : Effect.fail(new ArtistNotFound({ artistId })),
    playlist: ({ playlistId }) =>
      playlistId === fullPlaylist.id
        ? Effect.succeed(fullPlaylist)
        : Effect.fail(new PlaylistNotFound({ playlistId })),
    genres: () => Effect.succeed(allGenres),
    genre: ({ genreId }) =>
      genreId === fullGenre.id
        ? Effect.succeed(fullGenre)
        : Effect.fail(new GenreNotFound({ genreId })),
    stations: () => Effect.succeed(allStations),
    station: ({ stationId }) =>
      stationId === fullStation.id
        ? Effect.succeed(fullStation)
        : Effect.fail(new StationNotFound({ stationId })),
    health: () => Effect.succeed(workingHealth),
  }),
);

/** A catalog whose provider cannot answer anything. */
export const BrokenCatalog = MusicCatalog.toLayer(
  Effect.succeed({
    featured: () => Effect.fail(new CatalogUnavailable()),
    trending: () => Effect.fail(new CatalogUnavailable()),
    search: () => Effect.fail(new CatalogUnavailable()),
    track: () => Effect.fail(new CatalogUnavailable()),
    album: () => Effect.fail(new CatalogUnavailable()),
    artist: () => Effect.fail(new CatalogUnavailable()),
    playlist: () => Effect.fail(new CatalogUnavailable()),
    genres: () => Effect.fail(new CatalogUnavailable()),
    genre: () => Effect.fail(new CatalogUnavailable()),
    stations: () => Effect.fail(new CatalogUnavailable()),
    station: () => Effect.fail(new CatalogUnavailable()),
    health: () => Effect.succeed(downHealth),
  }),
);

export type Fetch = typeof globalThis.fetch;

/** The app's client, over the HTTP protocol, with `fetch` as its way to the server. */
export const clientOver = (fetch: Fetch) =>
  ListenerApi.layerClientHttp("https://bafle.test/api").pipe(
    Layer.provide(FetchHttpClient.layer),
    Layer.provide(Layer.succeed(FetchHttpClient.Fetch, fetch)),
  );

/** The client connected to Bafle hosted in memory, reading the given catalog. */
export const connectedTo = (catalog: typeof WorkingCatalog) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const api = yield* ListenerApi;
      const serve = HttpEffect.toWebHandler(api.fetch);
      return clientOver((input, init) => serve(new Request(input, init)));
    }),
  ).pipe(
    Layer.provide(
      Bafle.layer(BafleHandlers).pipe(Layer.provide(Layer.mergeAll(Domain.InMemory, catalog))),
    ),
  );
