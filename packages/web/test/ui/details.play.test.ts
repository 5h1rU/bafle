import { Router } from "@effect/ui";
import { BrowserHost } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import type { TestClock } from "effect/testing";
import { describe, expect, test } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { App, type AppModel } from "../../src/ui/App.ts";
import { AppRoute } from "../../src/ui/routes.ts";
import { rowMenuId } from "../../src/ui/components/RowMenu.ts";
import { firstTrack, fullAlbum, fullArtist, fullTrack, trending } from "../visual/catalog.ts";
import { Answer, type CatalogScript, makeFakes, withHeldClock } from "./layers.ts";

// THE PAGES OF ONE THING AND THE ROWS, PLAYED

// The whole app in the real document, as `app.play.test.ts` mounts it, over
// a Router on a history of its own and a catalog that answers as each test
// says: a failure is said where the listener is (navigation rule 6), on the
// row whose menu asked for the page, on the tile that chose it, or on the
// page reached by its address; a thing the catalog does not have says so
// with no way to try again (rule 7); and a list is kept behind the page
// reached from it (rule 9).

const ALBUM = `/album/${fullAlbum.id}`;
const ARTIST = `/artist/${fullArtist.id}`;
const TRACK = `/track/${firstTrack.id}`;

type Played = Readonly<{
  container: HTMLElement;
  model: () => AppModel;
  history: ReturnType<typeof Router.memoryHistory>;
  press: (path: string) => Effect.Effect<void>;
  /** Opens the menu at the end of the row of `title` on `from`'s list, and chooses `item` from it. */
  choose: (from: string, trackId: string, item: RegExp) => Effect.Effect<void>;
  rest: Effect.Effect<void>;
}>;

const realWait = (ms: number): Effect.Effect<void> =>
  Effect.promise(() => new Promise((resolve) => setTimeout(resolve, ms)));

const settle: Effect.Effect<void> = realWait(120);

const played = (
  url: string,
  script: CatalogScript,
  then: (app: Played) => Effect.Effect<void, unknown, TestClock.TestClock | Scope.Scope>,
): Promise<void> => {
  const fakes = makeFakes(script);
  const history = Router.memoryHistory(url);
  return Effect.gen(function* () {
    const container = document.createElement("div");
    document.body.append(container);
    yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
    const root = yield* BrowserHost.mountEffect(App, Router.props(AppRoute), container);
    const model = (): AppModel => {
      const current = root.model();
      if (current === undefined) throw new Error("The app has no Model");
      return current;
    };
    yield* settle;
    yield* then({
      container,
      model,
      history,
      press: (path) =>
        Effect.andThen(
          Effect.sync(() => {
            const link = Array.from(container.querySelectorAll<HTMLAnchorElement>("a[href]")).find(
              (each) => each.getAttribute("href") === path && each.closest("[inert]") === null,
            );
            if (link === undefined) throw new Error(`Nothing on screen links to ${path}`);
            link.click();
          }),
          settle,
        ),
      choose: (from, trackId, item) =>
        Effect.andThen(
          Effect.promise(async () => {
            const trigger = document.getElementById(`${rowMenuId(from, trackId)}-button`);
            if (trigger === null) throw new Error(`No row's menu for ${trackId} on ${from}`);
            await userEvent.click(trigger);
            await userEvent.click(page.getByRole("menuitem", { name: item }));
          }),
          settle,
        ),
      rest: settle,
    });
  }).pipe(
    Effect.scoped,
    Effect.provide(Layer.mergeAll(Router.memory({ routes: AppRoute, history }), fakes.layer)),
    withHeldClock,
    Effect.runPromise,
  );
};

const newAnswered: CatalogScript = { NewMusic: [Answer.value(trending)] };

const triggerOf = (from: string, trackId: string): HTMLElement | null =>
  document.getElementById(`${rowMenuId(from, trackId)}-button`);

const itemState = (): string | null =>
  document.querySelector("[data-item-state]")?.getAttribute("data-item-state") ?? null;

/** What the shell says to assistive technology of the page on screen, or of the one on its way. */
const shellSays = (): string | null =>
  document.querySelector('[data-navigation] > [role="status"]')?.textContent ?? null;

describe("a failure is said on the row that asked (navigation rule 6)", () => {
  test("a song whose page could not be asked says so on its row, and the list stays", () =>
    played(
      "/new",
      { ...newAnswered, TrackDetail: [Answer.unavailable, Answer.value(fullTrack)] },
      (app) =>
        Effect.gen(function* () {
          yield* app.choose("New", firstTrack.id, /Song details/);
          expect(app.model().route._tag).toBe("New");
          expect(app.history.entries()).toEqual(["/new"]);
          expect(triggerOf("New", firstTrack.id)?.hasAttribute("data-amiss")).toBe(true);
          // NOTE: the menu stays open, and its item says why and is the way to try again.
          expect(itemState()).toBe("failed");

          yield* Effect.promise(() =>
            userEvent.click(page.getByRole("menuitem", { name: /Song details/ })),
          );
          yield* app.rest;
          expect(app.model().route._tag).toBe("Track");
          expect(app.history.entries()).toEqual(["/new", TRACK]);
        }),
    ));

  test("a song on its way from a row is the row's to say, and the shell does not say it too", () =>
    played("/new", { ...newAnswered, TrackDetail: [Answer.unanswered] }, (app) =>
      Effect.gen(function* () {
        yield* app.choose("New", firstTrack.id, /Song details/);
        expect(itemState()).toBe("opening");
        expect(shellSays()).toBe("Showing New");
      }),
    ));

  test("an album asked from a row's menu that could not be asked says so on that row only", () =>
    played("/new", { ...newAnswered, AlbumDetail: [Answer.unavailable] }, (app) =>
      Effect.gen(function* () {
        yield* app.choose("New", firstTrack.id, /Go to album/);
        expect(app.model().route._tag).toBe("New");
        expect(app.model().maybeFailedTile).toBeNull();
        expect(app.model().albumRows[firstTrack.album.id]).toEqual({
          from: "New",
          trackId: firstTrack.id,
        });
        expect(triggerOf("New", firstTrack.id)?.hasAttribute("data-amiss")).toBe(true);
        expect(itemState()).toBe("failed");
        // NOTE: the album's tile on the shelf under the chart is at rest: the row speaks for it.
        const tile = app.container.querySelector(`#new-page a[href="${ALBUM}"]`);
        expect(tile?.getAttribute("aria-busy")).toBe("false");
      }),
    ));

  test("the same album chosen from its tile afterwards is the tile's to speak for, and the row is at rest", () =>
    played(
      "/new",
      { ...newAnswered, AlbumDetail: [Answer.unavailable, Answer.unavailable] },
      (app) =>
        Effect.gen(function* () {
          yield* app.choose("New", firstTrack.id, /Go to album/);
          expect(triggerOf("New", firstTrack.id)?.hasAttribute("data-amiss")).toBe(true);
          yield* Effect.promise(() => userEvent.keyboard("{Escape}"));
          yield* app.rest;

          yield* app.press(ALBUM);
          expect(app.model().route._tag).toBe("New");
          expect(app.model().albumRows[firstTrack.album.id]).toBeUndefined();
          expect(app.model().maybeFailedTile).toBe(ALBUM);
          expect(triggerOf("New", firstTrack.id)?.hasAttribute("data-amiss")).toBe(false);
        }),
    ));
});

describe("a failure is said on the tile that chose the page (navigation rule 6)", () => {
  test("an album chosen from an artist's shelf that could not be asked stays behind its tile", () =>
    played(
      ARTIST,
      { ArtistDetail: [Answer.value(fullArtist)], AlbumDetail: [Answer.unavailable] },
      (app) =>
        Effect.gen(function* () {
          yield* app.press(ALBUM);
          expect(app.model().route._tag).toBe("Artist");
          expect(app.history.entries()).toEqual([ARTIST]);
          expect(app.model().maybeFailedTile).toBe(ALBUM);
          expect(app.container.querySelector("#artist-page")?.textContent).toContain(
            "Couldn’t load",
          );
        }),
    ));
});

describe("a failure is said on the page reached by its address (navigation rule 6)", () => {
  test("an album that could not be asked says so on its page, with a way to try again", () =>
    played(ALBUM, { AlbumDetail: [Answer.unavailable, Answer.value(fullAlbum)] }, (app) =>
      Effect.gen(function* () {
        const tryAgain = page.getByRole("button", { name: "Try again" });
        yield* Effect.promise(() => expect.element(tryAgain).toBeInTheDocument());
        yield* Effect.promise(() => userEvent.click(tryAgain));
        yield* app.rest;
        yield* Effect.promise(() =>
          expect.element(page.getByRole("heading", { name: fullAlbum.title })).toBeInTheDocument(),
        );
      }),
    ));
});

describe("what the catalog does not have says so, with nothing to try again (navigation rule 7)", () => {
  test("an artist reached by their address says so on their page", () =>
    played(ARTIST, { ArtistDetail: [Answer.notFound] }, (app) =>
      Effect.gen(function* () {
        yield* Effect.promise(() =>
          expect
            .element(page.getByRole("heading", { name: "This artist is not available" }))
            .toBeInTheDocument(),
        );
        expect(app.container.querySelector("#artist-page button")).toBeNull();
      }),
    ));

  test("chosen from a tile, an album the catalog does not have takes the screen to say so", () =>
    played(
      ARTIST,
      { ArtistDetail: [Answer.value(fullArtist)], AlbumDetail: [Answer.notFound] },
      (app) =>
        Effect.gen(function* () {
          yield* app.press(ALBUM);
          expect(app.model().route._tag).toBe("Album");
          expect(app.model().maybeFailedTile).toBeNull();
          expect(app.history.entries()).toEqual([ARTIST, ALBUM]);
          yield* Effect.promise(() =>
            expect
              .element(page.getByRole("heading", { name: "This album is not available" }))
              .toBeInTheDocument(),
          );
        }),
    ));

  test("asked from a row's menu, it says so on that row, whose menu lists it as not to be had", () =>
    played("/new", { ...newAnswered, AlbumDetail: [Answer.notFound] }, (app) =>
      Effect.gen(function* () {
        yield* app.choose("New", firstTrack.id, /Go to album/);
        expect(app.model().route._tag).toBe("New");
        expect(app.history.entries()).toEqual(["/new"]);
        expect(triggerOf("New", firstTrack.id)?.hasAttribute("data-amiss")).toBe(true);
        expect(itemState()).toBe("not-available");
      }),
    ));
});

describe("a list is kept behind the page reached from it (navigation rule 9)", () => {
  test("an album stays in the document behind a song opened from it, and Back finds it with the focus on the row", () =>
    played(
      ALBUM,
      { AlbumDetail: [Answer.value(fullAlbum)], TrackDetail: [Answer.value(fullTrack)] },
      (app) =>
        Effect.gen(function* () {
          const before = app.container.querySelector("#album-page");
          expect(before).not.toBeNull();
          // NOTE: the page on screen names the document after its thing.
          expect(document.title).toBe(`${fullAlbum.title} · Bafle`);
          yield* app.choose("Album", firstTrack.id, /Song details/);
          expect(app.model().route._tag).toBe("Track");
          expect(document.title).toBe(`${fullTrack.title} · Bafle`);
          expect(app.container.querySelector("#album-page")).toBe(before);
          expect(before?.hasAttribute("inert")).toBe(true);

          app.history.go(-1);
          yield* app.rest;
          expect(app.model().route._tag).toBe("Album");
          expect(app.container.querySelector("#album-page")).toBe(before);
          yield* Effect.promise(() =>
            expect.poll(() => document.activeElement).toBe(triggerOf("Album", firstTrack.id)),
          );
        }),
    ));
});
