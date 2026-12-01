import type { TrackSummary } from "@bafle/domain/Catalog/Track";
import { Renderer, Router } from "@effect/ui";
import { BrowserHost } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as Scope from "effect/Scope";
import { TestClock } from "effect/testing";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import {
  App,
  type AppModel,
  PLAYER_CLOSES,
  PLAYER_FACE_CLOSES,
  PLAYER_FACE_OPENS,
  PLAYER_OPENS,
  QUEUE_COLUMN_CLOSES,
  QUEUE_COLUMN_OPENS,
} from "../src/App.ts";
import { coverTransitionName } from "../src/components/Artwork.ts";
import { PLAYER_QUEUE_CLOSES, PLAYER_QUEUE_OPENS } from "../src/player/ExpandedPlayer.ts";
import { AppRoute, addressOf } from "../src/routes.ts";
import { MicrotaskScheduler } from "../src/scheduler.ts";
import { makeViewTransition } from "../src/viewTransitions.ts";
import { firstTrack, fullAlbum, fullTrack, secondTrack, trending } from "./visual/catalog.ts";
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

// THE EXPANDED PLAYER IN THE APP, PLAYED

// The whole app on a phone's screen, with a fake engine: the island opens
// into the player at once, on a sheet that is whole; its faces, its menu and
// its controls; the sheet swiped away by the scroll, and what it uncovers;
// its handle, Escape and Back, each back through the history; another track
// in the entry it has; and each transition as the host starts it and the
// browser takes its pictures (playback rules 4, 9 and 10).

type Played = Readonly<{
  container: HTMLElement;
  model: () => AppModel;
  fakes: Fakes;
  history: HistoryFake;
  /** Presses what `selector` finds, as a script would, with no pointer moved. */
  click: (selector: string) => Effect.Effect<void>;
  /** Presses the control called `name`. */
  press: (name: RegExp | string) => Effect.Effect<void>;
  keys: (keys: string) => Effect.Effect<void>;
  rest: Effect.Effect<void>;
}>;

// NOTE: a view transition is waited for to its end: it lies over the page
// while it runs, and a press that finds it in the way is tried again by
// Playwright with the control scrolled into view, which scrolls the sheet
// away with it.
const settle: Effect.Effect<void> = Effect.promise(async () => {
  await new Promise((resolve) => setTimeout(resolve, 250));
  await document.activeViewTransition?.finished;
});

const sound = { phase: "Sounding", maybeDurationSeconds: Option.some(214) } as const;

const answered: CatalogScript = {
  NewMusic: [Answer.value(trending)],
  TrackDetail: [Answer.value(fullTrack)],
};

/** The browser's host with the shell's own hook for view transitions, as the entry mounts the app on (`ShellHost`). */
const shellHost = () =>
  Layer.provideMerge(
    Layer.effect(
      Renderer.Renderer,
      Effect.map(Renderer.Renderer, ({ host }) => ({
        host: { ...host, viewTransition: makeViewTransition() },
      })),
    ),
    BrowserHost.layer(),
  );

/** Mounts the app on `history`, with fakes of its own, and runs `then` with it. */
const played = (
  history: HistoryFake,
  script: CatalogScript,
  then: (app: Played) => Effect.Effect<void, unknown, TestClock.TestClock | Scope.Scope>,
): Promise<void> => {
  const fakes = makeFakes({ ...answered, ...script });
  return Effect.gen(function* () {
    const container = document.createElement("div");
    document.body.append(container);
    yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
    const root = yield* Renderer.mount(App, Router.props(AppRoute), container);
    yield* settle;
    yield* then({
      container,
      fakes,
      history,
      model: () => {
        const current = root.model();
        if (current === undefined) throw new Error("The app has no Model");
        return current;
      },
      click: (selector) =>
        Effect.andThen(
          Effect.sync(() => {
            const found = document.querySelector(selector);
            if (!(found instanceof HTMLElement)) throw new Error(`Nothing at ${selector}`);
            found.click();
          }),
          settle,
        ),
      press: (name) =>
        Effect.andThen(
          Effect.promise(() => userEvent.click(page.getByRole("button", { name }))),
          settle,
        ),
      keys: (keys) =>
        Effect.andThen(
          Effect.promise(() => userEvent.keyboard(keys)),
          settle,
        ),
      rest: settle,
    });
  }).pipe(
    Effect.scoped,
    Effect.provide(
      Layer.mergeAll(shellHost(), routerOver(history), MicrotaskScheduler, fakes.layer),
    ),
    withHeldClock,
    Effect.runPromise,
  );
};

/** New on screen, its first track sounding, and the island pressed. */
const expanded = (
  script: CatalogScript,
  then: (app: Played) => Effect.Effect<void, unknown, TestClock.TestClock | Scope.Scope>,
) =>
  played(makeHistoryFake("/new"), script, (app) =>
    Effect.gen(function* () {
      yield* app.click(`#new-page [data-track="${CSS.escape(firstTrack.id)}"] [data-row-play]`);
      app.fakes.engine.say({ ...sound, positionSeconds: 42 });
      yield* app.rest;
      yield* app.click('[data-layout="island"] a');
      yield* then(app);
    }),
  );

const sheet = (): HTMLElement | null => document.querySelector('[data-layout="expanded"]');

const island = (): HTMLElement | null => document.querySelector('[data-layout="island"]');

const face = (): string | undefined => sheet()?.dataset["pane"];

const reach = (): string | undefined => document.getElementById("player-sheet")?.dataset["reach"];

const scroller = (): HTMLElement => document.getElementById("player-sheet-scroller")!;

/** What scrolls in the sheet. */
const content = (): HTMLElement => document.querySelector("[data-sheet-content]")!;

/**
 * A transition started: its types, the pieces the browser pictures apart, by
 * the names they travel under, whether the player was still expanded once
 * the old screen had been pictured, and how far down its box the sheet is as
 * the new one is.
 */
type Started = Readonly<{
  types: ReadonlyArray<string>;
  pieces: ReadonlyArray<string>;
  wasExpanded: boolean;
  sheetAt: number | undefined;
}>;

let started: Array<Promise<Started>> = [];

/** The last transition started. It fails where two pieces on screen carry one name, which ends it before it starts. */
const lastStarted = Effect.promise(() => started.at(-1) ?? Promise.reject(new Error("None")));

const piecesNow = (): ReadonlyArray<string> => {
  const groups = document.getAnimations().flatMap(({ effect }) => {
    const pseudo = effect instanceof KeyframeEffect ? effect.pseudoElement : null;
    return /^::view-transition-(?:group|old|new|image-pair)\((.+)\)$/.exec(pseudo ?? "")?.[1] ?? [];
  });
  return [...new Set(groups)];
};

beforeEach(async () => {
  await page.viewport(390, 844);
  started = [];
  const start = document.startViewTransition.bind(document);
  vi.spyOn(document, "startViewTransition").mockImplementation((options) => {
    if (typeof options !== "object" || options === null) throw new Error("Started untyped");
    let wasExpanded = false;
    const transition = start({
      ...options,
      update: () => {
        wasExpanded = sheet() !== null;
        return options.update?.();
      },
    });
    const sheetAt = transition.updateCallbackDone.then(
      () => document.getElementById("player-sheet-scroller")?.scrollTop,
    );
    const told = transition.ready.then(async () => ({
      types: [...(options.types ?? [])],
      pieces: piecesNow(),
      wasExpanded,
      sheetAt: await sheetAt,
    }));
    // NOTE: one that never starts fails the test that asks about it, and no other.
    told.catch(() => undefined);
    started.push(told);
    return transition;
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await page.viewport(414, 896);
});

describe("the island pressed", () => {
  test("is the player expanded at once, on a whole sheet, with its own entry and the focus", () =>
    expanded({ TrackDetail: [Answer.unanswered] }, (app) =>
      Effect.gen(function* () {
        expect(app.history.entries()).toEqual(["/new", `/track/${firstTrack.id}`]);
        expect(sheet()?.querySelector("h1")?.textContent).toBe(firstTrack.title);
        expect(face()).toBe("Artwork");
        expect(reach()).toBe("Whole");
        expect(scroller().scrollTop).toBe(scroller().scrollHeight - scroller().clientHeight);
        expect(document.activeElement).toBe(content());
        // It is the page: its id, and what it is called.
        expect(content().id).toBe("track-page");
        expect(content().getAttribute("role")).toBe("region");
        expect(document.title).toBe(`${firstTrack.title} · Bafle`);

        // There is one player, and what is behind it is hidden, with no navigation under it.
        expect(island()).toBeNull();
        expect(app.container.querySelector("[data-player]")).toBeNull();
        expect(document.getElementById("new-page")?.hasAttribute("inert")).toBe(true);
        expect(app.container.querySelector("header")?.checkVisibility()).toBe(false);

        // The island grows into it, and its cover travels.
        const cover = coverTransitionName(firstTrack.id);
        const { types, pieces, sheetAt } = yield* lastStarted;
        expect(types).toEqual([PLAYER_OPENS, cover]);
        expect(sheetAt).toBe(scroller().scrollTop);
        expect(pieces).toEqual(expect.arrayContaining(["player", cover]));

        // The engine is asked where the sound is, for the bar.
        expect(app.fakes.engine.asks()).toBeGreaterThan(0);
      }),
    ));
});

describe("the song's details, chosen from a row of the track the player holds", () => {
  test("are the player opened on that face, its cover landing on the thumbnail, and the song's the next time", () =>
    played(makeHistoryFake("/new"), {}, (app) =>
      Effect.gen(function* () {
        yield* app.click(`#new-page [data-track="${CSS.escape(firstTrack.id)}"] [data-row-play]`);
        app.fakes.engine.say({ ...sound, positionSeconds: 42 });
        yield* app.rest;
        yield* app.press(`More: ${firstTrack.title}`);
        yield* Effect.promise(() =>
          userEvent.click(page.getByRole("menuitem", { name: /Song details/ })),
        );
        yield* app.rest;

        // It is that track's page, taken at once, and what was asked for is on it.
        expect(app.history.entries()).toEqual(["/new", `/track/${firstTrack.id}`]);
        expect(face()).toBe("Details");
        expect(reach()).toBe("Whole");
        const cover = coverTransitionName(firstTrack.id);
        const { types, pieces } = yield* lastStarted;
        expect(types).toEqual([PLAYER_OPENS, cover, PLAYER_FACE_OPENS]);
        expect(pieces).toEqual(expect.arrayContaining(["player", cover]));

        // Closed, and opened again from its island, it shows the song.
        yield* app.press("Close the player");
        expect(sheet()).toBeNull();
        expect(app.model().playerOpensOn).toBe("Artwork");
        yield* app.click('[data-layout="island"] a');
        expect(face()).toBe("Artwork");
        expect((yield* lastStarted).types).toEqual([PLAYER_OPENS, cover]);
      }),
    ));
});

describe("another track in it", () => {
  test("is the same sheet with other words, in the entry it has, and no transition", () =>
    expanded({}, (app) =>
      Effect.gen(function* () {
        const same = sheet();
        const before = started.length;
        yield* app.press(/^Next track/);
        expect(sheet()).toBe(same);
        expect(sheet()?.querySelector("h1")?.textContent).toBe(secondTrack.title);
        expect(app.history.entries()).toEqual(["/new", `/track/${secondTrack.id}`]);
        expect(app.model().trail).toEqual([AppRoute.New()]);
        expect(started).toHaveLength(before);

        // However soon one press follows another: each is a task of its own.
        for (const name of ["Previous", "Next"]) {
          yield* Effect.sync(() =>
            sheet()?.querySelector<HTMLElement>(`[aria-label^="${name} track"]`)?.click(),
          );
          yield* Effect.promise(() => new Promise((resolve) => setTimeout(resolve, 0)));
        }
        yield* app.rest;
        expect(app.model().route).toEqual(AppRoute.Track({ params: { trackId: secondTrack.id } }));
        expect(app.history.entries()).toEqual(["/new", `/track/${secondTrack.id}`]);
        expect(app.model().trail).toEqual([AppRoute.New()]);

        yield* Effect.sync(() => app.history.go(-1));
        yield* app.rest;
        expect(app.model().route).toEqual(AppRoute.New());
        expect(island()?.textContent).toContain(secondTrack.title);
      }),
    ));
});

describe("gone on to the track whose page it was opened over", () => {
  /** Each track's page is its own. */
  const eachTrack: CatalogScript = {
    TrackDetail: [({ trackId }) => Answer.value({ ...fullTrack, id: trackId })],
  };
  const pageOf = (track: TrackSummary) => AppRoute.Track({ params: { trackId: track.id } });

  /**
   * New on screen and `plays` sounding; the page of `over`, opened from its
   * row, and the player opened over it, which then goes on to `over`.
   */
  const overItself = (
    plays: TrackSummary,
    over: TrackSummary,
    goesOn: (app: Played) => Effect.Effect<void>,
    then: (app: Played) => Effect.Effect<void, unknown, TestClock.TestClock | Scope.Scope>,
  ) =>
    played(makeHistoryFake("/new"), eachTrack, (app) =>
      Effect.gen(function* () {
        yield* app.click(`#new-page [data-track="${CSS.escape(plays.id)}"] [data-row-play]`);
        app.fakes.engine.say({ ...sound, positionSeconds: 42 });
        yield* app.rest;
        yield* app.press(`More: ${over.title}`);
        yield* Effect.promise(() =>
          userEvent.click(page.getByRole("menuitem", { name: /Song details/ })),
        );
        yield* app.rest;
        expect(sheet()).toBeNull();
        yield* app.click('[data-layout="island"] a');
        expect(app.history.entries()).toEqual([
          "/new",
          addressOf(pageOf(over)),
          addressOf(pageOf(plays)),
        ]);
        yield* goesOn(app);

        // It has rewritten its own entry, so two of one address stand side by side.
        expect(sheet()?.querySelector("h1")?.textContent).toBe(over.title);
        expect(app.history.entries()).toEqual([
          "/new",
          addressOf(pageOf(over)),
          addressOf(pageOf(over)),
        ]);
        expect(app.history.index()).toBe(2);
        expect(app.model().trail).toEqual([AppRoute.New(), pageOf(over)]);
        yield* then(app);
      }),
    );

  /** The player has closed onto New, as it was left: in reach, with the focus on the track's row. */
  const expectClosedOntoNew = (app: Played, over: TrackSummary) => {
    expect(sheet()).toBeNull();
    expect(app.model().route).toEqual(AppRoute.New());
    expect(app.model().trail).toEqual([]);
    expect(app.history.index()).toBe(0);
    expect(document.getElementById("new-page")?.hasAttribute("inert")).toBe(false);
    expect(island()?.hasAttribute("inert")).toBe(false);
    expect(
      document.activeElement?.closest("#new-page [data-track]")?.getAttribute("data-track"),
    ).toBe(over.id);
  };

  const next = (app: Played) => app.press(/^Next track/);
  const back = (app: Played) =>
    Effect.andThen(
      Effect.sync(() => app.history.go(-1)),
      app.rest,
    );

  test.each<
    readonly [
      how: string,
      plays: TrackSummary,
      over: TrackSummary,
      goesOn: (app: Played) => Effect.Effect<void>,
    ]
  >([
    ["with Next", firstTrack, secondTrack, next],
    [
      "with Previous",
      secondTrack,
      firstTrack,
      (app) =>
        Effect.gen(function* () {
          // Later than this, Previous would take the track back to its start.
          app.fakes.engine.say({ ...sound, positionSeconds: 1 });
          yield* app.rest;
          yield* app.press(/^Previous track/);
        }),
    ],
    [
      "by itself, as the one before ends",
      firstTrack,
      secondTrack,
      (app) =>
        Effect.andThen(
          Effect.sync(() =>
            app.fakes.engine.say({ ...sound, phase: "Ended", positionSeconds: 214 }),
          ),
          app.rest,
        ),
    ],
  ])("%s, one Back closes it, onto the page behind that one", (_, plays, over, goesOn) =>
    overItself(plays, over, goesOn, (app) =>
      Effect.gen(function* () {
        yield* back(app);
        expectClosedOntoNew(app, over);
        expect((yield* lastStarted).types).toEqual([PLAYER_CLOSES, coverTransitionName(over.id)]);
      }),
    ),
  );

  test.each<readonly [how: string, close: (app: Played) => Effect.Effect<void>]>([
    ["its handle", (app) => app.press("Close the player")],
    ["Escape", (app) => app.keys("{Escape}")],
  ])("%s closes it there too", (_, close) =>
    overItself(firstTrack, secondTrack, next, (app) =>
      Effect.andThen(
        close(app),
        Effect.sync(() => expectClosedOntoNew(app, secondTrack)),
      ),
    ),
  );

  test("a swipe uncovers that page and closes it onto it", () =>
    overItself(firstTrack, secondTrack, next, (app) =>
      Effect.gen(function* () {
        const before = started.length;
        yield* Effect.sync(() => {
          scroller().style.scrollSnapType = "none";
          scroller().scrollTo({ top: scroller().scrollTop / 2, behavior: "instant" });
        });
        yield* app.rest;
        expect(reach()).toBe("Partly");
        const behind = document.getElementById("new-page");
        expect(behind?.checkVisibility({ visibilityProperty: true })).toBe(true);

        yield* Effect.sync(() => scroller().scrollTo({ top: 0, behavior: "instant" }));
        yield* app.rest;
        expectClosedOntoNew(app, secondTrack);
        expect(started).toHaveLength(before);
      }),
    ));

  describe("gone back from, and forward to again", () => {
    const go = (app: Played, by: number) =>
      Effect.andThen(
        Effect.sync(() => app.history.go(by)),
        app.rest,
      );

    test("then gone on to that track, it is closed onto the page behind that one, by one Back", () =>
      overItself(
        firstTrack,
        secondTrack,
        (app) =>
          Effect.gen(function* () {
            yield* go(app, -1);
            expect(sheet()).toBeNull();
            yield* go(app, 1);
            expect(sheet()).not.toBeNull();
            // Another track rewrites its entry, and what is behind it is still known.
            yield* next(app);
          }),
        (app) =>
          Effect.gen(function* () {
            yield* back(app);
            expectClosedOntoNew(app, secondTrack);
          }),
      ));

    test("between the two entries of its page, it stays open forward, and one Back closes it", () =>
      overItself(firstTrack, secondTrack, next, (app) =>
        Effect.gen(function* () {
          yield* back(app);
          expectClosedOntoNew(app, secondTrack);
          yield* go(app, 1);
          yield* go(app, 1);
          expect(app.history.index()).toBe(2);
          expect(sheet()).not.toBeNull();
          expect(app.model().trail).toEqual([AppRoute.New(), pageOf(secondTrack)]);
          yield* back(app);
          expectClosedOntoNew(app, secondTrack);
        }),
      ));

    test.each<readonly [how: string, close: (app: Played) => Effect.Effect<void>]>([
      ["its handle", (app) => app.press("Close the player")],
      ["Escape", (app) => app.keys("{Escape}")],
      [
        "a swipe",
        (app) =>
          Effect.andThen(
            Effect.sync(() => scroller().scrollTo({ top: 0, behavior: "instant" })),
            app.rest,
          ),
      ],
    ])("%s closes it onto the page it was opened over, and not onto Home", (_, close) =>
      expanded({}, (app) =>
        Effect.gen(function* () {
          yield* back(app);
          yield* go(app, 1);
          expect(sheet()).not.toBeNull();
          yield* close(app);
          expect(app.history.entries()).toEqual(["/new", `/track/${firstTrack.id}`]);
          expectClosedOntoNew(app, firstTrack);
        }),
      ),
    );
  });

  test("and on to yet another, it closes onto the page it was opened over", () =>
    overItself(firstTrack, secondTrack, next, (app) =>
      Effect.gen(function* () {
        yield* next(app);
        yield* back(app);
        expect(sheet()).toBeNull();
        expect(app.model().route).toEqual(pageOf(secondTrack));
        expect(app.model().trail).toEqual([AppRoute.New()]);
      }),
    ));
});

describe("its faces", () => {
  test("its queue, where a song is chosen, and back by the same control or by its head, each from its top", () =>
    expanded({}, (app) =>
      Effect.gen(function* () {
        const cover = coverTransitionName(firstTrack.id);
        yield* app.press("Playing Next");
        expect(face()).toBe("Queue");
        const opened = yield* lastStarted;
        expect(opened.types).toEqual([PLAYER_QUEUE_OPENS, cover]);
        expect(opened.pieces).toEqual(expect.arrayContaining([cover, "player-deck"]));
        const control = page.getByRole("button", { name: "Playing Next" }).element();
        expect(control.getAttribute("aria-expanded")).toBe("true");
        const panel = document.getElementById(control.getAttribute("aria-controls") ?? "");
        expect(panel?.querySelectorAll("li")).toHaveLength(trending.tracks.length - 2);
        expect(panel?.querySelector("li")?.textContent).toBe(`02${secondTrack.title}`);

        yield* Effect.sync(() => content().scrollTo({ top: 200, behavior: "instant" }));
        expect(content().scrollTop).toBeGreaterThan(0);
        yield* app.press("Back to the song");
        expect(face()).toBe("Artwork");
        expect(content().scrollTop).toBe(0);
        expect((yield* lastStarted).types).toEqual([PLAYER_QUEUE_CLOSES, cover]);

        yield* app.press("Playing Next");
        const before = started.length;
        yield* app.click(`#player-queue [aria-label^="Play: ${secondTrack.title}"]`);
        expect(app.model().playingTrackId).toBe(secondTrack.id);
        expect(face()).toBe("Queue");
        expect(started).toHaveLength(before);
        yield* app.press("Playing Next");
        expect(face()).toBe("Artwork");
      }),
    ));

  test("a song of its queue is carried by its handle, over the sheet, or moved with the keys, and Escape gives that up alone", () =>
    expanded({}, (app) =>
      Effect.gen(function* () {
        yield* app.press("Playing Next");
        const titles = () =>
          Array.from(document.querySelectorAll("#player-queue li"), (row) => row.textContent);
        const [first, second] = titles();
        const handles = document.querySelectorAll<HTMLElement>(
          "#player-queue li [aria-label^=Move]",
        );
        const pointer = (type: string, over: Element | undefined, x = 0) => {
          const { left, top } = over?.getBoundingClientRect() ?? { left: 0, top: 0 };
          const at = { clientX: left + x + 2, clientY: top + 2 };
          return Effect.andThen(
            Effect.sync(() =>
              (type === "pointerdown" ? over : document)?.dispatchEvent(
                new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, ...at }),
              ),
            ),
            app.rest,
          );
        };

        yield* pointer("pointerdown", handles[1]);
        // The finger's drift to a side says nothing.
        yield* pointer("pointermove", handles[0], -200);
        const ghost = document.querySelector<HTMLElement>("#player-queue [popover]");
        expect(ghost?.matches(":popover-open")).toBe(true);
        const { left, right } = ghost!.firstElementChild!.getBoundingClientRect();
        expect([left, right]).toEqual([16, 390 - 16]);
        expect(document.querySelector("#player-queue [data-put]")?.textContent).toBe(first);
        yield* app.keys("{Escape}");
        expect(document.querySelector("#player-queue [popover]")).toBeNull();
        expect(face()).toBe("Queue");
        yield* pointer("pointerup", handles[0]);
        expect(titles().slice(0, 2)).toEqual([first, second]);

        yield* pointer("pointerdown", handles[1]);
        yield* pointer("pointermove", handles[0]);
        yield* pointer("pointerup", handles[0]);
        expect(titles()[0]?.slice(2)).toBe(second?.slice(2));

        // Moved with the keys, Escape gives that up alone too.
        const taken = document.querySelector<HTMLElement>("#player-queue li [aria-label^=Move]");
        taken?.focus();
        yield* app.keys("{Enter}{ArrowDown}");
        expect(taken?.getAttribute("aria-pressed")).toBe("true");
        yield* app.keys("{Escape}");
        expect(taken?.getAttribute("aria-pressed")).toBe("false");
        expect(titles()[0]?.slice(2)).toBe(second?.slice(2));
        expect(face()).toBe("Queue");
        expect(reach()).toBe("Whole");
      }),
    ));

  test("the song's details, from its menu, which say the catalog's failure there and are asked again there", () =>
    expanded({ TrackDetail: [Answer.unavailable, Answer.value(fullTrack)] }, (app) =>
      Effect.gen(function* () {
        yield* app.click("#player-more-button");
        yield* app.click('[role="menuitem"]:last-of-type');
        expect(face()).toBe("Details");
        expect(content().textContent).toContain("The song's details could not load.");
        // The controls keep working.
        yield* app.press(/^Pause/);
        expect(app.fakes.engine.orders.at(-1)?._tag).toBe("Pause");

        yield* app.press("Try again");
        expect(content().textContent).not.toContain("could not load");
        expect(content().querySelector("dl")?.textContent).toContain("Length");

        // That face is not offered from itself.
        yield* app.click("#player-more-button");
        expect(
          [...document.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent),
        ).toEqual(["Go to album"]);
      }),
    ));
});

describe("its menu", () => {
  test("Escape closes it and leaves the player, and Escape again closes the player", () =>
    expanded({}, (app) =>
      Effect.gen(function* () {
        yield* app.press(/^More: /);
        expect(document.querySelector('[role="menu"]')).not.toBeNull();
        yield* app.keys("{Escape}");
        // NOTE: it goes once its leaving has been drawn, which a busy machine takes longer over.
        yield* Effect.promise(async () => {
          await expect.poll(() => document.querySelector('[role="menu"]')).toBeNull();
        });
        expect(sheet()).not.toBeNull();

        const before = started.length;
        yield* app.keys("{Escape}");
        expect(sheet()).toBeNull();
        expect(app.model().route).toEqual(AppRoute.New());
        // Nothing is set moving for the keys.
        expect(started).toHaveLength(before);
      }),
    ));

  test("its album's page holds the player, which says so, and takes the screen when it comes", () =>
    expanded({ AlbumDetail: [Answer.later("1 second", Answer.value(fullAlbum))] }, (app) =>
      Effect.gen(function* () {
        yield* app.click("#player-more-button");
        yield* app.click('[role="menuitem"]');
        expect(sheet()).not.toBeNull();
        expect(document.getElementById("player-more-button")?.getAttribute("aria-busy")).toBe(
          "true",
        );
        yield* Effect.andThen(TestClock.adjust("1 second"), app.rest);
        expect(app.model().route._tag).toBe("Album");
        expect(sheet()).toBeNull();
        expect(island()?.hasAttribute("inert")).toBe(false);
      }),
    ));
});

describe("closed", () => {
  test("by its handle, back through the history: the sheet goes down as one piece, and the island comes in its place", () =>
    expanded({}, (app) =>
      Effect.gen(function* () {
        const cover = coverTransitionName(firstTrack.id);
        yield* app.press("Close the player");
        expect(sheet()).toBeNull();
        expect(app.history.index()).toBe(0);
        expect(app.model().route).toEqual(AppRoute.New());
        const { types, pieces, wasExpanded } = yield* lastStarted;
        expect(types).toEqual([PLAYER_CLOSES, cover]);
        // New is asked again behind itself, and not before the sheet has been
        // pictured: what its query says would draw it at once (`screenHeld.ts`).
        expect(wasExpanded).toBe(true);
        expect(pieces).toEqual(expect.arrayContaining(["root", "player"]));
        expect(pieces).not.toContain(cover);
        expect(island()?.hasAttribute("inert")).toBe(false);

        // Opened again, it shows the song, on a whole sheet.
        yield* app.click('[data-layout="island"] a');
        expect(face()).toBe("Artwork");
        expect(reach()).toBe("Whole");

        // Closed from another face, it says so: its cover is a thumbnail there.
        yield* app.press("Playing Next");
        yield* app.press("Close the player");
        expect((yield* lastStarted).types).toEqual([PLAYER_CLOSES, cover, PLAYER_FACE_CLOSES]);
      }),
    ));

  test("on a wider screen, it draws back into its island with its cover", () =>
    page.viewport(800, 900).then(() =>
      expanded({}, (app) =>
        Effect.gen(function* () {
          yield* app.press("Close the player");
          const { pieces } = yield* lastStarted;
          expect(pieces).toEqual(
            expect.arrayContaining(["player", coverTransitionName(firstTrack.id)]),
          );
        }),
      ),
    ));

  test("by a swipe, whose sheet uncovers the page it was opened over, out of reach, and is no transition", () =>
    expanded({}, (app) =>
      Effect.gen(function* () {
        const whole = scroller().scrollTop;
        const before = started.length;
        // Held part of the way down, as a finger holds it.
        yield* Effect.sync(() => {
          scroller().style.scrollSnapType = "none";
          scroller().scrollTo({ top: whole / 2, behavior: "instant" });
        });
        yield* app.rest;
        expect(reach()).toBe("Partly");
        expect(getComputedStyle(content()).overflowY).toBe("hidden");
        const behind = document.getElementById("new-page");
        expect(behind?.hasAttribute("inert")).toBe(true);
        expect(behind?.checkVisibility({ visibilityProperty: true })).toBe(true);
        expect(app.container.querySelector("header")?.checkVisibility()).toBe(true);
        expect(app.container.querySelector("[data-player]")).not.toBeNull();
        expect(island()?.hasAttribute("inert")).toBe(true);
        expect(document.querySelectorAll("#player")).toHaveLength(1);
        // What has a name in a view transition is on the sheet alone.
        for (const piece of island()?.querySelectorAll("*") ?? []) {
          expect(getComputedStyle(piece).viewTransitionName).toBe("none");
        }
        expect(getComputedStyle(island()!).viewTransitionName).toBe("none");

        // The swipe comes back: the page behind is hidden again.
        yield* Effect.sync(() => scroller().scrollTo({ top: whole, behavior: "instant" }));
        yield* app.rest;
        expect(reach()).toBe("Whole");
        expect(island()).toBeNull();
        expect(app.history.index()).toBe(1);

        yield* Effect.sync(() => scroller().scrollTo({ top: 0, behavior: "instant" }));
        yield* app.rest;
        expect(sheet()).toBeNull();
        expect(app.history.index()).toBe(0);
        expect(app.model().route).toEqual(AppRoute.New());
        expect(started).toHaveLength(before);
      }),
    ));
});

describe("the focus, over another track's page and over a list", () => {
  /** Each track's page is its own. */
  const eachTrack: CatalogScript = {
    TrackDetail: [({ trackId }) => Answer.value({ ...fullTrack, id: trackId })],
  };

  /** New on screen and its first track sounding; the second's page, opened from its row. */
  const onAnotherTracksPage = (
    then: (app: Played) => Effect.Effect<void, unknown, TestClock.TestClock | Scope.Scope>,
  ) =>
    played(makeHistoryFake("/new"), eachTrack, (app) =>
      Effect.gen(function* () {
        yield* app.click(`#new-page [data-track="${CSS.escape(firstTrack.id)}"] [data-row-play]`);
        app.fakes.engine.say({ ...sound, positionSeconds: 42 });
        yield* app.rest;
        yield* app.press(`More: ${secondTrack.title}`);
        yield* Effect.promise(() =>
          userEvent.click(page.getByRole("menuitem", { name: /Song details/ })),
        );
        yield* app.rest;
        expect(sheet()).toBeNull();
        expect(document.activeElement?.id).toBe("track-page");
        yield* then(app);
      }),
    );

  const WAYS_OUT: ReadonlyArray<
    readonly [how: string, close: (app: Played) => Effect.Effect<void>]
  > = [
    [
      "Back",
      (app) =>
        Effect.andThen(
          Effect.sync(() => app.history.go(-1)),
          app.rest,
        ),
    ],
    ["its handle", (app) => app.press("Close the player")],
    ["Escape", (app) => app.keys("{Escape}")],
    [
      "a swipe",
      (app) =>
        Effect.andThen(
          Effect.sync(() => {
            scroller().style.scrollSnapType = "none";
            scroller().scrollTo({ top: 0, behavior: "instant" });
          }),
          app.rest,
        ),
    ],
  ];

  test("opened over another track's page, the sheet takes it", () =>
    onAnotherTracksPage((app) =>
      Effect.gen(function* () {
        yield* app.click('[data-layout="island"] a');
        expect(sheet()).not.toBeNull();
        expect(document.activeElement).toBe(content());
      }),
    ));

  test.each(WAYS_OUT)("closed onto that page by %s, the page takes it", (_, close) =>
    onAnotherTracksPage((app) =>
      Effect.gen(function* () {
        yield* app.click('[data-layout="island"] a');
        yield* close(app);
        expect(sheet()).toBeNull();
        expect(app.model().route).toEqual(AppRoute.Track({ params: { trackId: secondTrack.id } }));
        expect(document.querySelectorAll("#track-page")).toHaveLength(1);
        expect(document.activeElement).toBe(document.getElementById("track-page"));
      }),
    ),
  );

  // There is no player to expand there: the two pages are of one kind, with one id.
  test("on a desktop's screen, from that page to the track's own and back, each page takes it", () =>
    page.viewport(1280, 800).then(() =>
      onAnotherTracksPage((app) =>
        Effect.gen(function* () {
          const pageOf = (track: typeof firstTrack) =>
            AppRoute.Track({ params: { trackId: track.id } });
          yield* app.click('[data-layout="island"] [aria-haspopup="menu"]');
          yield* Effect.promise(() =>
            userEvent.click(page.getByRole("menuitem", { name: /Song details/ })),
          );
          yield* app.rest;
          expect(app.model().route).toEqual(pageOf(firstTrack));
          expect(document.activeElement?.id).toBe("track-page");

          yield* Effect.sync(() => app.history.go(-1));
          yield* app.rest;
          expect(app.model().route).toEqual(pageOf(secondTrack));
          expect(document.activeElement?.id).toBe("track-page");
        }),
      ),
    ));

  test.each(WAYS_OUT)("closed onto a list by %s, the track's row takes it", (_, close) =>
    expanded({}, (app) =>
      Effect.gen(function* () {
        yield* close(app);
        expect(sheet()).toBeNull();
        expect(
          document.activeElement?.closest("#new-page [data-track]")?.getAttribute("data-track"),
        ).toBe(firstTrack.id);
      }),
    ),
  );
});

describe("its progress", () => {
  const bar = (): HTMLElement => sheet()!.querySelector("[data-seek]")!;

  test("dragged and given up with Escape, is where the sound is, asks nothing, and leaves the player open", () =>
    expanded({}, (app) =>
      Effect.gen(function* () {
        const orders = app.fakes.engine.orders.length;
        const rail = bar().firstElementChild!;
        const { left, top, width, height } = rail.getBoundingClientRect();
        const at = (share: number) => ({
          bubbles: true,
          cancelable: true,
          button: 0,
          buttons: 1,
          pointerId: 1,
          isPrimary: true,
          clientX: left + width * share,
          clientY: top + height / 2,
        });
        yield* Effect.sync(() => rail.dispatchEvent(new PointerEvent("pointerdown", at(0.5))));
        yield* app.rest;
        expect(bar().dataset["seek"]).toBe("Scrubbing");
        expect(sheet()?.querySelector("[data-elapsed]")?.textContent).toBe("1:47");

        yield* app.keys("{Escape}");
        expect(sheet()).not.toBeNull();
        expect(bar().dataset["seek"]).toBe("Settled");
        expect(sheet()?.querySelector("[data-elapsed]")?.textContent).toBe("0:42");

        // What is left of the drag says nothing.
        yield* Effect.sync(() => {
          document.dispatchEvent(new PointerEvent("pointermove", at(0.75)));
          document.dispatchEvent(new PointerEvent("pointerup", { ...at(0.75), buttons: 0 }));
        });
        yield* app.rest;
        expect(bar().dataset["seek"]).toBe("Settled");
        expect(app.fakes.engine.orders).toHaveLength(orders);

        // Escape is the sheet's again.
        yield* app.keys("{Escape}");
        expect(sheet()).toBeNull();
      }),
    ));
});

describe("the queue beside the page, on a desktop's screen", () => {
  test("comes in from its side and goes back off it, with the island on its way to its place", () =>
    page.viewport(1280, 800).then(() =>
      played(makeHistoryFake("/new"), {}, (app) =>
        Effect.gen(function* () {
          yield* app.click(`#new-page [data-track="${CSS.escape(firstTrack.id)}"] [data-row-play]`);
          app.fakes.engine.say({ ...sound, positionSeconds: 42 });
          yield* app.rest;
          yield* app.press("Queue");
          const opened = yield* lastStarted;
          expect(opened.types).toEqual([QUEUE_COLUMN_OPENS]);
          expect(opened.pieces).toEqual(
            expect.arrayContaining(["queue-column", "player", "island-light", "island-shadow"]),
          );
          yield* app.press("Close the queue");
          const closed = yield* lastStarted;
          expect(closed.types).toEqual([QUEUE_COLUMN_CLOSES]);
          expect(closed.pieces).toContain("queue-column");
          expect(app.history.entries()).toEqual(["/new"]);
        }),
      ),
    ));
});

describe("a track's own page, reached by its address", () => {
  test("is the player once its track is played, whose handle leads Home", () =>
    played(makeHistoryFake(`/track/${firstTrack.id}`), {}, (app) =>
      Effect.gen(function* () {
        expect(sheet()).toBeNull();
        yield* app.click("#track-page button");
        expect(sheet()).not.toBeNull();
        expect((yield* lastStarted).types).toEqual([
          PLAYER_OPENS,
          coverTransitionName(firstTrack.id),
        ]);
        expect(
          page.getByRole("link", { name: "Close the player" }).element().getAttribute("href"),
        ).toBe("/");
      }),
    ));
});
