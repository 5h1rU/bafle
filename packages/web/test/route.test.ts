import { AlbumId } from "@bafle/domain/Catalog/Album";
import { ArtistId } from "@bafle/domain/Catalog/Artist";
import { GenreId } from "@bafle/domain/Catalog/Genre";
import { PlaylistId } from "@bafle/domain/Catalog/Playlist";
import { StationId } from "@bafle/domain/Catalog/Station";
import { TrackId } from "@bafle/domain/Catalog/Track";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import { describe, expect, test } from "vite-plus/test";
import { AppRoute, routeToUrl, urlToAppRoute } from "../src/route.ts";
import { url } from "./fixtures.ts";
import { ADDRESSES, type Place } from "./routeTable.ts";

const routeOf = (place: Place): AppRoute =>
  Match.valueTags(place, {
    Home: () => AppRoute.Home(),
    New: () => AppRoute.New(),
    Genres: () => AppRoute.Genres(),
    Radio: () => AppRoute.Radio(),
    Search: ({ term }) => AppRoute.Search({ maybeTerm: Option.fromNullishOr(term) }),
    Track: ({ trackId }) => AppRoute.Track({ trackId: TrackId.make(trackId) }),
    Album: ({ albumId }) => AppRoute.Album({ albumId: AlbumId.make(albumId) }),
    Artist: ({ artistId }) => AppRoute.Artist({ artistId: ArtistId.make(artistId) }),
    Playlist: ({ playlistId }) => AppRoute.Playlist({ playlistId: PlaylistId.make(playlistId) }),
    Genre: ({ genreId }) => AppRoute.Genre({ genreId: GenreId.make(genreId) }),
    Station: ({ stationId }) => AppRoute.Station({ stationId: StationId.make(stationId) }),
    NotFound: ({ path }) => AppRoute.NotFound({ path }),
  });

describe("every address", () => {
  test.each(ADDRESSES)(
    "$given leads where the table says, and is written back as it says",
    (address) => {
      const route = urlToAppRoute(url(address.given));
      expect(route).toEqual(routeOf(address.place));
      expect(routeToUrl(route)).toBe(address.written);
    },
  );

  test.each(ADDRESSES)("the address written for $given leads to the same place", (address) => {
    expect(urlToAppRoute(url(address.written))).toEqual(routeOf(address.place));
  });
});
