import { describe, expect, it } from "@effect/vitest";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import type * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import { test } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import {
  DRAWS_BACK_AFTER_PIXELS,
  DocumentGestures,
  type InputMethod,
  type PagePosition,
  SCROLL_ENDS_AFTER,
  TOP_WITHIN_PIXELS,
  followDown,
  inputMethodChanges,
  isAtTop,
  layer,
  makeFake,
  reachedTop,
  wentDown,
} from "../../src/ui/services/DocumentGestures.ts";
import {
  PAGE_IDS,
  SEARCH_FIELD_BOX_ATTRIBUTE,
  SEARCH_FIELD_ID,
} from "../../src/ui/view/documentIds.ts";

// The document's gestures as the Effect UI app hears them
// (`src/ui/services/DocumentGestures.ts`): the browser's Layer over the real
// document in Chromium, the two moments the dock is told of, held to the
// Foldkit app's rules (`src/subscription.ts`, `test/navigation.test.ts`),
// and the fake, held to the browser's Layer on what later tests rely on.

/** Everything `stream` tells while the test runs, in order. */
const heard = <A, R>(stream: Stream.Stream<A, never, R>) =>
  Effect.gen(function* () {
    const told: Array<A> = [];
    yield* Effect.forkScoped(
      Stream.runForEach(stream, (value) => Effect.sync(() => told.push(value))),
    );
    yield* Effect.yieldNow;
    return told;
  });

/** Waits by the browser's clock: two frames, by which a scroll set by script has been told. */
const settled = Effect.promise(
  () =>
    new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0))),
    ),
);

/** An element put in the document for the test, and taken out after it. */
const placed = <E extends HTMLElement>(
  element: E,
  parent: HTMLElement = document.body,
): Effect.Effect<E, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.sync(() => {
      parent.append(element);
      return element;
    }),
    (placedElement) => Effect.sync(() => placedElement.remove()),
  );

/** A page that scrolls, 200 pixels high over 2,000 of content, with a shelf in it that scrolls sideways. */
const pageOf = (pageId: string) =>
  Effect.gen(function* () {
    const page = document.createElement("div");
    page.id = pageId;
    page.style.cssText = "height: 200px; overflow-y: auto;";
    const content = document.createElement("div");
    content.style.height = "2000px";
    const shelf = document.createElement("div");
    shelf.style.cssText = "width: 100px; overflow-x: auto; white-space: nowrap;";
    const row = document.createElement("div");
    row.style.cssText = "width: 1000px; height: 10px;";
    shelf.append(row);
    page.append(shelf, content);
    yield* placed(page);
    return { page, shelf };
  });

const newPage = PAGE_IDS.New;
const homePage = PAGE_IDS.Home;

const at = (top: number, pageId: string = newPage): PagePosition => ({ pageId, top });

// THE BROWSER'S LAYER

describe("the browser's Layer", () => {
  it.live(
    "tells where a page stands each time it scrolls, and nothing of a shelf in it or of what is no page",
    () =>
      Effect.gen(function* () {
        const { page, shelf } = yield* pageOf(newPage);
        const other = yield* pageOf("no-page-of-the-app");
        const gestures = yield* DocumentGestures;
        const told = yield* heard(gestures.pagePositions);

        page.scrollTop = 100;
        yield* settled;
        shelf.scrollLeft = 50;
        other.page.scrollTop = 300;
        yield* settled;
        page.scrollTop = 40;
        yield* settled;

        expect(told).toEqual([at(100), at(40)]);
      }).pipe(Effect.provide(layer)),
  );

  it.live(
    "reads where a page stands now, within what it can scroll, and a page not there at its top",
    () =>
      Effect.gen(function* () {
        const { page } = yield* pageOf(newPage);
        const gestures = yield* DocumentGestures;

        page.scrollTop = 120;
        expect(yield* gestures.pagePosition(newPage)).toEqual(at(120));
        expect(yield* gestures.pagePosition(homePage)).toEqual(at(0, homePage));

        // A phone lets a page be pulled past its ends, and springs it back.
        const furthest = page.scrollHeight - page.clientHeight;
        Object.defineProperty(page, "scrollTop", { configurable: true, get: () => -30 });
        expect(yield* gestures.pagePosition(newPage)).toEqual(at(0));
        Object.defineProperty(page, "scrollTop", { configurable: true, get: () => furthest + 80 });
        expect(yield* gestures.pagePosition(newPage)).toEqual(at(furthest));
      }).pipe(Effect.provide(layer)),
  );

  it.live("tells a finger laid anywhere on the screen", () =>
    Effect.gen(function* () {
      const { page } = yield* pageOf(newPage);
      const gestures = yield* DocumentGestures;
      const told = yield* heard(gestures.touches);

      page.firstElementChild?.dispatchEvent(new Event("touchstart", { bubbles: true }));
      document.body.dispatchEvent(new Event("touchstart", { bubbles: true }));
      yield* settled;

      expect(told).toHaveLength(2);
    }).pipe(Effect.provide(layer)),
  );

  it.live(
    "tells the keys, a click the keys made, a press and a wheel, and not a click a pointer or a script made",
    () =>
      Effect.gen(function* () {
        const button = document.createElement("button");
        button.textContent = "Press";
        yield* placed(button);
        const gestures = yield* DocumentGestures;
        const told = yield* heard(gestures.inputMethods);
        const changes = yield* heard(inputMethodChanges);

        yield* Effect.promise(() => userEvent.keyboard("a"));
        // A trusted pointerdown, then a click that counts one press.
        yield* Effect.promise(() => userEvent.click(button));
        // Enter on the focused button: a trusted keydown, and a click with no count of presses.
        button.focus();
        yield* Effect.promise(() => userEvent.keyboard("{Enter}"));
        button.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));
        document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
        yield* settled;

        const expected: ReadonlyArray<InputMethod> = [
          "Keyboard",
          "Pointer",
          "Keyboard",
          "Keyboard",
          "Pointer",
        ];
        expect(told).toEqual(expected);
        expect(changes).toEqual(["Keyboard", "Pointer", "Keyboard", "Pointer"]);
      }).pipe(Effect.provide(layer)),
  );

  it.live(
    "tells a drag under Search's field while it has the focus, and not one on its box or once it let go",
    () =>
      Effect.gen(function* () {
        const box = document.createElement("div");
        box.setAttribute(`data-${SEARCH_FIELD_BOX_ATTRIBUTE}`, "");
        const field = document.createElement("input");
        field.id = SEARCH_FIELD_ID;
        const clear = document.createElement("button");
        box.append(field, clear);
        yield* placed(box);
        const { page } = yield* pageOf(PAGE_IDS.Search);
        const gestures = yield* DocumentGestures;
        const told = yield* heard(gestures.dragsUnderSearchField);
        const drag = (on: Element) => on.dispatchEvent(new Event("touchmove", { bubbles: true }));

        field.focus();
        drag(page);
        drag(field);
        drag(clear);
        field.blur();
        drag(page);
        yield* settled;

        expect(told).toHaveLength(1);
      }).pipe(Effect.provide(layer)),
  );
});

// WHAT THE DOCK IS TOLD

describe("following a page down", () => {
  test("it has gone down once it stands further below its highest point than the distance watched for", () => {
    expect(followDown(at(0), at(DRAWS_BACK_AFTER_PIXELS))[1]).toBe(false);
    expect(followDown(at(0), at(DRAWS_BACK_AFTER_PIXELS + 1))[1]).toBe(true);
  });

  test("one event can carry the whole distance: a turn of a wheel, a press of Space", () => {
    expect(followDown(at(0), at(300))[1]).toBe(true);
  });

  test("brought out in the middle of a page, the way down is measured from there", () => {
    expect(followDown(at(500), at(540))[1]).toBe(false);
    expect(followDown(at(500), at(549))[1]).toBe(true);
  });

  test("going up moves the highest point up with the page, and is never going down", () => {
    const [highest, hasGoneDown] = followDown(at(500), at(300));
    expect(highest).toEqual(at(300));
    expect(hasGoneDown).toBe(false);
    expect(followDown(highest, at(349))[1]).toBe(true);
  });

  test("another page is a new start, wherever it stands", () => {
    const [highest, hasGoneDown] = followDown(at(0), at(600, homePage));
    expect(highest).toEqual(at(600, homePage));
    expect(hasGoneDown).toBe(false);
  });

  test("the top is reached a little before the very top", () => {
    expect(isAtTop(at(TOP_WITHIN_PIXELS))).toBe(true);
    expect(isAtTop(at(TOP_WITHIN_PIXELS + 1))).toBe(false);
  });
});

/** The fake, provided to what a test runs. */
const withFake = <A, E>(
  run: (fake: ReturnType<typeof makeFake>) => Effect.Effect<A, E, DocumentGestures | Scope.Scope>,
) => {
  const fake = makeFake();
  return run(fake).pipe(Effect.provide(fake.layer));
};

describe("the dock's moments", () => {
  it.effect("from the top of a page, the way down is followed at once", () =>
    withFake((fake) =>
      Effect.gen(function* () {
        const told = yield* heard(wentDown(newPage));

        fake.scroll(newPage, DRAWS_BACK_AFTER_PIXELS);
        yield* Effect.yieldNow;
        expect(told).toHaveLength(0);
        fake.scroll(newPage, DRAWS_BACK_AFTER_PIXELS + 1);
        yield* Effect.yieldNow;
        expect(told).toHaveLength(1);
      }),
    ),
  );

  it.effect(
    "brought out in the middle of a page, a flick running on is no way down: the following starts where it comes to rest",
    () =>
      withFake((fake) =>
        Effect.gen(function* () {
          fake.standAt(newPage, 500);
          const told = yield* heard(wentDown(newPage));

          for (const top of [600, 700, 800]) {
            fake.scroll(newPage, top);
            yield* TestClock.adjust("100 millis");
          }
          expect(told).toHaveLength(0);
          yield* TestClock.adjust(SCROLL_ENDS_AFTER);

          fake.scroll(newPage, 800 + DRAWS_BACK_AFTER_PIXELS);
          yield* Effect.yieldNow;
          expect(told).toHaveLength(0);
          fake.scroll(newPage, 800 + DRAWS_BACK_AFTER_PIXELS + 1);
          yield* Effect.yieldNow;
          expect(told).toHaveLength(1);
        }),
      ),
  );

  it.effect(
    "a finger laid on the page ends the run at once, and the following starts from there",
    () =>
      withFake((fake) =>
        Effect.gen(function* () {
          fake.standAt(newPage, 500);
          const told = yield* heard(wentDown(newPage));

          fake.scroll(newPage, 700);
          fake.touch();
          yield* Effect.yieldNow;
          fake.scroll(newPage, 749);
          yield* Effect.yieldNow;
          expect(told).toHaveLength(1);
        }),
      ),
  );

  it.effect(
    "a page that was standing still is followed from where it stood, after that same moment",
    () =>
      withFake((fake) =>
        Effect.gen(function* () {
          fake.standAt(newPage, 500);
          const told = yield* heard(wentDown(newPage));

          yield* TestClock.adjust(SCROLL_ENDS_AFTER);
          fake.scroll(newPage, 549);
          yield* Effect.yieldNow;
          expect(told).toHaveLength(1);
        }),
      ),
  );

  it.effect(
    "drawn back, only the page on screen brings the navigation out, by reaching its top",
    () =>
      withFake((fake) =>
        Effect.gen(function* () {
          fake.standAt(newPage, 900);
          const told = yield* heard(reachedTop(newPage));

          fake.scroll(homePage, 0);
          fake.scroll(newPage, TOP_WITHIN_PIXELS + 1);
          yield* Effect.yieldNow;
          expect(told).toHaveLength(0);
          fake.scroll(newPage, TOP_WITHIN_PIXELS);
          yield* Effect.yieldNow;
          expect(told).toHaveLength(1);
        }),
      ),
  );

  it.effect("the way the listener reaches the app is told when it changes", () =>
    withFake((fake) =>
      Effect.gen(function* () {
        const told = yield* heard(inputMethodChanges);

        for (const method of ["Pointer", "Pointer", "Keyboard", "Keyboard", "Pointer"] as const) {
          fake.reach(method);
        }
        yield* Effect.yieldNow;
        expect(told).toEqual(["Pointer", "Keyboard", "Pointer"]);
      }),
    ),
  );
});

// THE FAKE, HELD TO THE BROWSER'S LAYER

/** What each of the service's streams holds while it runs: whether it is listening to anything. */
type Listening = Readonly<{
  pagePositions: boolean;
  touches: boolean;
  inputMethods: boolean;
  dragsUnderSearchField: boolean;
}>;

/** How a test moves the document: by hand in the real one, or through the fake. */
interface Driver {
  readonly layer: Layer.Layer<DocumentGestures>;
  /** A page scrolls to `top`. */
  readonly scroll: (pageId: string, top: number) => Effect.Effect<void, never, Scope.Scope>;
  readonly touch: Effect.Effect<void>;
  readonly reach: (method: InputMethod) => Effect.Effect<void, never, Scope.Scope>;
  /** A finger drags the page, away from Search's field, while the field has the focus. */
  readonly dragUnderSearchField: Effect.Effect<void, never, Scope.Scope>;
  readonly listening: () => Listening;
}

/** The document event each of the browser Layer's streams listens for. */
const LISTENED_FOR: Readonly<Record<keyof Listening, ReadonlyArray<string>>> = {
  pagePositions: ["scroll"],
  touches: ["touchstart"],
  inputMethods: ["keydown", "click", "pointerdown", "wheel"],
  dragsUnderSearchField: ["touchmove"],
};

/**
 * The listeners added to the document and not yet taken away, by event,
 * counted from here until the test ends: what the browser's Layer holds.
 */
const documentListeners = Effect.acquireRelease(
  Effect.sync(() => {
    const held = new Map<string, Set<EventListenerOrEventListenerObject>>();
    const add = document.addEventListener.bind(document);
    const remove = document.removeEventListener.bind(document);
    Object.defineProperties(document, {
      addEventListener: {
        configurable: true,
        value: (
          type: string,
          listener: EventListenerOrEventListenerObject,
          options?: boolean | AddEventListenerOptions,
        ) => {
          held.set(type, (held.get(type) ?? new Set()).add(listener));
          add(type, listener, options);
        },
      },
      removeEventListener: {
        configurable: true,
        value: (
          type: string,
          listener: EventListenerOrEventListenerObject,
          options?: boolean | EventListenerOptions,
        ) => {
          held.get(type)?.delete(listener);
          remove(type, listener, options);
        },
      },
    });
    return held;
  }),
  () =>
    Effect.sync(() => {
      Reflect.deleteProperty(document, "addEventListener");
      Reflect.deleteProperty(document, "removeEventListener");
    }),
);

/** Search's field, in its box, put in the document the first time it is asked for. */
const searchField = Effect.gen(function* () {
  const placedField = document.getElementById(SEARCH_FIELD_ID);
  if (placedField !== null) return placedField;
  const box = document.createElement("div");
  box.setAttribute(`data-${SEARCH_FIELD_BOX_ATTRIBUTE}`, "");
  const field = document.createElement("input");
  field.id = SEARCH_FIELD_ID;
  box.append(field);
  yield* placed(box);
  return field;
});

/** A button to press, put in the document the first time it is asked for. */
const pressable = Effect.gen(function* () {
  const placedButton = document.getElementById("press-me");
  if (placedButton !== null) return placedButton;
  const button = document.createElement("button");
  button.id = "press-me";
  button.textContent = "Press";
  return yield* placed(button);
});

const real: Effect.Effect<Driver, never, Scope.Scope> = Effect.map(documentListeners, (held) => ({
  layer,
  scroll: (pageId, top) =>
    Effect.gen(function* () {
      const page = document.getElementById(pageId) ?? (yield* pageOf(pageId)).page;
      page.scrollTop = top;
      yield* settled;
    }),
  touch: Effect.andThen(
    Effect.sync(() => document.body.dispatchEvent(new Event("touchstart", { bubbles: true }))),
    settled,
  ),
  reach: (method) =>
    Effect.gen(function* () {
      if (method === "Keyboard") {
        yield* Effect.promise(() => userEvent.keyboard("a"));
      } else {
        const button = yield* pressable;
        yield* Effect.promise(() => userEvent.click(button));
      }
      yield* settled;
    }),
  dragUnderSearchField: Effect.gen(function* () {
    const field = yield* searchField;
    field.focus();
    document.body.dispatchEvent(new Event("touchmove", { bubbles: true }));
    yield* settled;
  }),
  listening: () => {
    const holds = (types: ReadonlyArray<string>) =>
      types.some((type) => (held.get(type)?.size ?? 0) > 0);
    return {
      pagePositions: holds(LISTENED_FOR.pagePositions),
      touches: holds(LISTENED_FOR.touches),
      inputMethods: holds(LISTENED_FOR.inputMethods),
      dragsUnderSearchField: holds(LISTENED_FOR.dragsUnderSearchField),
    };
  },
}));

const faked: Effect.Effect<Driver> = Effect.sync(() => {
  const fake = makeFake();
  return {
    layer: fake.layer,
    // NOTE: each gesture is let through to whoever listens before the next,
    // as the real one is by the frames it waits for.
    scroll: (pageId, top) =>
      Effect.andThen(
        Effect.sync(() => fake.scroll(pageId, top)),
        Effect.yieldNow,
      ),
    touch: Effect.andThen(Effect.sync(fake.touch), Effect.yieldNow),
    reach: (method) =>
      Effect.andThen(
        Effect.sync(() => fake.reach(method)),
        Effect.yieldNow,
      ),
    dragUnderSearchField: Effect.andThen(Effect.sync(fake.dragUnderSearchField), Effect.yieldNow),
    listening: () => {
      const counts = fake.listening();
      return {
        pagePositions: counts.pagePositions > 0,
        touches: counts.touches > 0,
        inputMethods: counts.inputMethods > 0,
        dragsUnderSearchField: counts.dragsUnderSearchField > 0,
      };
    },
  };
});

/** Real time, for the browser's clock and Effect's alike: what a debounce waits for under `it.live`. */
const waitFor = (millis: number) =>
  Effect.promise(() => new Promise<void>((resolve) => setTimeout(resolve, millis)));

/** Runs a test with a driver, its Layer provided. */
const driving = <A, E>(
  makeDriver: Effect.Effect<Driver, never, Scope.Scope>,
  run: (driver: Driver) => Effect.Effect<A, E, DocumentGestures | Scope.Scope>,
) => Effect.flatMap(makeDriver, (driver) => run(driver).pipe(Effect.provide(driver.layer)));

describe.each([
  ["the browser's Layer", real],
  ["the fake", faked],
])("%s", (_name, makeDriver) => {
  it.live(
    "tells a scroll from when it starts listening, and the page then stands where it was told",
    () =>
      driving(makeDriver, (driver) =>
        Effect.gen(function* () {
          const gestures = yield* DocumentGestures;
          yield* driver.scroll(newPage, 30);
          expect(yield* gestures.pagePosition(newPage)).toEqual(at(30));
          const positions = yield* heard(gestures.pagePositions);
          const touches = yield* heard(gestures.touches);

          yield* driver.scroll(newPage, 100);
          yield* driver.touch;
          yield* Effect.yieldNow;

          expect(positions).toEqual([at(100)]);
          expect(touches).toHaveLength(1);
          expect(yield* gestures.pagePosition(newPage)).toEqual(at(100));
          expect(yield* gestures.pagePosition(homePage)).toEqual(at(0, homePage));
        }),
      ),
  );

  it.live(
    "tells the way the listener reaches the app, each time, and a drag under Search's field, from when it starts listening",
    () =>
      driving(makeDriver, (driver) =>
        Effect.gen(function* () {
          const gestures = yield* DocumentGestures;
          yield* driver.reach("Keyboard");
          yield* driver.dragUnderSearchField;
          const methods = yield* heard(gestures.inputMethods);
          const drags = yield* heard(gestures.dragsUnderSearchField);

          yield* driver.reach("Pointer");
          yield* driver.reach("Pointer");
          yield* driver.reach("Keyboard");
          yield* driver.dragUnderSearchField;
          yield* Effect.yieldNow;

          expect(methods).toEqual(["Pointer", "Pointer", "Keyboard"]);
          expect(drags).toHaveLength(1);
        }),
      ),
  );

  it.live("from the top of a page, the way down is followed at once", () =>
    driving(makeDriver, (driver) =>
      Effect.gen(function* () {
        yield* driver.scroll(newPage, 0);
        const told = yield* heard(wentDown(newPage));

        yield* driver.scroll(newPage, DRAWS_BACK_AFTER_PIXELS);
        expect(told).toHaveLength(0);
        yield* driver.scroll(newPage, DRAWS_BACK_AFTER_PIXELS + 1);
        expect(told).toHaveLength(1);
      }),
    ),
  );

  it.live(
    "brought out in the middle of a page, a flick running on is no way down, by the real clock",
    () =>
      driving(makeDriver, (driver) =>
        Effect.gen(function* () {
          yield* driver.scroll(newPage, 500);
          const told = yield* heard(wentDown(newPage));

          for (const top of [600, 700, 800]) {
            yield* driver.scroll(newPage, top);
            yield* waitFor(40);
          }
          expect(told).toHaveLength(0);
          yield* waitFor(Duration.toMillis(SCROLL_ENDS_AFTER) + 100);

          yield* driver.scroll(newPage, 800 + DRAWS_BACK_AFTER_PIXELS);
          expect(told).toHaveLength(0);
          yield* driver.scroll(newPage, 800 + DRAWS_BACK_AFTER_PIXELS + 1);
          expect(told).toHaveLength(1);
        }),
      ),
  );

  it.live(
    "drawn back, only the page on screen brings the navigation out, by reaching its top",
    () =>
      driving(makeDriver, (driver) =>
        Effect.gen(function* () {
          yield* driver.scroll(newPage, 900);
          yield* driver.scroll(homePage, 300);
          const told = yield* heard(reachedTop(newPage));

          yield* driver.scroll(homePage, 0);
          yield* driver.scroll(newPage, TOP_WITHIN_PIXELS + 1);
          expect(told).toHaveLength(0);
          yield* driver.scroll(newPage, TOP_WITHIN_PIXELS);
          expect(told).toHaveLength(1);
        }),
      ),
  );

  it.live(
    "lets go of everything it listened to once each stream has ended, and hears nothing more",
    () =>
      driving(makeDriver, (driver) =>
        Effect.gen(function* () {
          const gestures = yield* DocumentGestures;
          const nobody: Listening = {
            pagePositions: false,
            touches: false,
            inputMethods: false,
            dragsUnderSearchField: false,
          };
          expect(driver.listening()).toEqual(nobody);
          const gesturesMade = Effect.gen(function* () {
            yield* driver.scroll(newPage, 100);
            yield* driver.touch;
            yield* driver.reach("Pointer");
            yield* driver.dragUnderSearchField;
            yield* Effect.yieldNow;
          });

          const told = yield* Effect.scoped(
            Effect.gen(function* () {
              const listened = {
                positions: yield* heard(gestures.pagePositions),
                touches: yield* heard(gestures.touches),
                methods: yield* heard(gestures.inputMethods),
                drags: yield* heard(gestures.dragsUnderSearchField),
              };
              expect(driver.listening()).toEqual({
                pagePositions: true,
                touches: true,
                inputMethods: true,
                dragsUnderSearchField: true,
              });
              yield* gesturesMade;
              return listened;
            }),
          );
          expect(driver.listening()).toEqual(nobody);
          yield* driver.scroll(newPage, 300);
          yield* gesturesMade;

          expect(told).toEqual({
            positions: [at(100)],
            touches: [undefined],
            methods: ["Pointer"],
            drags: [undefined],
          });
        }),
      ),
  );
});
