import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { AppRoute } from "../src/routes.ts";
import { MediaAction } from "../src/services/MediaSession.ts";
import {
  albums,
  featured,
  firstTrack,
  fullAlbum,
  fullArtist,
  fullPlaylist,
  fullTrack,
  secondTrack,
  trending,
} from "./visual/catalog.ts";
import { Answer, type CatalogScript, makeHistoryFake } from "./layers.ts";
import { type Played, played } from "./played.ts";

import "../src/styles.css";

// BACK AND FORWARD, PLAYED

// Every page is found as the listener left it, whichever way they come back
// to it (navigation rule 9): where it was scrolled to on that visit of it,
// from the first frame it is seen in, what is behind it, what takes the focus
// and how the navigation stands beside it (navigation rule 11). The whole app
// on a screen so short that each page has room to scroll.

const other = albums[1]!;
const ALBUM = `/album/${fullAlbum.id}`;
const OTHER = `/album/${other.id}`;
const ARTIST = `/artist/${fullArtist.id}`;

const album = AppRoute.Album({ params: { albumId: fullAlbum.id } });
const artist = AppRoute.Artist({ params: { artistId: fullArtist.id } });

/** Each thing is the one that was asked for. */
const eachItsOwn: CatalogScript = {
  HomeFeed: [Answer.value(featured)],
  NewMusic: [Answer.value(trending)],
  AlbumDetail: [({ albumId }) => Answer.value({ ...fullAlbum, id: albumId })],
  ArtistDetail: [Answer.value(fullArtist)],
  PlaylistDetail: [Answer.value(fullPlaylist)],
  TrackDetail: [({ trackId }) => Answer.value({ ...fullTrack, id: trackId })],
};

/** Long enough for a view transition to end. */
const SETTLE = 450;

beforeEach(() => page.viewport(390, 420));

afterEach(() => page.viewport(414, 896));

const boxOf = (id: string): HTMLElement => {
  const box = document.getElementById(id);
  if (box === null) throw new Error(`${id} is not in the document`);
  return box;
};

const topOf = (id: string): number => boxOf(id).scrollTop;

/** The listener scrolls a page, which has the room for it. */
const scroll = (app: Played, id: string, top: number) =>
  Effect.gen(function* () {
    expect(boxOf(id).scrollHeight - boxOf(id).clientHeight).toBeGreaterThanOrEqual(top);
    boxOf(id).scrollTop = top;
    yield* app.rest;
    expect(topOf(id)).toBe(top);
  });

const open = (app: Played, path: string) => app.press(`main a[href="${path}"]`);

/** A move that leads to the page `id`, which stands at `top` in every frame it is on screen in. */
const goTo = (app: Played, by: number, id: string, top: number) =>
  Effect.gen(function* () {
    const seen = new Set<number>();
    const following = { on: true };
    const follow = (): void => {
      const box = document.getElementById(id);
      if (box !== null && !box.hasAttribute("inert")) seen.add(box.scrollTop);
      if (following.on) requestAnimationFrame(follow);
    };
    const wasOnScreen = !(document.getElementById(id)?.hasAttribute("inert") ?? true);
    // NOTE: a page of the same kind gives way to it, so what was on screen
    // before the move is no frame of the page it leads to.
    const starts = wasOnScreen
      ? new Promise<void>((resolve) => setTimeout(resolve, SETTLE / 2)).then(follow)
      : Promise.resolve().then(follow);
    yield* app.go(by);
    yield* Effect.promise(() => starts);
    following.on = false;
    expect(boxOf(id).hasAttribute("inert")).toBe(false);
    expect([...seen]).toEqual([top]);
  });

const playedAt = (
  at: Parameters<typeof played>[0],
  then: Parameters<typeof played>[2],
  script: CatalogScript = {},
) => played(at, { ...eachItsOwn, ...script }, then, SETTLE);

/** The app loaded again at an artist's page, with a playlist's behind it and an album's ahead. */
const loadedAgain = () => {
  const history = makeHistoryFake(`/playlist/${fullPlaylist.id}`);
  const state = (index: number) => ({ "@effect/ui": { index } });
  history.replace(`/playlist/${fullPlaylist.id}`, state(4));
  history.push(ARTIST, state(5));
  history.push(ALBUM, state(6));
  history.go(-1);
  return history;
};

describe("a page gone back or forward to is where it was left", () => {
  test("a section", () =>
    playedAt("/", (app) =>
      Effect.gen(function* () {
        yield* scroll(app, "home-page", 150);
        yield* app.press('nav a[href="/new"]');
        yield* scroll(app, "new-page", 220);
        yield* goTo(app, -1, "home-page", 150);
        yield* goTo(app, 1, "new-page", 220);
      }),
    ));

  test("an album, from its list", () =>
    playedAt("/new", (app) =>
      Effect.gen(function* () {
        yield* scroll(app, "new-page", 220);
        yield* open(app, ALBUM);
        yield* scroll(app, "album-page", 180);
        const left = boxOf("album-page");
        yield* goTo(app, -1, "new-page", 220);
        yield* goTo(app, 1, "album-page", 180);
        // It was kept, with its pictures painted.
        expect(boxOf("album-page")).toBe(left);
      }),
    ));

  test("an album, from an artist's page, which is there to go back to again", () =>
    playedAt("/", (app) =>
      Effect.gen(function* () {
        yield* open(app, ARTIST);
        yield* scroll(app, "artist-page", 200);
        const left = boxOf("artist-page");
        yield* open(app, ALBUM);
        yield* scroll(app, "album-page", 180);
        expect(app.model().trail).toEqual([AppRoute.Home(), artist]);

        yield* goTo(app, -1, "artist-page", 200);
        expect(app.model().trail).toEqual([AppRoute.Home()]);
        yield* goTo(app, 1, "album-page", 180);
        expect(app.model().trail).toEqual([AppRoute.Home(), artist]);
        expect(boxOf("artist-page")).toBe(left);
        yield* goTo(app, -1, "artist-page", 200);
        expect(app.model().trail).toEqual([AppRoute.Home()]);
      }),
    ));

  test("by several entries at once", () =>
    playedAt("/", (app) =>
      Effect.gen(function* () {
        yield* scroll(app, "home-page", 150);
        yield* open(app, ARTIST);
        yield* scroll(app, "artist-page", 200);
        yield* open(app, ALBUM);
        yield* scroll(app, "album-page", 180);

        yield* goTo(app, -2, "home-page", 150);
        expect(app.model().trail).toEqual([]);
        // The focus is on what led on from here, the artist, though the album has a tile here too.
        expect(app.find(`#home-page a[href="${ALBUM}"]`)).toBeDefined();
        expect(document.activeElement?.getAttribute("href")).toBe(ARTIST);
        yield* goTo(app, 2, "album-page", 180);
        expect(app.model().trail).toEqual([AppRoute.Home(), artist]);
        yield* goTo(app, -1, "artist-page", 200);
      }),
    ));

  /** An album's page left at 150, Home, and an artist's page left at 120. */
  const toArtist = (app: Played) =>
    Effect.gen(function* () {
      yield* scroll(app, "album-page", 150);
      yield* app.press('nav a[href="/"]');
      yield* open(app, ARTIST);
      yield* scroll(app, "artist-page", 120);
    });

  test("two albums with an artist between, though one album is kept at a time", () =>
    playedAt(ALBUM, (app) =>
      Effect.gen(function* () {
        yield* toArtist(app);
        yield* open(app, OTHER);
        expect(topOf("album-page")).toBe(0);
        yield* scroll(app, "album-page", 60);

        yield* goTo(app, -1, "artist-page", 120);
        yield* goTo(app, -2, "album-page", 150);
        yield* goTo(app, 2, "artist-page", 120);
        yield* goTo(app, 1, "album-page", 60);
        // From one straight to the other.
        yield* app.go(-3);
        expect(app.model().route).toEqual(album);
        expect(topOf("album-page")).toBe(150);
        yield* app.go(3);
        expect(app.model().trail).toEqual([album, AppRoute.Home(), artist]);
        expect(topOf("album-page")).toBe(60);
      }),
    ));

  test("each visit of one album, which is both behind the artist and ahead", () =>
    playedAt(ARTIST, (app) =>
      Effect.gen(function* () {
        yield* open(app, ALBUM);
        yield* scroll(app, "album-page", 150);
        yield* app.press('nav a[href="/"]');
        // It is found as it stands, and is another visit of it from here.
        yield* open(app, ALBUM);
        expect(topOf("album-page")).toBe(150);
        yield* scroll(app, "album-page", 60);
        expect(app.model().trail).toEqual([artist, album, AppRoute.Home()]);

        // Home has the album behind it and ahead of it: only the place tells which.
        yield* app.go(-1);
        expect(app.model().trail).toEqual([artist, album]);
        yield* goTo(app, 1, "album-page", 60);
        expect(app.model().trail).toEqual([artist, album, AppRoute.Home()]);
        yield* app.go(-1);
        yield* goTo(app, -1, "album-page", 150);
        expect(app.model().trail).toEqual([artist]);
        yield* app.go(1);
        yield* goTo(app, 1, "album-page", 60);
        yield* app.go(-2);
        expect(topOf("album-page")).toBe(150);
        yield* app.go(2);
        expect(topOf("album-page")).toBe(60);
        expect(app.model().trail).toEqual([artist, album, AppRoute.Home()]);
      }),
    ));
});

describe("a page left without being scrolled", () => {
  test("is found where it stood, though no scroll ever said so", () =>
    playedAt(ARTIST, (app) =>
      Effect.gen(function* () {
        yield* open(app, ALBUM);
        yield* scroll(app, "album-page", 150);
        yield* app.press('nav a[href="/"]');
        // Another visit, which opens where the album stands and is left as it is.
        yield* open(app, ALBUM);
        expect(topOf("album-page")).toBe(150);
        yield* app.press('nav a[href="/"]');
        yield* goTo(app, -1, "album-page", 150);
      }),
    ));
});

describe("an entry the player rewrote for another track", () => {
  test("opens at its top, whatever the page that was there before was left at", () =>
    playedAt("/new", (app) =>
      Effect.gen(function* () {
        const system = (key: "Previous" | "Next") =>
          Effect.andThen(
            Effect.sync(() => {
              // Later than this, Previous would take the track back to its start.
              app.fakes.engine.say({ phase: "Sounding", positionSeconds: 1 });
              expect(app.fakes.mediaSession.use(MediaAction.pressed(key))).toBe(true);
            }),
            app.rest,
          );
        const row = (id: string) => `#new-page [data-track="${id}"]`;
        const [first, second] = [firstTrack, secondTrack].map(({ id }) =>
          AppRoute.Track({ params: { trackId: id } }),
        );

        // The second track plays, and the first one's own page is left scrolled.
        yield* app.press(`${row(secondTrack.id)} [data-row-play]`);
        yield* app.press(`${row(firstTrack.id)} [aria-haspopup="menu"]`);
        yield* Effect.sync(() => {
          const items = document.querySelectorAll<HTMLElement>('[role="menuitem"]');
          [...items].find(({ textContent }) => textContent.includes("Song details"))?.click();
        });
        yield* app.rest;
        expect(app.model().route).toEqual(first);
        yield* scroll(app, "track-page", 60);

        // The first plays, so its page is the player, which goes on to the second.
        yield* system("Previous");
        expect(document.getElementById("player-sheet")).not.toBeNull();
        yield* system("Next");
        expect(app.model().route).toEqual(second);
        expect(app.history.entries()).toEqual(["/new", `/track/${secondTrack.id}`]);

        // Back on New the first plays, so that entry is the second one's own page.
        yield* app.go(-1);
        yield* system("Previous");
        yield* goTo(app, 1, "track-page", 0);
        expect(app.model().route).toEqual(second);
        expect(document.getElementById("player-sheet")).toBeNull();
      }),
    ));
});

describe("a link chosen while a page gone forward to is on its way", () => {
  test("leaves the page on screen where it stands, at an entry of its own", () =>
    playedAt(
      loadedAgain(),
      (app) =>
        Effect.gen(function* () {
          yield* scroll(app, "artist-page", 200);
          yield* app.go(1);
          expect(app.model().awaiting).toMatchObject({ _tag: "Arrival", route: album });
          yield* open(app, OTHER);
          expect(app.history.entries().slice(1)).toEqual([ARTIST, ALBUM, ARTIST]);
          expect(topOf("artist-page")).toBe(200);

          yield* app.wait(1000);
          expect(app.model().route).toEqual(AppRoute.Album({ params: { albumId: other.id } }));
          expect(app.model().trail).toEqual([artist, album, artist]);
          yield* goTo(app, -1, "artist-page", 200);
          expect(app.model().trail).toEqual([artist, album]);
        }),
      {
        AlbumDetail: [
          ({ albumId }) => Answer.later("1 second", Answer.value({ ...fullAlbum, id: albumId })),
        ],
      },
    ));
});

describe("a link chosen while a page gone back to is on its way", () => {
  test("leaves the page on screen where it stands, though it is no longer behind", () => {
    const history = makeHistoryFake(`/playlist/${fullPlaylist.id}`);
    const state = (index: number) => ({ "@effect/ui": { index } });
    history.replace(`/playlist/${fullPlaylist.id}`, state(4));
    history.push(ALBUM, state(5));
    history.push(ARTIST, state(6));
    return playedAt(
      history,
      (app) =>
        Effect.gen(function* () {
          yield* scroll(app, "artist-page", 200);
          yield* app.go(-2);
          expect(app.model().awaiting).toMatchObject({ _tag: "Arrival", at: 4 });
          expect(app.model().trail).toEqual([]);

          // The artist's page is given the entry after the playlist's, two before its own.
          yield* open(app, OTHER);
          expect(app.history.entries()).toEqual([`/playlist/${fullPlaylist.id}`, ARTIST]);
          expect(app.model()).toMatchObject({ route: artist, at: 5 });
          expect(topOf("artist-page")).toBe(200);
        }),
      {
        PlaylistDetail: [Answer.unanswered],
        AlbumDetail: [Answer.unanswered],
      },
    );
  });
});

describe("a link chosen after going back", () => {
  test("takes the place of what was ahead, and opens its page at the top", () =>
    playedAt("/new", (app) =>
      Effect.gen(function* () {
        yield* open(app, ALBUM);
        yield* scroll(app, "album-page", 180);
        yield* goTo(app, -1, "new-page", 0);
        // The same album, chosen again: nothing of the visit gone back from is left.
        yield* open(app, ALBUM);
        expect(topOf("album-page")).toBe(0);
        expect(app.model().trail).toEqual([AppRoute.New()]);
        yield* goTo(app, -1, "new-page", 0);
        yield* goTo(app, 1, "album-page", 0);

        yield* scroll(app, "album-page", 90);
        yield* goTo(app, -1, "new-page", 0);
        yield* open(app, OTHER);
        expect(app.history.entries()).toEqual(["/new", OTHER]);
        expect(topOf("album-page")).toBe(0);
        yield* goTo(app, -1, "new-page", 0);
        yield* goTo(app, 1, "album-page", 0);
      }),
    ));
});

describe("what there was before the app was loaded again", () => {
  const playlist = AppRoute.Playlist({ params: { playlistId: fullPlaylist.id } });

  test("is placed as it is come to, and kept from then on", () =>
    playedAt(loadedAgain(), (app) =>
      Effect.gen(function* () {
        expect(app.model().trail).toEqual([]);
        yield* scroll(app, "artist-page", 200);
        yield* goTo(app, 1, "album-page", 0);
        expect(app.model().trail).toEqual([artist]);
        yield* scroll(app, "album-page", 180);
        yield* goTo(app, -1, "artist-page", 200);
        yield* goTo(app, -1, "playlist-page", 0);
        expect(app.model().trail).toEqual([]);
        yield* scroll(app, "playlist-page", 90);
        yield* goTo(app, 2, "album-page", 180);
        expect(app.model().trail).toEqual([playlist, artist]);
        yield* goTo(app, -2, "playlist-page", 90);
      }),
    ));

  test("a page still on its way leaves the one on screen where it stands, whichever way the listener goes on", () =>
    playedAt(
      loadedAgain(),
      (app) =>
        Effect.gen(function* () {
          yield* scroll(app, "artist-page", 200);
          yield* app.go(-1);
          expect(app.model().awaiting).toMatchObject({ _tag: "Arrival", route: playlist });
          expect(topOf("artist-page")).toBe(200);
          yield* goTo(app, 1, "artist-page", 200);
          expect(app.model().awaiting._tag).toBe("Nothing");

          yield* app.go(-1);
          yield* scroll(app, "artist-page", 210);
          yield* app.wait(1000);
          expect(app.model().route).toEqual(playlist);
          expect(topOf("playlist-page")).toBe(0);
          yield* goTo(app, 1, "artist-page", 210);
          expect(app.model().trail).toEqual([playlist]);
        }),
      { PlaylistDetail: [Answer.later("1 second", Answer.value(fullPlaylist))] },
    ));
});

describe("a page gone forward to", () => {
  /** The first track is played on New, so there is an island for the navigation to make room for. */
  const playing = (app: Played) =>
    Effect.gen(function* () {
      yield* app.press(`#new-page [data-track="${firstTrack.id}"] [data-row-play]`);
      app.fakes.engine.say({ phase: "Sounding", maybeDurationSeconds: Option.some(214) });
      yield* app.rest;
    });

  test("takes the focus, with the navigation as it stood beside it, as a page gone back to has it", () =>
    playedAt("/new", (app) =>
      Effect.gen(function* () {
        yield* playing(app);
        yield* open(app, ALBUM);
        expect(app.model().navigation).toBe("Open");
        yield* scroll(app, "album-page", 180);
        yield* goTo(app, -1, "new-page", 0);
        expect(app.model().navigation).toBe("Open");
        expect(document.activeElement?.getAttribute("href")).toBe(ALBUM);

        yield* goTo(app, 1, "album-page", 180);
        expect(app.model().navigation).toBe("Minimized");
        expect(document.activeElement?.id).toBe("album-page");
      }),
    ));

  test("and so has a section, which a link would have shown with the navigation whole", () =>
    playedAt("/new", (app) =>
      Effect.gen(function* () {
        yield* playing(app);
        yield* app.press('nav a[href="/"]');
        yield* scroll(app, "home-page", 150);
        yield* goTo(app, -1, "new-page", 0);
        expect(app.model().navigation).toBe("Open");
        yield* goTo(app, 1, "home-page", 150);
        expect(app.model().navigation).toBe("Minimized");
      }),
    ));
});
