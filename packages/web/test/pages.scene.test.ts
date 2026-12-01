import { TrackId } from "@bafle/domain/Catalog/Track";
import { describe, expect, it } from "@effect/vitest";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { UiSchema } from "@effect/ui";
import { Menu, MenuEvents } from "@effect/ui-kit";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as Scope from "effect/Scope";
import { rowMenuId } from "../src/components/RowMenu.ts";
import { AlbumPageEvents, AlbumPageNoDeps } from "../src/pages/AlbumPage.ts";
import { ArtistPageEvents, ArtistPageNoDeps } from "../src/pages/ArtistPage.ts";
import { GenrePageEvents, GenrePageNoDeps } from "../src/pages/GenrePage.ts";
import { HomePageEvents, HomePageNoDeps } from "../src/pages/HomePage.ts";
import { PlaylistPageNoDeps } from "../src/pages/PlaylistPage.ts";
import { StationPageNoDeps } from "../src/pages/StationPage.ts";
import { TrackPageEvents, TrackPageNoDeps } from "../src/pages/TrackPage.ts";
import { DETAIL_EVENTS } from "../src/pages/detail.ts";
import { ROWS_AT_REST } from "../src/pages/rows.ts";
import { PlayerProvider, PlayerProviderMessage } from "../src/player/PlayerProvider.ts";
import { SongDetailsEvents, SongDetailsNoDeps } from "../src/player/SongDetails.ts";
import { AppRoute, addressOf } from "../src/routes.ts";
import {
  album,
  albumOpener,
  artist,
  bareTrack,
  explicitTrack,
  featured,
  fullAlbum,
  fullArtist,
  fullGenre,
  fullPlaylist,
  fullStation,
  fullTrack,
  playlist,
  silentTrack,
  track,
} from "./catalogFixtures.ts";

// HOME AND THE PAGES OF ONE THING, AS SCENES

// Each page's own view, as `sections.scene.test.ts` draws the other sections':
// what it shows before the catalog answers, with what it answered, with
// nothing in it, with none such and with the shell's failure, and what a press
// in it says. What becomes of a press is the shell's
// (`navigation.story.test.ts`).

const ON_SCREEN = { presence: "OnScreen", refusal: null, rows: ROWS_AT_REST } as const;
const NO_TILE = { opening: null, failed: null } as const;

const heading = (name: string) => HtmlLocator.role("heading", { name });
/** A list the Tab key stops at once, a shelf's tiles or a list's songs: a grid, by its name. */
const listOf = (name: string) => HtmlLocator.role("grid", { name });
/** A list that is read and not gone through with the arrows. */
const plainListOf = (name: string) => HtmlLocator.role("list", { name });
const link = (name: string) => HtmlLocator.role("link", { name: new RegExp(name) });
const rowPlay = (trackId: string) =>
  Locator.inside(Locator.attr("data-track", trackId), Locator.attr("data-row-play"));
const placeholders = Locator.attr("aria-hidden", "true");
const tryAgain = HtmlLocator.role("button", { name: "Try again" });

describe("Home", () => {
  const props = { ...NO_TILE, presence: "OnScreen", refusal: null } as const;

  it.effect("opens as its three shelves, titled, and the catalog fills them", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(HomePageNoDeps, props);
      for (const title of ["Editors' picks", "Top playlists", "Top artists"]) {
        s.expect(Locator.text(title)).toExist();
      }
      // Before the catalog has answered, the one link is the way to Settings.
      s.expect(HtmlLocator.role("link")).toHaveAttributes({
        href: "/settings",
        "aria-label": "Settings",
      });

      s.loaded("home", featured)
        .expect(link(album.title))
        .toHaveAttributes({ href: addressOf(albumPage), "aria-busy": "false" })
        .click(link(playlist.title))
        .emitted(
          HomePageEvents.RequestedPage({
            route: AppRoute.Playlist({ params: { playlistId: playlist.id } }),
          }),
        );
    }),
  );

  it.effect("says so in place of its shelves when the catalog has nothing to offer", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(HomePageNoDeps, props);
      s.loaded("home", { albums: [], playlists: [], artists: [] })
        .expect(Locator.text("Top artists"))
        .toBeAbsent()
        .expect(Locator.text("The catalog has nothing to recommend right now."))
        .toExist();
    }),
  );

  it.effect(
    "turns the tile whose page is on its way, and breaks the one whose page could not be asked",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(HomePageNoDeps, {
          ...props,
          opening: addressOf(albumPage),
          failed: addressOf(artistPage),
        });
        s.loaded("home", featured)
          .expect(link(album.title))
          .toHaveAttributes({ "aria-busy": "true" })
          .expect(Locator.attr("data-artist-tile", artist.id))
          .toHaveText(/Couldn’t load.*Try again/)
          // Heard after its own words: pressed, the tile is the way to try again.
          .expect(
            Locator.inside(
              Locator.attr("data-artist-tile", artist.id),
              Locator.text("Could not open. Activate to try again."),
            ),
          )
          .toHaveAttributes({ class: "sr-only" })
          .expect(link(playlist.title))
          .toHaveAttributes({ "aria-busy": "false" });
      }),
  );

  it.effect(
    "says why it could not be asked, with the way to try again, and asks nothing meanwhile",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(HomePageNoDeps, { ...props, refusal: "Unreachable" });
        expect(s.queryInfo.map(({ args }) => args)).toEqual([undefined]);
        s.expect(Locator.text("Check your connection"))
          .toExist()
          .click(tryAgain)
          .emitted(HomePageEvents.RequestedTryAgain());
      }),
  );
});

const albumPage = AppRoute.Album({ params: { albumId: album.id } });
const artistPage = AppRoute.Artist({ params: { artistId: artist.id } });

describe("an album's page", () => {
  const props = { ...ON_SCREEN, albumId: album.id };

  it.effect("stands in its shape, under the list's real title, until the catalog answers", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(AlbumPageNoDeps, props);
      s.expect(heading("Album"))
        .toExist()
        .expect(heading("Songs"))
        .toExist()
        .expect(Locator.attr("data-track"))
        .toBeAbsent()
        .keepPending("album");
    }),
  );

  it.effect(
    "shows its cover, title, artist, year and how many songs, over the songs in order",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(AlbumPageNoDeps, props);
        s.loaded("album", Option.some(fullAlbum))
          .expect(heading(album.title))
          .toExist()
          .expect(Locator.tag("time"))
          .toHaveText("2001")
          .expect(Locator.text("3 songs"))
          .toExist()
          .expect(Locator.attr("src", "https://img.test/al-1/small.jpg"))
          .toExist()
          .expect(Locator.attr("src", "https://img.test/al-1/large.jpg"))
          .toExist();
        const songs = listOf("Songs");
        s.expect(Locator.inside(songs, Locator.attr("data-track")))
          .toHaveCount(3)
          // Its order is the album's, and an album's rows have no picture.
          .expect(Locator.inside(songs, Locator.tag("img")))
          .toBeAbsent()
          .expect(Locator.attr("data-track", albumOpener.id))
          .toHaveText(/01.*5:20/s)
          .expect(Locator.attr("data-track", track.id))
          .toHaveText(/02/)
          // A song with nothing to play is no control, and says so.
          .expect(rowPlay(silentTrack.id))
          .toBeAbsent()
          .expect(Locator.text("This song has no audio to play."))
          .toExist()
          // Any of its rows plays the album from there on: nothing plays it whole.
          .expect(HtmlLocator.role("button", { name: /Play album/ }))
          .toBeAbsent();
      }),
  );

  it.effect("a song pressed is sent to the player with the album as its list", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(AlbumPageNoDeps, props);
      s.loaded("album", Option.some(fullAlbum))
        .click(rowPlay(track.id))
        .sent(
          PlayerProvider,
          PlayerProviderMessage.RequestedTrack({ trackId: track.id, list: fullAlbum.tracks }),
        );
    }),
  );

  it.effect("its rows' menus offer the song's details and no album: the listener is there", () =>
    Effect.gen(function* () {
      const menuId = rowMenuId("Album", track.id);
      const s = yield* HtmlScene.make(AlbumPageNoDeps, {
        ...props,
        rows: { ...ROWS_AT_REST, openMenu: menuId },
      });
      s.loaded("album", Option.some(fullAlbum))
        .expect(Locator.text("Song details"))
        .toExist()
        .expect(Locator.text("Go to album"))
        .toBeAbsent()
        .childEmit(Menu, menuId, MenuEvents.Picked({ value: "OpenSong" }))
        .emitted(AlbumPageEvents.ChoseRowAction({ track, action: "OpenSong" }));
    }),
  );

  it.effect("travels as its whole head, whose cover has no name of its own", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(AlbumPageNoDeps, props);
      const flight = `album-cover-${album.id}`;
      s.loaded("album", Option.some(fullAlbum))
        .expect(Locator.attr("data-flight", flight))
        .toHaveCount(1)
        .expect(Locator.inside(Locator.attr("data-flight", flight), heading(album.title)))
        .toExist()
        .expect(Locator.inside(Locator.attr("data-flight", flight), Locator.attr("data-flight")))
        .toBeAbsent();
      // Kept behind another page, it has no name to give.
      s.props({ ...props, presence: "Kept" })
        .expect(Locator.attr("data-flight", flight))
        .toBeAbsent();
    }),
  );

  it.effect("with no songs says so in place of its list", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(AlbumPageNoDeps, props);
      s.loaded("album", Option.some({ ...fullAlbum, tracks: [], releaseDate: null }))
        .expect(Locator.text("0 songs"))
        .toExist()
        .expect(Locator.tag("time"))
        .toBeAbsent()
        .expect(Locator.text("The catalog lists no songs for this album."))
        .toExist();
    }),
  );
});

describe("an artist's page", () => {
  const props = { ...ON_SCREEN, ...NO_TILE, artistId: artist.id };

  it.effect("stands in its shape, under its real titles, until the catalog answers", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ArtistPageNoDeps, props);
      s.expect(heading("Artist"))
        .toExist()
        .expect(Locator.text("Top songs"))
        .toExist()
        .expect(Locator.text("Albums"))
        .toExist()
        .expect(Locator.attr("data-track"))
        .toBeAbsent()
        .keepPending("artist");
    }),
  );

  it.effect("shows their picture and name over their top songs, in order, and their albums", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(ArtistPageNoDeps, props);
      s.loaded("artist", Option.some(fullArtist))
        .expect(heading(artist.name))
        .toExist()
        .expect(Locator.attr("src", "https://img.test/ar-1/small.jpg"))
        .toExist()
        .expect(Locator.attr("data-track", track.id))
        .toHaveText(/1/)
        .expect(Locator.attr("data-track", explicitTrack.id))
        .toHaveText(/2/)
        .click(Locator.inside(listOf("Albums"), HtmlLocator.role("link")))
        .emitted(ArtistPageEvents.RequestedPage({ route: albumPage }))
        .click(rowPlay(track.id))
        .sent(
          PlayerProvider,
          PlayerProviderMessage.RequestedTrack({ trackId: track.id, list: fullArtist.topTracks }),
        );
    }),
  );

  it.effect(
    "with no songs, no albums and no picture says so, with the mark that stands for none",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(ArtistPageNoDeps, props);
        s.loaded("artist", Option.some({ ...fullArtist, picture: null, topTracks: [], albums: [] }))
          .expect(Locator.tag("img"))
          .toBeAbsent()
          .expect(Locator.text("Top songs"))
          .toBeAbsent()
          .expect(Locator.text("The catalog lists no songs or albums for this artist."))
          .toExist();
      }),
  );
});

describe("a playlist's page", () => {
  const props = { ...ON_SCREEN, playlistId: fullPlaylist.id };

  it.effect("stands in its shape, under the list's real title, until the catalog answers", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PlaylistPageNoDeps, props);
      s.expect(heading("Playlist"))
        .toExist()
        .expect(heading("Songs"))
        .toExist()
        .expect(Locator.attr("data-track"))
        .toBeAbsent()
        .keepPending("playlist");
    }),
  );

  it.effect("shows its title and how many songs, over the songs in its own order", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PlaylistPageNoDeps, props);
      s.loaded("playlist", Option.some(fullPlaylist))
        .expect(heading(fullPlaylist.title))
        .toExist()
        .expect(Locator.text(fullPlaylist.curator))
        .toExist()
        .expect(Locator.text("3 songs"))
        .toExist()
        // It is no chart: its rows are not numbered.
        .expect(Locator.tag("ol"))
        .toBeAbsent()
        .expect(Locator.inside(listOf("Songs"), Locator.attr("data-track")))
        .toHaveCount(3)
        // A row's press is sent to the player, with the whole list.
        .click(rowPlay(explicitTrack.id))
        .sent(
          PlayerProvider,
          PlayerProviderMessage.RequestedTrack({
            trackId: explicitTrack.id,
            list: fullPlaylist.tracks,
          }),
        );
    }),
  );

  it.effect("draws the small picture under the larger one, and the mark for none without one", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PlaylistPageNoDeps, props);
      s.loaded("playlist", Option.some({ ...fullPlaylist, tracks: [], picture: album.cover }))
        .expect(Locator.attr("src", "https://img.test/al-1/small.jpg"))
        .toHaveAttributes({ decoding: "sync" })
        .expect(Locator.attr("src", "https://img.test/al-1/medium.jpg"))
        .toHaveAttributes({ decoding: "async" })
        .loaded("playlist", Option.some({ ...fullPlaylist, tracks: [], picture: null }))
        .expect(Locator.tag("img"))
        .toBeAbsent();
    }),
  );

  it.effect("says one song in the singular, and none in place of the list", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PlaylistPageNoDeps, props);
      s.loaded("playlist", Option.some({ ...fullPlaylist, tracks: [track] }))
        .expect(Locator.text("1 song"))
        .toExist()
        .expect(Locator.text("1 songs"))
        .toBeAbsent()
        .loaded("playlist", Option.some({ ...fullPlaylist, tracks: [] }))
        .expect(Locator.text("The catalog lists no songs for this playlist."))
        .toExist();
    }),
  );
});

describe("a station's page", () => {
  const props = { ...ON_SCREEN, stationId: fullStation.id };

  it.effect("stands in its shape, under the list's real title, until the catalog answers", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(StationPageNoDeps, props);
      s.expect(heading("Station"))
        .toExist()
        .expect(heading("Songs"))
        .toExist()
        .expect(Locator.attr("data-track"))
        .toBeAbsent()
        .keepPending("station");
    }),
  );

  it.effect("shows its title and how many songs, over the songs in its own order", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(StationPageNoDeps, props);
      s.loaded("station", Option.some(fullStation))
        .expect(heading(fullStation.title))
        .toExist()
        .expect(Locator.text("3 songs"))
        .toExist()
        // It is no chart: its rows are not numbered.
        .expect(Locator.tag("ol"))
        .toBeAbsent()
        .expect(Locator.inside(listOf("Songs"), Locator.attr("data-track")))
        .toHaveCount(3)
        // A row's press is sent to the player, with the whole list.
        .click(rowPlay(explicitTrack.id))
        .sent(
          PlayerProvider,
          PlayerProviderMessage.RequestedTrack({
            trackId: explicitTrack.id,
            list: fullStation.tracks,
          }),
        );
    }),
  );

  it.effect("draws the small picture under the larger one, and the mark for none without one", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(StationPageNoDeps, props);
      s.loaded("station", Option.some({ ...fullStation, tracks: [], picture: album.cover }))
        .expect(Locator.attr("src", "https://img.test/al-1/small.jpg"))
        .toHaveAttributes({ decoding: "sync" })
        .expect(Locator.attr("src", "https://img.test/al-1/medium.jpg"))
        .toHaveAttributes({ decoding: "async" })
        .loaded("station", Option.some({ ...fullStation, tracks: [], picture: null }))
        .expect(Locator.tag("img"))
        .toBeAbsent();
    }),
  );

  it.effect("says one song in the singular, and none in place of the list", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(StationPageNoDeps, props);
      s.loaded("station", Option.some({ ...fullStation, tracks: [track] }))
        .expect(Locator.text("1 song"))
        .toExist()
        .expect(Locator.text("1 songs"))
        .toBeAbsent()
        .loaded("station", Option.some({ ...fullStation, tracks: [] }))
        .expect(Locator.text("The catalog lists no songs for this station."))
        .toExist();
    }),
  );
});

describe("a genre's page", () => {
  const props = { ...ON_SCREEN, ...NO_TILE, genreId: fullGenre.id };

  it.effect("stands in its shape, under its real titles, until the catalog answers", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GenrePageNoDeps, props);
      s.expect(heading("Genre")).toExist();
      for (const title of ["Top songs", "Top albums", "Top artists", "Top playlists"]) {
        s.expect(Locator.text(title)).toExist();
      }
      s.keepPending("genre");
    }),
  );

  it.effect(
    "shows what is popular in it: its songs, numbered, then albums, artists and playlists",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(GenrePageNoDeps, props);
        s.loaded("genre", Option.some(fullGenre))
          .expect(heading(fullGenre.name))
          .toExist()
          .expect(Locator.inside(Locator.tag("ol"), Locator.attr("data-track")))
          .toHaveCount(2)
          .expect(Locator.inside(listOf("Top albums"), HtmlLocator.role("link")))
          .toHaveAttributes({ href: addressOf(albumPage) })
          .click(Locator.inside(listOf("Top artists"), HtmlLocator.role("link")))
          .emitted(GenrePageEvents.RequestedPage({ route: artistPage }))
          .expect(Locator.inside(listOf("Top playlists"), HtmlLocator.role("link")))
          .toHaveAttributes({ href: `/playlist/${playlist.id}` });
      }),
  );

  it.effect(
    "its songs stand in columns of five at most, as even as they can be, and a few in one",
    () =>
      Effect.gen(function* () {
        const twelve = Array.from({ length: 12 }, (_, index) => ({
          ...track,
          id: TrackId.make(`tr-top-${index}`),
        }));
        const columns = Locator.attr("data-columns");
        const heads = Locator.attr("data-column-head");
        const s = yield* HtmlScene.make(GenrePageNoDeps, props);
        // Twelve songs: three columns of four, and not five, five and two.
        s.loaded("genre", Option.some({ ...fullGenre, topTracks: twelve }))
          .expect(columns)
          .toHaveAttributes({ "data-columns": "3" })
          .expect(columns)
          .toHaveStyle({ "--rows": "4" })
          .expect(heads)
          .toHaveCount(2)
          .expect(Locator.inside(heads, Locator.attr("data-track", "tr-top-4")))
          .toExist()
          .expect(Locator.inside(heads, Locator.attr("data-track", "tr-top-8")))
          .toExist()
          .loaded("genre", Option.some({ ...fullGenre, topTracks: twelve.slice(0, 3) }))
          .expect(columns)
          .toHaveAttributes({ "data-columns": "1" })
          .expect(heads)
          .toBeAbsent();
      }),
  );

  it.effect(
    "leaves out a kind with nothing popular, and says so when there is nothing at all",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(GenrePageNoDeps, props);
        s.loaded("genre", Option.some({ ...fullGenre, albums: [], playlists: [] }))
          .expect(Locator.text("Top artists"))
          .toExist()
          .expect(Locator.text("Top albums"))
          .toBeAbsent()
          .loaded(
            "genre",
            Option.some({ ...fullGenre, topTracks: [], albums: [], artists: [], playlists: [] }),
          )
          .expect(Locator.text("The catalog lists nothing popular in this genre right now."))
          .toExist();
      }),
  );
});

describe("each page of a thing that lists others", () => {
  type PageScene = Effect.Effect<HtmlScene.Steps.Any, never, Scope.Scope>;

  const lost = { ...ON_SCREEN, refusal: "Unreachable" } as const;

  /** Each of those pages told the catalog has no such thing, and told it could not be asked. */
  const PAGES: ReadonlyArray<
    Readonly<{ kind: string; says: string; missing: PageScene; refused: PageScene }>
  > = [
    {
      kind: "Album",
      says: "This album is not available",
      missing: Effect.map(
        HtmlScene.make(AlbumPageNoDeps, { ...ON_SCREEN, albumId: album.id }),
        (s) => s.loaded("album", Option.none()),
      ),
      refused: HtmlScene.make(AlbumPageNoDeps, { ...lost, albumId: album.id }),
    },
    {
      kind: "Artist",
      says: "This artist is not available",
      missing: Effect.map(
        HtmlScene.make(ArtistPageNoDeps, { ...ON_SCREEN, ...NO_TILE, artistId: artist.id }),
        (s) => s.loaded("artist", Option.none()),
      ),
      refused: HtmlScene.make(ArtistPageNoDeps, { ...lost, ...NO_TILE, artistId: artist.id }),
    },
    {
      kind: "Playlist",
      says: "This playlist is not available",
      missing: Effect.map(
        HtmlScene.make(PlaylistPageNoDeps, { ...ON_SCREEN, playlistId: playlist.id }),
        (s) => s.loaded("playlist", Option.none()),
      ),
      refused: HtmlScene.make(PlaylistPageNoDeps, { ...lost, playlistId: playlist.id }),
    },
    {
      kind: "Genre",
      says: "This genre is not available",
      missing: Effect.map(
        HtmlScene.make(GenrePageNoDeps, { ...ON_SCREEN, ...NO_TILE, genreId: fullGenre.id }),
        (s) => s.loaded("genre", Option.none()),
      ),
      refused: HtmlScene.make(GenrePageNoDeps, { ...lost, ...NO_TILE, genreId: fullGenre.id }),
    },
    {
      kind: "Station",
      says: "This station is not available",
      missing: Effect.map(
        HtmlScene.make(StationPageNoDeps, { ...ON_SCREEN, stationId: fullStation.id }),
        (s) => s.loaded("station", Option.none()),
      ),
      refused: HtmlScene.make(StationPageNoDeps, { ...lost, stationId: fullStation.id }),
    },
  ];

  /** What each of them says to the shell when "Try again" is pressed. */
  const { RequestedTryAgain } = UiSchema.TaggedEnum({
    RequestedTryAgain: DETAIL_EVENTS.RequestedTryAgain,
  });

  it.effect.each(PAGES)(
    "$kind: none such says so for good; one that could not be asked, with Try again",
    ({ missing, refused, says }) =>
      Effect.gen(function* () {
        const none = yield* missing;
        none.expect(heading(says)).toExist().expect(HtmlLocator.role("button")).toBeAbsent();

        const failed = yield* refused;
        expect(failed.queryInfo.map(({ args }) => args)).toEqual([undefined]);
        failed
          .expect(Locator.text("Check your connection"))
          .toExist()
          .click(tryAgain)
          .emitted(RequestedTryAgain());
      }),
  );

  it.effect("a genre's picture, at its page's head, travels as a playlist's does", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GenrePageNoDeps, {
        ...ON_SCREEN,
        ...NO_TILE,
        genreId: fullGenre.id,
      });
      s.loaded("genre", Option.some(fullGenre))
        .expect(Locator.attr("data-flight", `genre-picture-${fullGenre.id}`))
        .toHaveStyle({ "view-transition-class": "playlist-picture" });
    }),
  );
});

describe("a track's own page", () => {
  const props = { trackId: track.id, presence: "OnScreen", refusal: null, queued: null } as const;
  const player = (reads: {
    playingTrackId: TrackId | null;
    playingStatus: "Elsewhere" | "Sounding";
    canQueue: boolean;
  }) => reads;

  it.effect("stands in its shape, named, until the catalog answers", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(TrackPageNoDeps, props);
      s.expect(heading("Song"))
        .toExist()
        .expect(placeholders)
        .toExist()
        .expect(HtmlLocator.role("button"))
        .toBeAbsent()
        .keepPending("track");
    }),
  );

  it.effect(
    "shows its title, its album, who is credited and what the catalog knows, and plays it alone",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(TrackPageNoDeps, props);
        s.loaded("track", Option.some(fullTrack))
          .expect(heading(track.title))
          .toExist()
          .expect(Locator.text(album.title))
          .toExist()
          .expect(Locator.inside(plainListOf("Artists"), Locator.tag("li")))
          .toHaveCount(2)
          // One credited has a picture, and the other the mark for none.
          .expect(Locator.inside(plainListOf("Artists"), Locator.tag("img")))
          .toHaveCount(1)
          .expect(Locator.text("3:44"))
          .toExist()
          .expect(Locator.tag("time"))
          .toHaveAttributes({ datetime: "2001-03-12" })
          .expect(Locator.tag("audio"))
          .toBeAbsent()
          // With nothing playing there is no queue to put it in: Play is the one control.
          .expect(HtmlLocator.role("button"))
          .toHaveCount(1)
          .click(HtmlLocator.role("button", { name: `Play: ${track.title}` }));
        expect(s.current.sent).toMatchObject([
          { message: { _tag: "RequestedTrack", trackId: track.id, list: [{ id: track.id }] } },
        ]);
        s.sent(
          PlayerProvider,
          PlayerProviderMessage.RequestedTrack({ trackId: track.id, list: [fullTrack] }),
        );
      }),
  );

  it.effect("leaves out what the catalog does not know, and marks an explicit one", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(TrackPageNoDeps, { ...props, trackId: bareTrack.id });
      s.loaded("track", Option.some(bareTrack))
        .expect(Locator.text("Explicit"))
        .toHaveCount(1)
        .expect(Locator.tag("dt"))
        .toHaveCount(1)
        .expect(Locator.tag("time"))
        .toBeAbsent();
    }),
  );

  it.effect(
    "offers both ways into the queue once another plays, and says for a moment which was taken",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(TrackPageNoDeps, props);
        s.shared(
          PlayerProvider,
          player({ playingTrackId: explicitTrack.id, playingStatus: "Sounding", canQueue: true }),
        )
          .loaded("track", Option.some(fullTrack))
          .click(HtmlLocator.role("button", { name: /Play next/ }))
          .sent(
            PlayerProvider,
            PlayerProviderMessage.RequestedEnqueue({ track: fullTrack, place: "Next" }),
          )
          .emitted(TrackPageEvents.QueuedTrack({ track: fullTrack, place: "Next" }))
          .expect(HtmlLocator.role("button", { name: /Add to queue/ }))
          .toExist();

        // The track that plays cannot be queued behind itself.
        s.shared(
          PlayerProvider,
          player({ playingTrackId: track.id, playingStatus: "Sounding", canQueue: true }),
        )
          .expect(HtmlLocator.role("button", { name: /Play next/ }))
          .toBeAbsent();
      }),
  );

  it.effect("with nothing to play has no control to play it, and says why", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(TrackPageNoDeps, props);
      s.loaded("track", Option.some({ ...fullTrack, previewUrl: null }))
        .expect(HtmlLocator.role("button"))
        .toBeAbsent()
        .expect(Locator.text("no audio to play"))
        .toExist();
    }),
  );

  it.effect(
    "the catalog does not have says so for good; one that could not be asked, with Try again",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(TrackPageNoDeps, props);
        s.loaded("track", Option.none())
          .expect(heading("This song is not available"))
          .toExist()
          .expect(HtmlLocator.role("button"))
          .toBeAbsent();

        const failed = yield* HtmlScene.make(TrackPageNoDeps, {
          ...props,
          refusal: "CatalogUnavailable",
        });
        expect(failed.queryInfo.map(({ args }) => args)).toEqual([undefined]);
        failed.click(tryAgain).emitted(TrackPageEvents.RequestedTryAgain());
      }),
  );
});

describe("the face of the expanded player that says what the catalog knows of the song", () => {
  const props = { trackId: track.id, refusal: null } as const;

  it.effect("says it, or that the catalog has nothing more, with nothing to try again", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(SongDetailsNoDeps, props);
      s.expect(Locator.attr("aria-busy"))
        .toHaveAttributes({ "aria-busy": "true" })
        .loaded("track", Option.some(fullTrack))
        .expect(Locator.attr("aria-busy"))
        .toHaveAttributes({ "aria-busy": "false" })
        .expect(Locator.text(album.title))
        .toExist()
        .expect(Locator.inside(plainListOf("Artists"), Locator.tag("li")))
        .toHaveCount(2)
        .loaded("track", Option.none())
        .expect(Locator.text("The catalog has nothing more about this song."))
        .toExist()
        .expect(HtmlLocator.role("button"))
        .toBeAbsent();
    }),
  );

  it.effect("says in its own place why it could not be asked, with the way to try again", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(SongDetailsNoDeps, { ...props, refusal: "Unreachable" });
      s.expect(Locator.text("The song's details could not load."))
        .toExist()
        .click(tryAgain)
        .emitted(SongDetailsEvents.RequestedTryAgain());
    }),
  );
});
