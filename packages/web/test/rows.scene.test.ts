import { TrackId } from "@bafle/domain/Catalog/Track";
import { describe, expect, it } from "@effect/vitest";
import { Component, UiSchema } from "@effect/ui";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { Menu, MenuEvents } from "@effect/ui-kit";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as Scope from "effect/Scope";
import { rowMenuId } from "../src/components/RowMenu.ts";
import { TurnRow } from "../src/components/Turning.ts";
import { AlbumPageNoDeps } from "../src/pages/AlbumPage.ts";
import { ArtistPageNoDeps } from "../src/pages/ArtistPage.ts";
import { GenrePageNoDeps } from "../src/pages/GenrePage.ts";
import { HomePageNoDeps } from "../src/pages/HomePage.ts";
import { NewPageNoDeps } from "../src/pages/NewPage.ts";
import { PlaylistPageNoDeps } from "../src/pages/PlaylistPage.ts";
import { SearchPageNoDeps, ShowSearchFromTop } from "../src/pages/SearchPage.ts";
import { StationPageNoDeps } from "../src/pages/StationPage.ts";
import { ROWS_AT_REST, ROW_EVENTS, type RowsOf } from "../src/pages/rows.ts";
import { PlayerProvider, PlayerProviderMessage } from "../src/player/PlayerProvider.ts";
import { AppRoute, addressOf } from "../src/routes.ts";
import {
  explicitTrack,
  featured,
  found,
  fullAlbum,
  fullArtist,
  fullGenre,
  fullPlaylist,
  fullStation,
  silentTrack,
  track,
  trending,
} from "./catalogFixtures.ts";

// A ROW AND ITS MENU, AS SCENES

// What a row of New's list shows and says of the pages it leads to and of its
// track queued, and what its menu offers (navigation rules 6 and 7, playback
// rule 12); and what every page that lists songs does with what its rows say,
// since each hears them itself. What each row is told is in `rows.test.ts`,
// and how its menu opens and closes in `kit.test.ts`.

const tracks = [track, explicitTrack, silentTrack];
const songPage = addressOf(AppRoute.Track({ params: { trackId: track.id } }));
const albumPage = addressOf(AppRoute.Album({ params: { albumId: track.album.id } }));
const asked = { [track.album.id]: { from: "New", trackId: track.id } };

const item = HtmlLocator.role("menuitem");
const control = (trackId: string) => Locator.attr("id", `${rowMenuId("New", trackId)}-button`);

/** New's list, told `rows`, with the menu of `openOn`'s row open, and with a track playing or none. */
const list = (
  rows: Partial<RowsOf>,
  { openOn, playing }: { openOn?: string; playing?: TrackId } = {},
) =>
  Effect.map(
    HtmlScene.make(NewPageNoDeps, {
      presence: "OnScreen",
      opening: null,
      failed: null,
      refusal: null,
      rows: {
        ...ROWS_AT_REST,
        ...rows,
        openMenu: openOn === undefined ? null : rowMenuId("New", openOn),
      },
    }),
    (s) =>
      s
        .shared(PlayerProvider, {
          playingTrackId: playing ?? null,
          playingStatus: playing === undefined ? "Elsewhere" : "Sounding",
          canQueue: playing !== undefined,
        })
        .loaded("trending", { ...trending, tracks }),
  );

type Drawn = { all: (locator: Locator.Locator) => ReadonlyArray<Locator.Node> };

/** What each item of the menu that is open says, in order. */
const itemsOf = (s: Drawn) => s.all(item).map(Locator.textOf);

/** How many marks turn in each of what `locator` finds, in order. */
const spinners = (s: Drawn, locator: Locator.Locator): ReadonlyArray<number> =>
  s
    .all(locator)
    .map(
      (each) =>
        Locator.elements(each).filter((piece) => piece.attrs?.["class"]?.includes("animate-spin"))
          .length,
    );

describe("what a row's menu offers", () => {
  it.effect(
    "before anything is played, the album and the song's page, and nothing of a queue",
    () =>
      Effect.gen(function* () {
        const s = yield* list({}, { openOn: track.id });
        expect(itemsOf(s)).toEqual(["Go to album", "Song details"]);
        s.expect(control(track.id)).toHaveAccessibleName(`More: ${track.title}`);
      }),
  );

  it.effect("once something plays, another track can be queued: next, or after the rest", () =>
    Effect.gen(function* () {
      const s = yield* list({}, { openOn: explicitTrack.id, playing: track.id });
      expect(itemsOf(s)).toEqual(["Play next", "Add to queue", "Go to album", "Song details"]);
    }),
  );

  it.effect(
    "the track the player holds is not queued behind itself, nor one with nothing to play",
    () =>
      Effect.gen(function* () {
        for (const openOn of [track.id, silentTrack.id]) {
          const s = yield* list({}, { openOn, playing: track.id });
          expect(itemsOf(s)).toEqual(["Go to album", "Song details"]);
        }
      }),
  );
});

describe("what a row says of the pages it asked for", () => {
  it.effect("on its way: its control is busy, and its item turns", () =>
    Effect.gen(function* () {
      const s = yield* list({ opening: songPage }, { openOn: track.id });
      s.expect(control(track.id))
        .toHaveAttributes({ "aria-busy": "true" })
        .expect(control(explicitTrack.id))
        .toHaveAttributes({ "aria-busy": "false" })
        .expect(Locator.attr("data-item-state"))
        .toHaveAttributes({ "data-item-state": "opening" })
        .expect(Locator.text("Opening…"))
        .toHaveAttributes({ role: "status" });
      // The mark that turns is the item's: the row's control keeps its dots.
      expect(spinners(s, item)).toEqual([0, 1]);
      expect(spinners(s, control(track.id))).toEqual([0]);

      // With the menu closed, the row's control turns in its place.
      const closed = yield* list({ opening: songPage });
      expect(spinners(closed, control(track.id))).toEqual([1]);
    }),
  );

  it.effect("its album on its way is said as the album's", () =>
    Effect.gen(function* () {
      const s = yield* list({ opening: albumPage, albumRows: asked });
      s.expect(Locator.text("Opening the album…")).toHaveAttributes({
        role: "status",
        class: "sr-only",
      });
    }),
  );

  it.effect(
    "its song and its album both failed: each says so on its own item, which tries again",
    () =>
      Effect.gen(function* () {
        const s = yield* list(
          {
            refused: { [songPage]: "CatalogUnavailable", [albumPage]: "Unreachable" },
            albumRows: asked,
          },
          { openOn: track.id },
        );
        s.expect(Locator.attr("data-item-state", "failed")).toHaveCount(2);
        expect(itemsOf(s)).toEqual([
          expect.stringMatching(/^Go to album.*Check your connection\. Tap to try again\.$/),
          expect.stringMatching(/^Song details.*not answering right now\. Tap to try again\.$/),
        ]);
        s.expect(Locator.attr("data-amiss")).toHaveCount(1);
        // Said to assistive technology, with no line and no control of its own.
        s.expect(HtmlLocator.role("button", { name: /Try again/ }))
          .toBeAbsent()
          .expect(Locator.text("This album could not be opened."))
          .toHaveAttributes({ role: "status", class: "sr-only" });
      }),
  );

  it.effect(
    "neither is to be had: the row keeps its control, which lists both as not available",
    () =>
      Effect.gen(function* () {
        const rows = {
          refused: { [songPage]: "Missing", [albumPage]: "Missing" },
          albumRows: asked,
        } as const;
        const s = yield* list(rows, { openOn: track.id });
        s.expect(Locator.text("This song is not available. This album is not available."))
          .toExist()
          .expect(Locator.attr("data-item-state", "not-available"))
          .toHaveCount(2);
        s.expect(Locator.attr("aria-disabled", "true")).toHaveCount(2);
        // Every other row on that album offers it no longer.
        const other = yield* list(rows, { openOn: silentTrack.id });
        expect(itemsOf(other)).toEqual(["Song details"]);
      }),
  );
});

it.effect("a track queued from its row is said and ticked on that row alone, for its moment", () =>
  Effect.gen(function* () {
    const queued = { from: "New", trackId: explicitTrack.id, place: "Next" } as const;
    const s = yield* list({ queued }, { playing: track.id });
    s.expect(Locator.text("Plays next.")).toHaveAttributes({ role: "status", class: "sr-only" });
    const mark = (trackId: string) => s.get(Locator.inside(control(trackId), Locator.tag("svg")));
    expect(mark(explicitTrack.id)).toHaveProperty(
      "attrs.class",
      expect.stringContaining("text-accent"),
    );
    expect(mark(track.id)).toHaveProperty(
      "attrs.class",
      expect.not.stringContaining("text-accent"),
    );
    const last = yield* list({ queued: { ...queued, place: "Last" } }, { playing: track.id });
    last.expect(Locator.text("Added to the queue.")).toExist();
    const elsewhere = yield* list({ queued: { ...queued, from: "Search" } });
    elsewhere.expect(Locator.text("Plays next.")).toBeAbsent();
  }),
);

// WHAT EVERY PAGE DOES WITH WHAT ITS ROWS SAY

// NOTE: more songs than Search shows first, so that the one pressed is in its
// second list of songs: what becomes the queue is all that was found.
const songs = Array.from({ length: 6 }, (_, index) => ({
  ...track,
  id: TrackId.make(`tr-row-${index}`),
}));
const [playing, , , , , pressed] = songs;

type PageScene = Effect.Effect<HtmlScene.Steps.Any, never, Scope.Scope>;

const rowsProps = { presence: "OnScreen", refusal: null, rows: ROWS_AT_REST } as const;
const tiles = { opening: null, failed: null } as const;

/** Every page that lists songs, with those songs on it. */
const PAGES_WITH_ROWS: ReadonlyArray<Readonly<{ from: string; page: PageScene }>> = [
  {
    from: "New",
    page: Effect.map(HtmlScene.make(NewPageNoDeps, { ...rowsProps, ...tiles }), (s) =>
      s.loaded("trending", { ...trending, tracks: songs }),
    ),
  },
  {
    from: "Search",
    page: Effect.map(
      HtmlScene.make(SearchPageNoDeps, { ...rowsProps, ...tiles, text: "daft", keptTerm: null }),
      (s) =>
        s
          .loaded("results", { term: "daft", results: { ...found, tracks: songs } })
          .expectMount(ShowSearchFromTop({ docked: true, onScreen: true })),
    ),
  },
  {
    from: "Album",
    page: Effect.map(
      HtmlScene.make(AlbumPageNoDeps, { ...rowsProps, albumId: fullAlbum.id }),
      (s) => s.loaded("album", Option.some({ ...fullAlbum, tracks: songs })),
    ),
  },
  {
    from: "Artist",
    page: Effect.map(
      HtmlScene.make(ArtistPageNoDeps, { ...rowsProps, ...tiles, artistId: fullArtist.id }),
      (s) => s.loaded("artist", Option.some({ ...fullArtist, topTracks: songs })),
    ),
  },
  {
    from: "Playlist",
    page: Effect.map(
      HtmlScene.make(PlaylistPageNoDeps, { ...rowsProps, playlistId: fullPlaylist.id }),
      (s) => s.loaded("playlist", Option.some({ ...fullPlaylist, tracks: songs })),
    ),
  },
  {
    from: "Genre",
    page: Effect.map(
      HtmlScene.make(GenrePageNoDeps, { ...rowsProps, ...tiles, genreId: fullGenre.id }),
      (s) => s.loaded("genre", Option.some({ ...fullGenre, topTracks: songs })),
    ),
  },
  {
    from: "Station",
    page: Effect.map(
      HtmlScene.make(StationPageNoDeps, { ...rowsProps, stationId: fullStation.id }),
      (s) => s.loaded("station", Option.some({ ...fullStation, tracks: songs })),
    ),
  },
];

/** What each of those pages says to the shell of its rows. */
const RowEvents = UiSchema.TaggedEnum(ROW_EVENTS);

describe("what a page does with what its rows say (playback rules 1 and 12)", () => {
  it.effect.each(PAGES_WITH_ROWS)(
    "$from: plays from a row, opens and closes its menu, queues its track and asks for its pages",
    ({ from, page }) =>
      Effect.gen(function* () {
        if (playing === undefined || pressed === undefined) throw new Error("Too few songs");
        const menuId = rowMenuId(from, pressed.id);
        const s = yield* page;
        s.shared(PlayerProvider, {
          playingTrackId: playing.id,
          playingStatus: "Sounding",
          canQueue: true,
        })
          .click(
            Locator.inside(Locator.attr("data-track", pressed.id), Locator.attr("data-row-play")),
          )
          .sent(
            PlayerProvider,
            PlayerProviderMessage.RequestedTrack({ trackId: pressed.id, list: songs }),
          )
          .childEmit(
            Menu,
            menuId,
            MenuEvents.RequestedOpen({ reason: "trigger-press", triggerId: `${menuId}-button` }),
          )
          .emitted(RowEvents.RequestedOpenRowMenu({ menuId }))
          .props((props: object) => ({
            ...props,
            rows: { ...ROWS_AT_REST, openMenu: menuId },
          }));
        // On the album's own page there is no album to go to.
        expect(itemsOf(s)).toEqual([
          "Play next",
          "Add to queue",
          ...(from === "Album" ? [] : ["Go to album"]),
          "Song details",
        ]);
        if (from !== "Album") {
          s.childEmit(Menu, menuId, MenuEvents.Picked({ value: "OpenAlbum" })).emitted(
            RowEvents.ChoseRowAction({ track: pressed, action: "OpenAlbum" }),
          );
        }
        s.childEmit(Menu, menuId, MenuEvents.Picked({ value: "OpenSong" }))
          .emitted(RowEvents.ChoseRowAction({ track: pressed, action: "OpenSong" }))
          .childEmit(Menu, menuId, MenuEvents.Picked({ value: "AddToQueue" }))
          .sent(
            PlayerProvider,
            PlayerProviderMessage.RequestedEnqueue({ track: pressed, place: "Last" }),
          )
          .emitted(RowEvents.QueuedTrack({ track: pressed, place: "Last" }))
          .childEmit(Menu, menuId, MenuEvents.RequestedClose({ reason: "outside-press" }))
          .emitted(RowEvents.RequestedCloseRowMenu());
      }),
  );
});

it.effect(
  "an arrow of a row that goes on sideways turns that row, and is out of the order of focus",
  () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(HomePageNoDeps, {
        presence: "OnScreen",
        opening: null,
        failed: null,
        refusal: null,
        aboutOpen: false,
      });
      const arrow = Locator.inside(
        Locator.attr("data-way", "onward"),
        Locator.attr("aria-controls", "home-editors-picks-row"),
      );
      s.loaded("home", featured)
        .expect(arrow)
        .toHaveAttributes({ tabindex: "-1" })
        .click(arrow)
        .expectExact(TurnRow.make({ rowId: "home-editors-picks-row", way: "Onward" }))
        .resolve(TurnRow, Component.noop);
    }),
);
