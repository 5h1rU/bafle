import type { TrackId } from "@bafle/domain/Catalog/Track";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { coverTransitionName } from "../src/components/Artwork.ts";
import { FOCUS_STOP_ATTRIBUTE } from "../src/kit/FocusGroup.ts";
import { THEMES } from "../src/theme/themes.ts";
import { SEARCH_FIELD_ID, SKIP_ID } from "../src/view/documentIds.ts";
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
  trending,
} from "./visual/catalog.ts";
import { soundlessHealth, workingHealth } from "./catalogFixtures.ts";
import { Answer, type CatalogScript } from "./layers.ts";
import { type Played, played } from "./played.ts";

// WHAT IS ON SCREEN, PLAYED

// What the shell draws round the pages and says of them, in the real document:
// the navigation and what it marks, Settings and what is chosen there, what is said to
// assistive technology, the notice, the pages kept behind the one on screen,
// the name each cover travels under, and Search's results kept behind a search
// that could not be asked: what no scene of one component can draw. Where the
// screen goes is in `navigation.story.test.ts`.

beforeAll(() => page.viewport(414, 896));

const ALBUM = `/album/${fullAlbum.id}`;

const everySection: CatalogScript = {
  HomeFeed: [Answer.value(featured)],
  NewMusic: [Answer.value(trending)],
  GenreList: [Answer.value(allGenres)],
  StationList: [Answer.value(allStations)],
};

const homeOnly: CatalogScript = { HomeFeed: [Answer.value(featured)] };

/** An item of the navigation, by where it leads. */
const item = (path: string) => `nav a[href="${path}"]`;

const textOf = (app: Played, selector: string): string => app.find(selector)?.textContent ?? "";

/** Chooses `action` from the menu of the row of `trackId` on the page `pageId`. */
const chooseOn = (
  app: Played,
  pageId: string,
  trackId: string,
  action: string,
): Effect.Effect<void> =>
  Effect.gen(function* () {
    yield* app.press(`#${pageId} [data-track="${trackId}"] [aria-haspopup="menu"]`);
    const chosen = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
      (each) => each.textContent?.includes(action) === true,
    );
    if (chosen === undefined) throw new Error(`No menu offers ${action}`);
    chosen.click();
    yield* app.rest;
  });

/** Takes the choice called `name`, in Settings. */
const choose = (app: Played, name: string): Effect.Effect<void> =>
  Effect.gen(function* () {
    const radio = Array.from(app.container.querySelectorAll<HTMLElement>('[role="radio"]')).find(
      (each) => each.textContent === name,
    );
    if (radio === undefined) throw new Error(`Settings offers no ${name}`);
    radio.click();
    yield* app.rest;
  });

/** What is chosen in the group of Settings that the heading `headingId` names. */
const chosenIn = (app: Played, headingId: string): string | null | undefined =>
  app.container.querySelector(`[aria-labelledby="${headingId}"] [aria-checked="true"]`)
    ?.textContent;

const chooseOnNew = (app: Played, trackId: string, action: string): Effect.Effect<void> =>
  chooseOn(app, "new-page", trackId, action);

describe("the shell", () => {
  test("names the app and leads to its five sections, marking the one on screen", () =>
    played("/", homeOnly, (app) =>
      Effect.sync(() => {
        expect(textOf(app, "header > p")).toBe("Bafle");
        const items = Array.from(app.container.querySelectorAll("nav a"));
        expect(items.map((each) => each.getAttribute("href"))).toEqual([
          "/",
          "/new",
          "/genres",
          "/radio",
          "/search",
        ]);
        expect(items.map((each) => each.getAttribute("aria-current"))).toEqual([
          "page",
          null,
          null,
          null,
          null,
        ]);
      }),
    ));

  test("leads to Settings from the foot of the navigation's column and from every section's head but Search's, each a link", () =>
    played("/", everySection, (app) =>
      Effect.gen(function* () {
        const row = app.find("header #settings-row");
        expect(row?.getAttribute("href")).toBe("/settings");
        expect(row?.closest("nav")).toBeNull();
        expect(row?.getAttribute("aria-current")).toBeNull();
        // Each section's head has the cog, and one alone is in reach at a time.
        for (const [path, pageId] of [
          ["/", "home-page"],
          ["/new", "new-page"],
          ["/genres", "genres-page"],
          ["/radio", "radio-page"],
        ] as const) {
          yield* app.press(item(path));
          const control = app.find("[data-settings-control]");
          expect(control?.closest(`#${pageId} > header`)).not.toBeNull();
          expect(control?.getAttribute("href")).toBe("/settings");
          expect(control?.getAttribute("aria-label")).toBe("Settings");
          expect(app.container.querySelectorAll(`#${pageId} [data-settings-control]`)).toHaveLength(
            1,
          );
        }
        // Search's head is its field: it has none.
        yield* app.press(item("/search"));
        expect(app.find("#search-page")).toBeDefined();
        expect(app.find("[data-settings-control]")).toBeUndefined();
        yield* app.press(item("/new"));

        yield* app.press("#settings-row");
        expect(app.history.entries().at(-1)).toBe("/settings");
        expect(textOf(app, "#settings-page h1")).toBe("Settings");
        expect(app.says()).toBe("Showing Settings");
        expect(document.title).toBe("Settings · Bafle");
        expect(app.find("header #settings-row")?.getAttribute("aria-current")).toBe("page");
        // No item of the menu is the page on screen.
        expect(app.container.querySelectorAll('nav a[aria-current="page"]')).toHaveLength(0);
      }),
    ));

  test("Settings says who made the app at its foot, with links that open beside the app", () =>
    played("/settings", homeOnly, (app) =>
      Effect.sync(() => {
        expect(textOf(app, "#settings-page")).toContain("Made byFelipe Janer");
        const links = Array.from(app.container.querySelectorAll("#settings-page a"));
        expect(links.map((link) => link.getAttribute("href"))).toEqual([
          "https://x.com/5h1rU",
          "https://www.linkedin.com/in/felipejaner",
        ]);
        for (const link of links) {
          expect(link.getAttribute("target")).toBe("_blank");
          expect(link.getAttribute("rel")).toBe("noopener noreferrer");
        }
        // The author comes last: the language and the theme stand over them.
        const headings = Array.from(app.container.querySelectorAll("#settings-page h2"));
        expect(headings.map((heading) => heading.textContent)).toEqual([
          "Language",
          "Theme",
          "Made by",
        ]);
      }),
    ));

  test("the language chosen in Settings is spoken at once, kept on the device and said on the document", () =>
    played("/settings", homeOnly, (app) =>
      Effect.gen(function* () {
        yield* Effect.addFinalizer(() => Effect.sync(() => (document.documentElement.lang = "en")));
        expect(chosenIn(app, "settings-language")).toBe("English");
        yield* choose(app, "Español");
        expect(chosenIn(app, "settings-language")).toBe("Español");
        expect(textOf(app, "#settings-page h1")).toBe("Ajustes");
        expect(textOf(app, "header #settings-row")).toBe("Ajustes");
        expect(document.title).toBe("Ajustes · Bafle");
        expect(document.documentElement.lang).toBe("es");
        expect(app.fakes.preferences.kept).toEqual([{ language: "es" }]);
        // The navigation speaks it, and so does what is said of the page.
        const names = Array.from(app.container.querySelectorAll("nav a"), (each) =>
          each.textContent?.trim(),
        );
        expect(names).toEqual(["Inicio", "Novedades", "Géneros", "Radio", "Buscar"]);
        expect(app.find("nav")?.getAttribute("aria-label")).toBe("Principal");
        expect(app.says()).toBe("Mostrando Ajustes");
        // And a page drawn after it is in it too: its title, its shelves, its controls.
        yield* app.press(item("/"));
        expect(textOf(app, "#home-page h1")).toBe("Inicio");
        expect(
          Array.from(app.container.querySelectorAll("#home-page h2"), (each) => each.textContent),
        ).toEqual(["Selección editorial", "Playlists populares", "Artistas populares"]);
        expect(app.find("#home-page [data-settings-control]")?.getAttribute("aria-label")).toBe(
          "Ajustes",
        );
        expect(app.says()).toBe("Mostrando Inicio");
        expect(document.title).toBe("Inicio · Bafle");
        // What the catalog says stays the catalog's: an album's title is not the app's to translate.
        expect(textOf(app, "#home-page")).toContain(featured.albums[0]?.title);
      }),
    ));

  test("in the language chosen, a page that could not be asked says so, a row names its control, and the player says what plays", () =>
    played("/settings", { NewMusic: [Answer.unavailable, Answer.value(trending)] }, (app) =>
      Effect.gen(function* () {
        yield* Effect.addFinalizer(() => Effect.sync(() => (document.documentElement.lang = "en")));
        yield* choose(app, "Español");
        yield* app.press(item("/new"));
        expect(textOf(app, "#new-page [role=alert]")).toBe(
          "No se pudo cargar Novedades.El catálogo de música no responde en este momento.",
        );
        yield* app.press("#new-page [role=alert] ~ button");
        const row = app.find(`#new-page [data-track="${firstTrack.id}"] [data-row-play]`);
        expect(row?.getAttribute("aria-label")).toBe(
          `Reproducir: ${firstTrack.title} de ${firstTrack.artist.name}, 3:00`,
        );
        expect(
          app
            .find(`#new-page [data-track="${firstTrack.id}"] [aria-haspopup="menu"]`)
            ?.getAttribute("aria-label"),
        ).toBe(`Más: ${firstTrack.title}`);
        yield* app.press(`#new-page [data-track="${firstTrack.id}"] [data-row-play]`);
        expect(app.find("#player")?.getAttribute("aria-label")).toBe("Reproductor");
        expect(app.find("#player a")?.getAttribute("aria-label")).toBe(
          `Abrir el reproductor: ${firstTrack.title} de ${firstTrack.artist.name}`,
        );
      }),
    ));

  test("the theme chosen in Settings is said on the document, which is drawn in it, and kept on the device", () =>
    played("/settings", homeOnly, (app) =>
      Effect.gen(function* () {
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => document.documentElement.removeAttribute("data-theme")),
        );
        expect(chosenIn(app, "settings-theme")).toBe("Aubergine");
        yield* choose(app, "Mango Tango");
        expect(chosenIn(app, "settings-theme")).toBe("Mango Tango");
        expect(document.documentElement.getAttribute("data-theme")).toBe("MangoTango");
        expect(app.fakes.preferences.kept).toEqual([{ theme: "MangoTango" }]);
        // Each theme's picture says its own palette, whatever the page's is.
        const swatches = Array.from(app.container.querySelectorAll("#settings-page [data-theme]"));
        expect(swatches.map((swatch) => swatch.getAttribute("data-theme"))).toEqual(THEMES);
      }),
    ));

  test("says it is launching until the first page has something to show", () =>
    played("/", { HomeFeed: [Answer.later("1 second", Answer.value(featured))] }, (app) =>
      Effect.gen(function* () {
        const launching = () => app.container.querySelector("[data-launching]");
        expect(launching()).not.toBeNull();
        expect(app.says()).toBe("Loading Home");
        yield* app.wait(1000);
        expect(launching()).toBeNull();
        expect(app.says()).toBe("Showing Home");
      }),
    ));

  test("an unknown address gets a page of its own, with a way home", () =>
    played("/nowhere/at-all", homeOnly, (app) =>
      Effect.gen(function* () {
        expect(textOf(app, "main h1")).toBe("Page not found");
        expect(textOf(app, "main")).toContain("Nothing lives at /nowhere/at-all.");
        expect(app.says()).toBe("Showing Page not found");
        yield* app.press('main a[href="/"]');
        expect(app.find("#home-page")).toBeDefined();
      }),
    ));

  test("/track/ names no track: it is tidied to /track, and the page is not found", () =>
    played("/track/", homeOnly, (app) =>
      Effect.sync(() => {
        expect(app.history.entries()).toEqual(["/track"]);
        expect(textOf(app, "main h1")).toBe("Page not found");
        expect(textOf(app, "main")).toContain("Nothing lives at /track.");
        expect(app.says()).toBe("Showing Page not found");
      }),
    ));
});

describe("the document is called after the page on screen", () => {
  test.each([
    ["/", "Home"],
    ["/new", "New"],
    ["/genres", "Genres"],
    ["/radio", "Radio"],
    ["/search", "Search"],
  ])("a section, at %s", (url, name) =>
    played(url, everySection, () =>
      Effect.sync(() => expect(document.title).toBe(`${name} · Bafle`)),
    ),
  );

  /** What each page of one thing is called before the catalog answers, and after. */
  const PAGES: ReadonlyArray<
    readonly [url: string, kind: string, name: string, answer: CatalogScript]
  > = [
    [
      `/track/${fullTrack.id}`,
      "Song",
      fullTrack.title,
      { TrackDetail: [Answer.later("1 second", Answer.value(fullTrack))] },
    ],
    [
      ALBUM,
      "Album",
      fullAlbum.title,
      { AlbumDetail: [Answer.later("1 second", Answer.value(fullAlbum))] },
    ],
    [
      `/artist/${fullArtist.id}`,
      "Artist",
      fullArtist.name,
      { ArtistDetail: [Answer.later("1 second", Answer.value(fullArtist))] },
    ],
    [
      `/playlist/${fullPlaylist.id}`,
      "Playlist",
      fullPlaylist.title,
      { PlaylistDetail: [Answer.later("1 second", Answer.value(fullPlaylist))] },
    ],
    [
      `/genre/${fullGenre.id}`,
      "Genre",
      fullGenre.name,
      { GenreDetail: [Answer.later("1 second", Answer.value(fullGenre))] },
    ],
    [
      `/station/${fullStation.id}`,
      "Station",
      fullStation.title,
      { StationDetail: [Answer.later("1 second", Answer.value(fullStation))] },
    ],
  ];

  test.each(PAGES)("%s: by its kind until the catalog answers", (url, kind, name, answer) =>
    played(url, answer, (app) =>
      Effect.gen(function* () {
        expect(document.title).toBe(`${kind} · Bafle`);
        yield* app.wait(1000);
        expect(document.title).toBe(`${name} · Bafle`);
      }),
    ),
  );

  test("and not after the one it waits for", () =>
    played("/new", { ...everySection, TrackDetail: [Answer.unanswered] }, (app) =>
      Effect.gen(function* () {
        yield* chooseOnNew(app, firstTrack.id, "Song details");
        expect(document.title).toBe("New · Bafle");
      }),
    ));
});

describe("what is said and marked of a page on its way (navigation rule 1)", () => {
  test("a section chosen: its item is busy and the page stays; then the page swaps", () =>
    played(
      "/",
      { ...homeOnly, NewMusic: [Answer.later("1 second", Answer.value(trending))] },
      (app) =>
        Effect.gen(function* () {
          yield* app.press(item("/new"));
          expect(app.find("#home-page")).toBeDefined();
          expect(app.find(item("/"))?.getAttribute("aria-current")).toBe("page");
          expect(app.find(item("/new"))?.getAttribute("aria-busy")).toBe("true");
          expect(app.says()).toBe("Loading New");
          yield* app.wait(1000);
          expect(app.find("#new-page")).toBeDefined();
          expect(app.find(item("/new"))?.getAttribute("aria-current")).toBe("page");
          expect(app.find(item("/new"))?.getAttribute("aria-busy")).toBe("false");
          expect(app.says()).toBe("Showing New");
        }),
    ));

  test("a page of one thing is said by its kind on its way, and by its own title once it is there", () =>
    played(
      "/",
      { ...homeOnly, AlbumDetail: [Answer.later("1 second", Answer.value(fullAlbum))] },
      (app) =>
        Effect.gen(function* () {
          yield* app.press(`#home-page a[href="${ALBUM}"]`);
          expect(app.find(`#home-page a[href="${ALBUM}"]`)?.getAttribute("aria-busy")).toBe("true");
          expect(app.says()).toBe("Loading Album");
          yield* app.wait(1000);
          expect(app.says()).toBe(`Showing ${fullAlbum.title}`);
          // No item of the navigation is the page: an album is no section.
          expect(app.container.querySelector("nav [aria-current]")).toBeNull();
          // Nothing but the page itself asked for it.
          expect(app.fakes.catalog.calls.filter(({ read }) => read === "AlbumDetail")).toHaveLength(
            1,
          );
        }),
    ));

  test("one the catalog does not have is said so, and one its tile could not ask for too", () =>
    played(ALBUM, { AlbumDetail: [Answer.notFound] }, (app) =>
      Effect.sync(() => expect(app.says()).toBe("Showing This album is not available")),
    ).then(() =>
      played("/", { ...homeOnly, AlbumDetail: [Answer.unavailable] }, (app) =>
        Effect.gen(function* () {
          yield* app.press(`#home-page a[href="${ALBUM}"]`);
          expect(app.says()).toBe(
            "Album could not open. The music catalog is not answering right now.",
          );
        }),
      ),
    ));
});

describe("a row that says its page could not be opened (navigation rule 6)", () => {
  test("says why politely, in a place that was there to be heard, with no line of its own", () =>
    played("/new", { ...everySection, TrackDetail: [Answer.unanswered] }, (app) =>
      Effect.gen(function* () {
        const row = () => app.find(`#new-page [data-track="${firstTrack.id}"]`);
        const places = app.container.querySelectorAll('#new-page li [role="status"]').length;
        yield* chooseOnNew(app, firstTrack.id, "Song details");
        yield* app.wait(10_000);
        const said = row()?.closest("li")?.querySelector('[role="status"]');
        expect(said?.textContent).toBe(
          "This song could not be opened. Bafle could not be reached. Check your connection.",
        );
        expect(said?.classList.contains("sr-only")).toBe(true);
        expect(app.container.querySelectorAll('#new-page li [role="status"]')).toHaveLength(places);
        expect(app.container.querySelectorAll("#new-page [data-amiss]")).toHaveLength(1);
        expect(app.container.querySelectorAll('#new-page [data-record="broken"]')).toHaveLength(1);
        // The page did not change, so there is nothing new to say of it.
        expect(app.says()).toBe("Showing New");
      }),
    ));
});

describe("the notice over the page (How it looks and installs, 11)", () => {
  const notice = "[data-stale-notice]";
  const shown = (app: Played): string | null | undefined =>
    app.container.querySelector(notice)?.getAttribute("data-stale-notice");

  test("a refresh that failed is said over the page, until it is put away or asked again", () =>
    played(
      "/",
      {
        ...everySection,
        HomeFeed: [
          Answer.value(featured),
          Answer.unavailable,
          Answer.unavailable,
          Answer.later("1 second", Answer.value(featured)),
        ],
      },
      (app) =>
        Effect.gen(function* () {
          const tiles = () => app.container.querySelectorAll("#home-page [data-album-tile]").length;
          const before = tiles();
          yield* app.press(item("/"));
          expect(shown(app)).toBe("shown");
          expect(textOf(app, notice)).toContain(
            "The music service Bafle uses isn't answering. Showing what loaded earlier.",
          );
          expect(app.find("#home-page")?.querySelector(notice)).toBeNull();
          expect(tiles()).toBe(before);

          yield* app.press(`${notice} button[aria-label="Dismiss"]`);
          expect(shown(app)).toBe("gone");
          // It goes back up saying what it said, with nothing in it to press.
          expect(app.container.querySelector(notice)?.textContent).toContain("isn't answering");
          expect(app.container.querySelector(`${notice} button`)).toBeNull();

          // Asked again and failed again is news, and is said again.
          yield* app.press(item("/"));
          expect(shown(app)).toBe("shown");
          // Try again: while it is asked, there is nothing to say.
          yield* app.press(`${notice} button:not([aria-label])`);
          expect(shown(app)).toBe("gone");
          yield* app.wait(1000);
          expect(shown(app)).toBe("gone");
          expect(app.model().stale).toBeNull();
        }),
    ));

  test("lost, the connection is said with nothing to try again with", () =>
    played("/", homeOnly, (app) =>
      Effect.gen(function* () {
        window.dispatchEvent(new Event("offline"));
        yield* app.rest;
        expect(shown(app)).toBe("shown");
        expect(textOf(app, notice)).not.toContain("Try again");
        window.dispatchEvent(new Event("online"));
        yield* app.rest;
      }),
    ));

  // NOTE: a picture's own failure, as the browser tells it: an `error` on the
  // picture, which goes by the document on its way down.
  test("a picture that does not come has the catalog checked until it all works", () =>
    played(
      "/",
      {
        ...everySection,
        CatalogCheck: [Answer.value(soundlessHealth), Answer.value(workingHealth)],
      },
      (app) =>
        Effect.gen(function* () {
          const checks = () =>
            app.fakes.catalog.calls.filter(({ read }) => read === "CatalogCheck").length;
          expect(checks()).toBe(0);
          const picture = app.container.querySelector<HTMLImageElement>("#home-page img");
          if (picture === null) throw new Error("Home draws no picture");
          picture.dispatchEvent(new Event("error"));
          yield* app.rest;

          // Marked as failed: how it then looks is `pictures.play.test.ts`'s.
          expect(picture.getAttribute("data-picture")).toBe("failed");

          // The catalog says its sound is down, and the notice says so, with
          // nothing to try again.
          expect(checks()).toBe(1);
          expect(shown(app)).toBe("shown");
          expect(textOf(app, notice)).toBe(
            "The music service Bafle uses is down. Songs will play again once it's back.",
          );
          expect(app.container.querySelector(`${notice} button`)?.textContent).not.toBe(
            "Try again",
          );

          // A minute later it is asked again, says it all works, and the
          // notice goes, and nothing more is asked.
          yield* app.wait(60_000);
          expect(checks()).toBe(2);
          expect(shown(app)).toBe("gone");
          yield* app.wait(60_000);
          expect(checks()).toBe(2);
        }),
    ));
});

describe("the pages behind the one on screen (navigation rule 9)", () => {
  test("are kept, hidden and out of reach, with their rows and their pictures", () =>
    played("/new", { ...everySection, TrackDetail: [Answer.value(fullTrack)] }, (app) =>
      Effect.gen(function* () {
        const page = app.container.querySelector("#new-page");
        const picture = page?.querySelector("img");
        yield* chooseOnNew(app, firstTrack.id, "Song details");
        expect(app.find("#track-page")).toBeDefined();
        expect(app.container.querySelector("#new-page")).toBe(page);
        expect(page?.hasAttribute("inert")).toBe(true);
        expect(page?.closest(".invisible")).not.toBeNull();
        expect(page?.querySelector("img")).toBe(picture);

        yield* app.go(-1);
        expect(app.find("#new-page")).toBe(page);
        expect(app.container.querySelector("#track-page")).toBeNull();
        expect(app.find("#new-page img")).toBe(picture);
      }),
    ));

  test("every id in the document is one element's, whatever is kept; a section that failed is not kept", () =>
    played(
      "/search?q=daft",
      {
        ...everySection,
        GenreList: [Answer.unavailable],
        CatalogSearch: [Answer.value(found)],
        AlbumDetail: [Answer.value(fullAlbum)],
      },
      (app) =>
        Effect.gen(function* () {
          yield* app.press(`#search-page a[href="${ALBUM}"]`);
          yield* app.press(item("/new"));
          yield* app.press(item("/genres"));
          expect(textOf(app, "#genres-page")).toContain("Genres could not load.");
          yield* app.press(item("/"));
          for (const kept of ["search-page", "album-page", "new-page", "radio-page"]) {
            expect(app.container.querySelector(`#${kept}[inert]`)).not.toBeNull();
          }
          expect(app.container.querySelector("#genres-page")).toBeNull();
          const ids = Array.from(app.container.querySelectorAll("[id]")).map(({ id }) => id);
          expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
        }),
    ));
});

describe("one page of each kind of list is kept, the nearest one behind or else ahead (navigation rule 9)", () => {
  const kept = (app: Played): ReadonlyArray<string> =>
    Array.from(app.container.querySelectorAll('main [role="region"][inert]')).map(({ id }) => id);

  test("two pages on, both lists between are kept, and so is one gone back from; one left for good is gone, and another takes its place", () =>
    played(
      `/artist/${fullArtist.id}`,
      {
        ArtistDetail: [Answer.value(fullArtist)],
        AlbumDetail: [({ albumId }) => Answer.value({ ...fullAlbum, id: albumId })],
        TrackDetail: [Answer.value(fullTrack)],
      },
      (app) =>
        Effect.gen(function* () {
          const artist = app.container.querySelector("#artist-page");
          yield* app.press(`#artist-page a[href="${ALBUM}"]`);
          const album = app.container.querySelector("#album-page");
          yield* chooseOn(app, "album-page", firstTrack.id, "Song details");
          expect(app.find("#track-page")).toBeDefined();
          expect(kept(app)).toEqual(["album-page", "artist-page"]);

          yield* app.go(-1);
          expect(app.find("#album-page")).toBe(album);
          yield* app.go(-1);
          expect(app.find("#artist-page")).toBe(artist);
          // Gone back from, the album is ahead: it is kept to go forward to, out of reach.
          expect(app.container.querySelector("#album-page")).toBe(album);
          expect(kept(app)).toEqual(["album-page"]);
          yield* app.go(1);
          expect(app.find("#album-page")).toBe(album);
          yield* app.go(-1);

          // Left for good, for a link takes the place of what was ahead: it is
          // in the document no longer. Another album takes the one place there
          // is, and is a page of its own.
          const other = fullArtist.albums[1]?.id;
          yield* app.press(`#artist-page a[href="/album/${other}"]`);
          expect(app.container.querySelectorAll("#album-page")).toHaveLength(1);
          expect(app.find("#album-page")).not.toBe(album);
          expect(album?.isConnected).toBe(false);
          expect(kept(app)).toEqual(["artist-page"]);

          // And so it is when the link leads to a page of another kind.
          const second = app.find("#album-page");
          yield* app.go(-1);
          expect(app.container.querySelector("#album-page")).toBe(second);
          yield* chooseOn(app, "artist-page", firstTrack.id, "Song details");
          expect(app.container.querySelector("#album-page")).toBeNull();
        }),
    ));
});

describe("a cover travels as one element (How it looks and installs, 3; playback rule 10)", () => {
  /** What carries a track's cover's name in a view transition now. */
  const carriers = (app: Played, trackId: TrackId): ReadonlyArray<Element> =>
    Array.from(app.container.querySelectorAll(`[data-flight="${coverTransitionName(trackId)}"]`));

  test("from its row to its page, which then has the name and the row does not", () =>
    played("/new", { ...everySection, TrackDetail: [Answer.value(fullTrack)] }, (app) =>
      Effect.gen(function* () {
        expect(carriers(app, firstTrack.id)).toHaveLength(1);
        expect(carriers(app, firstTrack.id)[0]?.closest("#new-page")).not.toBeNull();
        yield* chooseOnNew(app, firstTrack.id, "Song details");
        expect(carriers(app, firstTrack.id)).toHaveLength(1);
        expect(carriers(app, firstTrack.id)[0]?.closest("#track-page")).not.toBeNull();
        // Its small picture, which the row had drawn, is under the large one.
        const [small, large] = Array.from(
          carriers(app, firstTrack.id)[0]?.querySelectorAll("img") ?? [],
        );
        expect(small?.getAttribute("src")).toBe(fullTrack.album.cover?.small);
        expect(small?.getAttribute("decoding")).toBe("sync");
        expect(large?.getAttribute("src")).toBe(fullTrack.album.cover?.large);
      }),
    ));

  test("from its row to the island, and another's names change hands, each still on one element", () =>
    played("/new", everySection, (app) =>
      Effect.gen(function* () {
        const playRow = (trackId: TrackId) =>
          app.press(`#new-page [data-track="${trackId}"] [data-row-play]`);
        yield* playRow(firstTrack.id);
        expect(carriers(app, firstTrack.id)).toHaveLength(1);
        expect(carriers(app, firstTrack.id)[0]?.closest('[aria-label="Player"]')).not.toBeNull();
        // The row keeps its own picture.
        expect(app.find(`#new-page [data-track="${firstTrack.id}"] img`)).toBeDefined();

        yield* playRow(secondTrack.id);
        expect(carriers(app, firstTrack.id)[0]?.closest("#new-page")).not.toBeNull();
        expect(carriers(app, secondTrack.id)).toHaveLength(1);
        expect(carriers(app, secondTrack.id)[0]?.closest('[aria-label="Player"]')).not.toBeNull();

        // Expanded, the sheet has it, once.
        yield* app.press(`[aria-label="Player"] a[href="/track/${secondTrack.id}"]`);
        expect(carriers(app, secondTrack.id)).toHaveLength(1);
        expect(carriers(app, secondTrack.id)[0]?.closest("#player-sheet")).not.toBeNull();
      }),
    ));

  describe("on a desktop's screen, where its own page stays beside the island", () => {
    beforeAll(() => page.viewport(1280, 800));
    afterAll(() => page.viewport(414, 896));

    test("from its page, played there, to the island: the page's cover gives the name up", () =>
      played(`/track/${firstTrack.id}`, { TrackDetail: [Answer.value(fullTrack)] }, (app) =>
        Effect.gen(function* () {
          expect(carriers(app, firstTrack.id)).toHaveLength(1);
          expect(carriers(app, firstTrack.id)[0]?.closest("#track-page")).not.toBeNull();

          yield* app.press(`#track-page [aria-label="Play: ${fullTrack.title}"]`);
          expect(app.model().route._tag).toBe("Track");
          expect(app.find("#track-page img")).toBeDefined();
          expect(carriers(app, firstTrack.id)).toHaveLength(1);
          expect(carriers(app, firstTrack.id)[0]?.closest('[aria-label="Player"]')).not.toBeNull();
        }),
      ));
  });
});

describe("the island among the pages (playback rules 2 and 4)", () => {
  test("is in none of them and stays as it was on another, and they leave room for it", () =>
    played("/new", everySection, (app) =>
      Effect.gen(function* () {
        expect(app.container.querySelector("[data-player]")).toBeNull();
        yield* app.press(`#new-page [data-track="${firstTrack.id}"] [data-row-play]`);
        app.fakes.engine.say({ phase: "Sounding" });
        yield* app.rest;
        const island = app.find("#player");
        expect(app.container.querySelector("[data-player]")).not.toBeNull();
        const orders = app.fakes.engine.orders.length;

        yield* app.press(item("/"));
        expect(app.find("#home-page")).toBeDefined();
        expect(app.find("#player")).toBe(island);
        expect(island?.getAttribute("data-playback")).toBe("Sounding");
        expect(app.container.querySelector("main #player")).toBeNull();
        expect(app.fakes.engine.orders).toHaveLength(orders);
      }),
    ));

  test("a second of progress redraws no page", () =>
    played("/new", everySection, (app) =>
      Effect.gen(function* () {
        yield* app.press(`#new-page [data-track="${firstTrack.id}"] [data-row-play]`);
        app.fakes.engine.say({ phase: "Sounding" });
        yield* app.rest;
        const changes: Array<MutationRecord> = [];
        const watch = new MutationObserver((records) => void changes.push(...records));
        watch.observe(Option.getOrThrow(Option.fromNullishOr(app.find("main"))), {
          attributes: true,
          characterData: true,
          childList: true,
          subtree: true,
        });
        for (const positionSeconds of [1, 2, 3]) {
          app.fakes.engine.say({ phase: "Sounding", positionSeconds });
          yield* app.rest;
        }
        watch.disconnect();
        expect(changes).toEqual([]);
      }),
    ));
});

describe("the navigation's circle (navigation rule 11)", () => {
  test("shows the nearest section, and on Search leads to it", () =>
    played("/new", { ...everySection, CatalogSearch: [Answer.value(found)] }, (app) =>
      Effect.gen(function* () {
        const circle = () => app.find("nav button[data-section]");
        expect(circle()?.getAttribute("data-section")).toBe("New");
        expect(circle()?.getAttribute("aria-label")).toBe("Show navigation");
        yield* app.press(item("/search"));
        expect(circle()?.getAttribute("data-section")).toBe("New");
        expect(circle()?.getAttribute("aria-label")).toBe("Go to New");
      }),
    ));
});

describe("what Search says and keeps (navigation rule 8)", () => {
  const results = "#search-page section[aria-label='Results']";
  const outcome = (app: Played): string =>
    app.container.querySelector("[data-search-outcome]")?.textContent ?? "";
  const topResult = (app: Played): string =>
    textOf(app, `${results} a[data-artist-tile] .text-balance`);

  /** How many times the catalog was asked to search. */
  const searches = (app: Played): number =>
    app.fakes.catalog.calls.filter(({ read }) => read === "CatalogSearch").length;

  test("an answer is said for the term it answers, and none found names the term", () =>
    played(
      "/search?q=daft",
      {
        CatalogSearch: [
          Answer.value(found),
          Answer.value({ tracks: [], albums: [], artists: [], playlists: [] }),
        ],
      },
      (app) =>
        Effect.gen(function* () {
          expect(outcome(app)).toBe("Results for “daft”");
          yield* app.type("zzzz");
          // Still the answer on screen, for what it answered.
          expect(outcome(app)).toBe("Results for “daft”");
          yield* app.wait(300);
          expect(outcome(app)).toBe("No results for “zzzz”");
          expect(textOf(app, results)).toContain("No results for “zzzz”");
          expect(app.find("#search-page")?.getAttribute("data-field")).toBe("docked");
        }),
    ));

  test("the first term typed leaves the field in the middle, asking, until the catalog answers", () =>
    played(
      "/search",
      { CatalogSearch: [Answer.later("1 second", Answer.value(foundNoArtist))] },
      (app) =>
        Effect.gen(function* () {
          const field = () => app.find("#search-page")?.getAttribute("data-field");
          expect(app.find('button[aria-label="Clear search"]')).toBeUndefined();
          yield* app.type("d");
          yield* app.wait(300);
          expect(field()).toBe("centered");
          expect(app.find("#search-page [data-listening]")).toBeDefined();
          expect(app.find(results)).toBeUndefined();
          yield* app.wait(1000);
          expect(field()).toBe("docked");
          expect(app.find("#search-page [data-listening]")).toBeUndefined();
          expect(app.find(results)).toBeDefined();
        }),
    ));

  test("one that could not be asked keeps what the term before found, with the notice and Try again", () =>
    played(
      "/search?q=daft",
      {
        CatalogSearch: [
          Answer.value(found),
          Answer.unavailable,
          Answer.later("1 second", Answer.value(foundNoArtist)),
        ],
      },
      (app) =>
        Effect.gen(function* () {
          const artist = topResult(app);
          const picture = app.find(`${results} img`);
          expect(artist).not.toBe("");
          yield* app.type("daft punk");
          yield* app.wait(300);
          // The very results that were there: they were never taken off the page.
          expect(picture).toBeDefined();
          expect(app.find(`${results} img`)).toBe(picture);
          expect(topResult(app)).toBe(artist);
          expect(app.find(results)?.classList.contains("opacity-60")).toBe(true);
          expect(app.find(results)?.getAttribute("aria-busy")).toBe("false");
          expect(textOf(app, "#search-page")).not.toContain("could not load");
          expect(textOf(app, "[data-stale-notice]")).toContain("Showing what loaded earlier");
          expect(searches(app)).toBe(2);

          yield* app.press('[data-stale-notice="shown"] button:not([aria-label])');
          expect(searches(app)).toBe(3);
          expect(topResult(app)).toBe(artist);
          yield* app.wait(1000);
          expect(app.find(results)?.classList.contains("opacity-60")).toBe(false);
          expect(topResult(app)).toBe("");
          expect(app.container.querySelector('[data-stale-notice="shown"]')).toBeNull();
        }),
    ));

  test("typed on and left before the pause, it is kept as typed, and the item leads back to it", () =>
    played("/search?q=daft", { ...everySection, CatalogSearch: [Answer.value(found)] }, (app) =>
      Effect.gen(function* () {
        yield* app.type("daft punk");
        yield* app.press(item("/"));
        expect(app.find("#home-page")).toBeDefined();
        expect(app.container.querySelector('nav a[href^="/search"]')?.getAttribute("href")).toBe(
          "/search?q=daft+punk",
        );
        yield* app.press(item("/search?q=daft+punk"));
        expect(app.container.querySelector<HTMLInputElement>(`#${SEARCH_FIELD_ID}`)?.value).toBe(
          "daft punk",
        );
      }),
    ));

  test("revisited for the same term it is asked again without dimming what it shows", () =>
    played(
      "/search?q=daft",
      { ...everySection, CatalogSearch: [Answer.value(found), Answer.unanswered] },
      (app) =>
        Effect.gen(function* () {
          yield* app.press(item("/"));
          yield* app.press(item("/search?q=daft"));
          expect(app.find(results)?.getAttribute("aria-busy")).toBe("true");
          expect(app.find(results)?.classList.contains("opacity-60")).toBe(false);
          expect(topResult(app)).not.toBe("");
        }),
    ));
});

describe("the pictures a page opens with (navigation rule 1)", () => {
  test("are asked for first and decoded as they are drawn, the rest later, and none leaves a broken image", () =>
    played("/", homeOnly, (app) =>
      Effect.sync(() => {
        const pictures = Array.from(
          app.container.querySelectorAll<HTMLImageElement>("#home-page [data-album-tile] img"),
        );
        expect(pictures[0]?.getAttribute("loading")).toBe("eager");
        expect(pictures[0]?.getAttribute("fetchpriority")).toBe("high");
        expect(pictures.at(-1)?.getAttribute("loading")).toBe("lazy");
        for (const picture of app.container.querySelectorAll("#home-page img")) {
          expect(picture.getAttribute("src")).not.toBe("");
          expect(picture.getAttribute("alt")).toBe("");
        }
      }),
    ));
});

describe("where the Tab key stops", () => {
  /** What Tab stops at among `pieces`: the ones that are not taken out of its order. */
  const stopsAmong = (pieces: ReadonlyArray<Element>): ReadonlyArray<Element> =>
    pieces.filter((piece) => piece.getAttribute("tabindex") !== "-1");

  const piecesOf = (app: Played, list: string): ReadonlyArray<Element> =>
    Array.from(app.container.querySelectorAll(`${list} [${FOCUS_STOP_ATTRIBUTE}]`));

  test("first at the way past the navigation, which gives the focus to the page", () =>
    played("/", homeOnly, (app) =>
      Effect.gen(function* () {
        const first = app.container.querySelector("button, a[href], [tabindex]");
        expect(first?.id).toBe(SKIP_ID);
        yield* app.press(`#${SKIP_ID}`);
        expect(document.activeElement?.id).toBe("home-page");
      }),
    ));

  test("once at each shelf, however many tiles it holds", () =>
    played("/", homeOnly, (app) =>
      Effect.sync(() => {
        const shelves = Array.from(app.container.querySelectorAll("#home-page section ul"));
        expect(shelves.length).toBeGreaterThan(1);
        for (const shelf of shelves) {
          const tiles = Array.from(shelf.querySelectorAll(`[${FOCUS_STOP_ATTRIBUTE}]`));
          expect(tiles.length).toBeGreaterThan(1);
          expect(stopsAmong(tiles)).toEqual([tiles[0]]);
        }
      }),
    ));

  test("once at a list of songs, at the first song's control", () =>
    played("/new", everySection, (app) =>
      Effect.sync(() => {
        const controls = piecesOf(app, "#new-page ol");
        expect(controls.length).toBeGreaterThan(2);
        expect(stopsAmong(controls)).toEqual([controls[0]]);
      }),
    ));

  test("still once, after a song of the list is played and its row is drawn again", () =>
    played("/new", everySection, (app) =>
      Effect.gen(function* () {
        yield* app.press(`#new-page [data-track="${secondTrack.id}"] [data-row-play]`);
        const controls = piecesOf(app, "#new-page ol");
        expect(stopsAmong(controls)).toEqual([controls[0]]);
      }),
    ));
});

describe("what a list the Tab key stops at once says of itself", () => {
  const nameOf = (grid: Element): string | undefined =>
    document.getElementById(grid.getAttribute("aria-labelledby") ?? "")?.textContent ?? undefined;

  /**
   * The rows of a grid, each as what its cells hold: a cell's control, or
   * nothing where it has none (a song with nothing to play is only read).
   */
  const rowsOf = (grid: Element): ReadonlyArray<ReadonlyArray<Element | null>> =>
    Array.from(grid.querySelectorAll('[role="row"]'), (row) =>
      Array.from(row.querySelectorAll('[role="gridcell"]'), (cell) =>
        cell.querySelector(`[${FOCUS_STOP_ATTRIBUTE}]`),
      ),
    );

  test("a shelf is a grid named by its heading, each tile a row of one cell", () =>
    played("/", homeOnly, (app) =>
      Effect.sync(() => {
        const shelves = Array.from(app.container.querySelectorAll('#home-page [role="grid"]'));
        expect(shelves.map(nameOf)).toEqual(["Editors' picks", "Top playlists", "Top artists"]);
        for (const shelf of shelves) {
          const rows = rowsOf(shelf);
          // Nothing but rows is the grid's own, and no tile is outside a cell.
          expect(Array.from(shelf.children, (row) => row.getAttribute("role"))).toEqual(
            rows.map(() => "row"),
          );
          expect(rows.map((cells) => cells.length)).toEqual(rows.map(() => 1));
          expect(rows.flat()).toEqual(
            Array.from(shelf.querySelectorAll(`[${FOCUS_STOP_ATTRIBUTE}]`)),
          );
        }
      }),
    ));

  test("a song is a row of two cells, and its first control says the other is there", () =>
    played("/new", everySection, (app) =>
      Effect.sync(() => {
        const list = app.container.querySelector('#new-page ol[role="grid"]');
        if (list === null) throw new Error("no list of songs");
        expect(nameOf(list)).toBe("Top songs");
        const rows = rowsOf(list);
        expect(rows.map((cells) => cells.length)).toEqual(rows.map(() => 2));
        const played = rows.filter(([play]) => play !== null);
        expect(played.length).toBeGreaterThan(2);
        for (const [play, more] of played) {
          expect(play?.getAttribute("aria-label")).toMatch(/^Play: /);
          expect(more?.getAttribute("aria-label")).toMatch(/^More: /);
          const said = document.getElementById(play?.getAttribute("aria-describedby") ?? "");
          expect(said?.textContent).toBe("More actions in the next column.");
          // Never shown: the words are only what the control is described by.
          expect(said?.getClientRects().length).toBe(0);
        }
      }),
    ));
});
