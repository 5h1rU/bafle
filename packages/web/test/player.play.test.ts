import { Router } from "@effect/ui";
import { BrowserHost } from "@effect/ui/html";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Scope from "effect/Scope";
import { TestClock } from "effect/testing";
import { afterEach, describe, expect, test } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { App, type AppModel } from "../src/App.ts";
import { rowMenuId } from "../src/components/RowMenu.ts";
import { AppRoute } from "../src/routes.ts";
import { SCROLL_ENDS_AFTER } from "../src/services/DocumentGestures.ts";
import {
  allGenres,
  firstTrack,
  fullAlbum,
  fullTrack,
  secondTrack,
  tracks,
  trending,
} from "./visual/catalog.ts";
import {
  Answer,
  type CatalogScript,
  type Fakes,
  type HistoryFake,
  makeFakes,
  makeHistoryFake,
  routerOver,
  withHeldClock,
} from "./layers.ts";

import "../src/styles.css";

// THE PLAYER IN THE APP, PLAYED

// The whole app in the real document, with a fake engine and a clock that
// stands still until it is moved: a row plays its track and its list is the
// queue (playback rule 1), the row and the track's page show what the engine
// said (2), what a row's menu queues plays next and its control says so (12),
// the island is there from the first track on and makes the navigation draw
// back (navigation rule 11), what it has of its own on a desktop's screen
// (13), and a reload finds nothing current (9).

type Played = Readonly<{
  container: HTMLElement;
  model: () => AppModel;
  fakes: Fakes;
  /** Presses the row of a track on New's list. */
  playRow: (trackId: string) => Effect.Effect<void>;
  /** Opens the menu of a track's row on New, and chooses `item` from it. */
  choose: (trackId: string, item: RegExp) => Effect.Effect<void>;
  /** Presses the control called `name`. */
  press: (name: RegExp) => Effect.Effect<void>;
  wait: (milliseconds: number) => Effect.Effect<void>;
  rest: Effect.Effect<void>;
}>;

type History = HistoryFake;

const settle: Effect.Effect<void> = Effect.promise(
  () => new Promise((resolve) => setTimeout(resolve, 150)),
);

/** Mounts the app on `history`, with fakes of its own, and runs `then` with it. */
const played = (
  history: History,
  script: CatalogScript,
  then: (app: Played) => Effect.Effect<void, unknown, TestClock.TestClock | Scope.Scope>,
): Promise<void> => {
  const fakes = makeFakes(script);
  return Effect.gen(function* () {
    const container = document.createElement("div");
    document.body.append(container);
    yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
    const root = yield* BrowserHost.mountEffect(App, Router.props(AppRoute), container);
    yield* settle;
    yield* then({
      container,
      model: () => {
        const current = root.model();
        if (current === undefined) throw new Error("The app has no Model");
        return current;
      },
      fakes,
      playRow: (trackId) =>
        Effect.andThen(
          Effect.sync(() => {
            const play = container.querySelector(
              `#new-page [data-track="${CSS.escape(trackId)}"] [data-row-play]`,
            );
            if (!(play instanceof HTMLElement)) throw new Error(`No row plays ${trackId}`);
            play.click();
          }),
          settle,
        ),
      choose: (trackId, item) =>
        Effect.andThen(
          Effect.promise(async () => {
            const trigger = document.getElementById(`${rowMenuId("New", trackId)}-button`);
            if (trigger === null) throw new Error(`No row's menu for ${trackId}`);
            await userEvent.click(trigger);
            await userEvent.click(page.getByRole("menuitem", { name: item }));
          }),
          settle,
        ),
      press: (name) =>
        Effect.andThen(
          Effect.promise(() => userEvent.click(page.getByRole("button", { name }))),
          settle,
        ),
      wait: (milliseconds) => Effect.andThen(TestClock.adjust(milliseconds), settle),
      rest: settle,
    });
  }).pipe(
    Effect.scoped,
    Effect.provide(Layer.mergeAll(routerOver(history), fakes.layer)),
    withHeldClock,
    Effect.runPromise,
  );
};

const newAnswered: CatalogScript = { NewMusic: [Answer.value(trending)] };

const atNew = () => makeHistoryFake("/new");

const sound = { phase: "Sounding", maybeDurationSeconds: Option.some(214) } as const;

const island = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[data-layout="island"]');

/** What the mark of a track's row on New says. */
const rowMark = (trackId: string): string | undefined =>
  document.querySelector<HTMLElement>(
    `#new-page [data-track="${CSS.escape(trackId)}"] [data-now-playing]`,
  )?.dataset["nowPlaying"];

const startedSource = (fakes: Fakes): string | undefined =>
  fakes.engine.orders.flatMap((order) => (order._tag === "Start" ? [order.source] : [])).at(-1);

afterEach(() => page.viewport(414, 896));

describe("a row plays its track", () => {
  test("the island comes, its list is the queue, and the row says what the engine said", () =>
    played(atNew(), newAnswered, (app) =>
      Effect.gen(function* () {
        const shell = (): Element | null => app.container.querySelector("[data-navigation]");
        expect(island()).toBeNull();
        expect(shell()?.hasAttribute("data-player")).toBe(false);

        yield* app.playRow(secondTrack.id);
        expect(startedSource(app.fakes)).toBe(secondTrack.previewUrl);
        expect(shell()?.hasAttribute("data-player")).toBe(true);
        expect(island()?.dataset["playback"]).toBe("Acknowledged");
        // The tap was heard, and nothing is claimed of the sound.
        expect(rowMark(secondTrack.id)).toBeUndefined();
        expect(island()?.querySelector("[data-light]")?.getAttribute("data-light")).toBe("Dark");

        app.fakes.engine.say(sound);
        yield* app.rest;
        expect(rowMark(secondTrack.id)).toBe("Sounding");
        expect(island()?.querySelector("[data-light]")?.getAttribute("data-light")).toBe(
          "Travelling",
        );
        // Its outline is drawn for the width it has.
        expect(island()?.querySelector("[data-island-outline]")?.getAttribute("d")).toMatch(/^M/);

        // A press of the row of the track the player holds is that track's own control.
        yield* app.playRow(secondTrack.id);
        expect(app.fakes.engine.orders.at(-1)?._tag).toBe("Pause");
        expect(rowMark(secondTrack.id)).toBe("Paused");
        // Playing is no navigation.
        expect(app.model().route._tag).toBe("New");
      }),
    ));

  test("the island's Next goes on to the track under the row, and its main control stops the sound", () =>
    played(atNew(), newAnswered, (app) =>
      Effect.gen(function* () {
        yield* app.playRow(firstTrack.id);
        app.fakes.engine.say(sound);
        yield* app.rest;
        yield* app.press(/^Next track/);
        expect(startedSource(app.fakes)).toBe(secondTrack.previewUrl);
        expect(app.model().playingTrackId).toBe(secondTrack.id);
        app.fakes.engine.say(sound);
        yield* app.rest;
        yield* app.press(new RegExp(`^Pause: ${secondTrack.title}$`));
        expect(island()?.dataset["playback"]).toBe("Paused");
        expect(island()?.querySelector("[data-light]")?.getAttribute("data-light")).toBe("Resting");
      }),
    ));
});

describe("queueing (playback rule 12)", () => {
  const third = tracks[3]!;

  test("a track queued next from its row's menu plays next, and the row's control says so for a moment", () =>
    played(atNew(), newAnswered, (app) =>
      Effect.gen(function* () {
        yield* app.playRow(firstTrack.id);
        const orders = app.fakes.engine.orders.length;
        yield* app.choose(third.id, /Play next/);
        // Queueing closes the menu, changes nothing that sounds, and is said on the row.
        expect(app.model().openRowMenu).toBeNull();
        expect(app.fakes.engine.orders).toHaveLength(orders);
        expect(app.model().queued).toEqual({ from: "New", trackId: third.id, place: "Next" });
        const row = app.container.querySelector(`#new-page [data-track="${third.id}"]`);
        expect(row?.parentElement?.textContent).toContain("Plays next.");

        yield* app.wait(1600);
        expect(app.model().queued).toBeNull();
        expect(row?.parentElement?.textContent).not.toContain("Plays next.");

        yield* app.press(/^Next track/);
        expect(app.model().playingTrackId).toBe(third.id);
      }),
    ));

  test("with nothing playing a row's menu offers no queueing", () =>
    played(atNew(), newAnswered, (app) =>
      Effect.gen(function* () {
        const trigger = document.getElementById(`${rowMenuId("New", third.id)}-button`);
        yield* Effect.promise(() => userEvent.click(trigger!));
        yield* app.rest;
        expect(page.getByRole("menuitem", { name: /Play next/ }).query()).toBeNull();
        expect(page.getByRole("menuitem", { name: /Song details/ }).query()).not.toBeNull();
      }),
    ));
});

describe("a track's own page", () => {
  test("plays its track, is its control, and queues it once something else plays (How it looks, 12)", () =>
    played(
      atNew(),
      { ...newAnswered, TrackDetail: [Answer.value({ ...fullTrack, ...secondTrack })] },
      (app) =>
        Effect.gen(function* () {
          yield* app.playRow(firstTrack.id);
          yield* app.choose(secondTrack.id, /Song details/);
          expect(app.model().route._tag).toBe("Track");

          yield* app.press(new RegExp(`^Add to queue: ${secondTrack.title}$`));
          expect(app.model().queued).toEqual({
            from: "Track",
            trackId: secondTrack.id,
            place: "Last",
          });
          // Its words stay, so the pill keeps its width, and what was done
          // is said to assistive technology.
          const control = page.getByRole("button", { name: /^Add to queue/ });
          expect(control.element().textContent).toBe("Add to queue");
          expect(app.container.querySelector("#track-page [role=status]")?.textContent).toBe(
            "Added to the queue.",
          );

          const orders = app.fakes.engine.orders.length;
          yield* Effect.promise(() =>
            userEvent.click(
              app.container.querySelector(
                `#track-page [aria-label="Play: ${CSS.escape(secondTrack.title)}"]`,
              )!,
            ),
          );
          yield* app.rest;
          expect(app.fakes.engine.orders).toHaveLength(orders + 1);
          expect(app.model().playingTrackId).toBe(secondTrack.id);
          // The player holds the track now: there is nothing to queue it
          // after, and its page is the player, expanded.
          expect(page.getByRole("button", { name: /^Add to queue/ }).query()).toBeNull();
          expect(document.getElementById("player")?.dataset["layout"]).toBe("expanded");

          // On a desktop's screen the player does not expand: the page is the
          // track's own, and the track's control.
          yield* Effect.promise(() => page.viewport(1280, 800));
          app.fakes.engine.say(sound);
          yield* app.rest;
          expect(app.container.querySelector("#track-page button[aria-busy]")?.textContent).toBe(
            "Pause",
          );
        }),
    ));
});

describe("the navigation draws back only to make room for the island (navigation rule 11)", () => {
  test("whole with nothing played, however far the page goes; drawn back once there is an island", () =>
    played(atNew(), newAnswered, (app) =>
      Effect.gen(function* () {
        app.fakes.gestures.scroll("new-page", 400);
        yield* app.rest;
        expect(app.model().navigation).toBe("Open");

        // The island comes with the page in its middle. The way down is
        // followed from there, once the page is at rest, and no longer from
        // the top it was at long before: a way up is no way down.
        yield* app.playRow(firstTrack.id);
        yield* app.wait(Duration.toMillis(SCROLL_ENDS_AFTER));
        app.fakes.gestures.scroll("new-page", 300);
        yield* app.rest;
        expect(app.model().navigation).toBe("Open");
        app.fakes.gestures.scroll("new-page", 600);
        yield* app.rest;
        expect(app.model().navigation).toBe("Minimized");
        app.fakes.gestures.scroll("new-page", 0);
        yield* app.rest;
        expect(app.model().navigation).toBe("Open");
      }),
    ));
});

describe("the island of a desktop's screen (playback rule 13)", () => {
  /** The app on a desktop's screen, New on it and its first track sounding. */
  const onDesktop = (
    script: CatalogScript,
    then: (app: Played) => Effect.Effect<void, unknown, TestClock.TestClock | Scope.Scope>,
  ) =>
    page.viewport(1280, 800).then(() =>
      played(atNew(), { ...newAnswered, ...script }, (app) =>
        Effect.gen(function* () {
          yield* app.playRow(firstTrack.id);
          app.fakes.engine.say({ ...sound, positionSeconds: 42 });
          yield* app.rest;
          yield* then(app);
        }),
      ),
    );

  const seek = (): HTMLInputElement =>
    document.querySelector<HTMLInputElement>('[data-layout="island"] input[type="range"]')!;

  test("asks the engine where the sound is every 250 ms, and only while there is sound (playback rule 2)", () =>
    onDesktop({}, (app) =>
      Effect.gen(function* () {
        const asked = app.fakes.engine.asks();
        expect(asked).toBeGreaterThan(0);
        // Moved one place at a time, as the clock goes.
        for (let place = 1; place <= 4; place += 1) {
          yield* app.wait(250);
          expect(app.fakes.engine.asks()).toBe(asked + place);
        }
        yield* app.press(new RegExp(`^Pause: ${firstTrack.title}$`));
        yield* app.wait(1000);
        expect(app.fakes.engine.asks()).toBe(asked + 4);
      }),
    ));

  test("has the progress of the sound, moved with the keys", () =>
    onDesktop({}, (app) =>
      Effect.gen(function* () {
        expect(seek().value).toBe("42");
        expect(seek().getAttribute("aria-valuetext")).toBe("0:42 of 3:34");
        yield* Effect.sync(() => seek().focus());
        yield* Effect.promise(() => userEvent.keyboard("{ArrowRight}"));
        yield* app.rest;
        expect(app.fakes.engine.orders.at(-1)).toEqual({
          _tag: "Seek",
          order: 2,
          positionSeconds: 43,
        });
        const bar = document.querySelector("[data-seek]");
        expect(bar?.getAttribute("data-seek")).toBe("Seeking");
        app.fakes.engine.say({ phase: "Sounding", positionSeconds: 43 });
        yield* app.rest;
        expect(bar?.getAttribute("data-seek")).toBe("Settled");
      }),
    ));

  test("its words are no link, and Previous is not to be pressed on the first track", () =>
    onDesktop({}, () =>
      Effect.sync(() => {
        expect(island()?.querySelector("a")).toBeNull();
        const previous = page.getByRole("button", { name: "Previous track" }).element();
        expect(previous.getAttribute("aria-disabled")).toBe("true");
        expect(previous.getAttribute("tabindex")).toBe("0");
      }),
    ));

  test("a page chosen from its menu takes the screen, with its failure when it has none else to say", () =>
    onDesktop({ AlbumDetail: [Answer.later("1 second", Answer.unavailable)] }, (app) =>
      Effect.gen(function* () {
        yield* Effect.promise(() =>
          userEvent.click(document.getElementById("player-more-button")!),
        );
        yield* Effect.promise(() =>
          userEvent.click(page.getByRole("menuitem", { name: /Go to album/ })),
        );
        yield* app.rest;
        // The page on screen is held, and the menu's own control says so.
        expect(app.model().route._tag).toBe("New");
        expect(document.getElementById("player-more-button")?.getAttribute("aria-busy")).toBe(
          "true",
        );
        // There is no row to say it, so the shell does, and the menu is closed.
        expect(
          app.container.querySelector('[data-navigation] > [role="status"]')?.textContent,
        ).toBe("Loading Album");
        expect(document.getElementById("player-more-button")?.getAttribute("aria-expanded")).toBe(
          "false",
        );
        yield* app.wait(1000);
        expect(app.model().route._tag).toBe("Album");
        expect(app.container.querySelector("#album-page")?.textContent).toContain("Try again");
      }),
    ));
});

describe("the queue beside the page (playback rule 13)", () => {
  const [, second, , , fifth] = trending.tracks;

  const column = (): HTMLElement | null => document.querySelector("#player-queue-column");

  const card = (): Element | null => column()?.querySelector("h3 + div") ?? null;

  const later = (): ReadonlyArray<string> =>
    Array.from(column()?.querySelectorAll("li") ?? [], (row) => row.textContent);

  /** Presses the row of the column that plays a song, which is named with no length. */
  const playFromColumn = (app: Played, track: (typeof trending.tracks)[number] | undefined) =>
    app.press(new RegExp(`^Play: ${track?.title} by ${track?.artist.name}$`));

  const handleOf = (title: string) => page.getByRole("button", { name: `Move: ${title}` });

  /** The app on a desktop's screen, New's first track sounding, and the queue opened beside it. */
  const beside = (
    then: (app: Played) => Effect.Effect<void, unknown, TestClock.TestClock | Scope.Scope>,
  ) =>
    page.viewport(1280, 800).then(() =>
      played(atNew(), newAnswered, (app) =>
        Effect.gen(function* () {
          yield* app.playRow(firstTrack.id);
          app.fakes.engine.say({ ...sound, positionSeconds: 42 });
          yield* app.rest;
          yield* app.press(/^Queue$/);
          yield* then(app);
        }),
      ),
    );

  test("lists what plays next on a card and the rest under it, with the page in reach, until it is closed", () =>
    beside((app) =>
      Effect.gen(function* () {
        const control = page.getByRole("button", { name: "Queue", exact: true }).element();
        expect(control.getAttribute("aria-expanded")).toBe("true");
        expect(control.getAttribute("aria-controls")).toBe(column()?.id);
        expect(control.hasAttribute("data-lit")).toBe(true);
        expect(card()?.textContent).toContain(second?.title);
        // Each by its place in all that is played: the current song is the first.
        expect(later()).toHaveLength(trending.tracks.length - 3);
        expect(later()[0]).toMatch(/^03/);
        expect(column()?.textContent).toContain(`${later().length} songs`);
        expect(app.model().route._tag).toBe("New");
        expect(document.querySelector("#new-page:not([inert] *, [inert])")).not.toBeNull();

        yield* playFromColumn(app, fifth);
        expect(app.model().playingTrackId).toBe(fifth?.id);
        expect(later()).toHaveLength(trending.tracks.length - 6);

        yield* app.press(/^Close the queue$/);
        expect(column()).toBeNull();
        expect(control.getAttribute("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(control);
      }),
    ));

  test("a song is moved with the keys out of its card, and carried back onto it, and nothing sounds differently", () =>
    beside((app) =>
      Effect.gen(function* () {
        const orders = app.fakes.engine.orders.length;
        const title = second?.title ?? "";
        yield* Effect.promise(async () => {
          await handleOf(title).click();
          await userEvent.keyboard("{Enter}{ArrowDown}{Enter}");
        });
        yield* app.rest;
        expect(card()?.textContent).not.toContain(title);
        expect(later()[0]).toContain(`03${title}`);
        // The focus is on its handle, where the song now is.
        expect(document.activeElement).toBe(handleOf(title).element());

        yield* Effect.promise(() =>
          userEvent.dragAndDrop(handleOf(title), page.elementLocator(card()!), {
            targetPosition: { x: 40, y: 10 },
          }),
        );
        yield* app.rest;
        expect(card()?.textContent).toContain(title);
        expect(app.fakes.engine.orders).toHaveLength(orders);
        expect(app.model().playingTrackId).toBe(firstTrack.id);
      }),
    ));

  test("is gone on a compact screen, and there again on a desktop's, with nothing to come said so", () =>
    beside((app) =>
      Effect.gen(function* () {
        yield* Effect.promise(() => page.viewport(800, 800));
        yield* app.rest;
        expect(column()).toBeNull();
        yield* Effect.promise(() => page.viewport(1280, 800));
        yield* app.rest;
        const last = trending.tracks.findLast((track) => track.previewUrl !== null);
        yield* playFromColumn(app, last);
        expect(column()?.textContent).toContain("No upcoming songs.");
      }),
    ));
});

describe("a reload finds nothing current (playback rule 9)", () => {
  test("on an entry a push left, whose state the Router saved, and on the one it went to", async () => {
    const history = atNew();
    const script: CatalogScript = {
      ...newAnswered,
      GenreList: [Answer.value(allGenres)],
      AlbumDetail: [Answer.value(fullAlbum)],
    };
    await played(history, script, (app) =>
      Effect.gen(function* () {
        yield* app.playRow(firstTrack.id);
        app.fakes.engine.say(sound);
        yield* app.rest;
        yield* Effect.sync(() =>
          app.container
            .querySelector<HTMLAnchorElement>('a[href="/genres"]:not([inert] *)')
            ?.click(),
        );
        yield* app.rest;
        expect(history.entries()).toEqual(["/new", "/genres"]);
        expect(island()).not.toBeNull();
      }),
    );
    // NOTE: the Router saved the state of what was mounted as the push left
    // New's entry: the page reloaded there starts from it, and the player
    // from nothing.
    const reloaded = (index: number) => {
      history.go(index - history.index());
      return played(history, script, (app) =>
        Effect.sync(() => {
          expect(island()).toBeNull();
          expect(app.model().playingTrackId).toBeNull();
          expect(app.container.querySelector("[data-player]")).toBeNull();
          expect(app.fakes.engine.orders).toEqual([]);
        }),
      );
    };
    await reloaded(1);
    await reloaded(0);
  });
});
