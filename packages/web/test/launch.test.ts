import { Head, UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Schema from "effect/Schema";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import indexHtml from "../index.html?raw";
import styles from "../src/styles.css?raw";
import { PaintSystemBar } from "../src/App.ts";
import { CrashFallback } from "../src/components/Crash.ts";
import { showFailedLaunch } from "../src/failedLaunch.ts";
import { featured, fullAlbum } from "./visual/catalog.ts";
import { Answer } from "./layers.ts";
import { played } from "./played.ts";
import { wordsOf } from "../src/words/words.ts";

/** What the page that says the app stopped is titled, in the language a test's document speaks. */
const CRASH_TITLE = wordsOf(undefined).crash.title;

// THE PAGE THE APP IS LAUNCHED FROM

// What `index.html` holds outside the app and the app has to agree with: the
// mark that stands while the app launches, the colours of the bar a phone
// draws ("How it looks and installs", 8), and the file of the app's type.
// All are read from the real page, so none can be changed there without
// these tests hearing of it.
// The page that says the app stopped is here too, for what the mark gives
// way to: when any part of the app fails, the shell does, or there is
// nothing to start it on. Last, what the entry itself does of all that.

const launchPage = new DOMParser().parseFromString(indexHtml, "text/html");

/** What `selector` finds in `index.html`, as a piece of this document. */
const fromPage = (selector: string): Element => {
  const found = launchPage.querySelector(selector);
  if (found === null) throw new Error(`index.html has no ${selector}`);
  return document.importNode(found, true);
};

/** What says it is launching, as the shell does, until it is pressed and fails. */
const StopsAsItLaunches = Html.component({
  name: "StopsAsItLaunches",
  props: Schema.Struct({}),
  model: Schema.Struct({ stopped: Schema.Boolean }),
  message: UiSchema.TaggedEnum({ Pressed: {} }),
  restore: false,
}).make({
  init: () => ({ stopped: false }),
  update: () => ({ stopped: true }),
  head: () => [Head.title("Home · Bafle")],
  view: (h, model) => {
    if (model.stopped) throw new Error("The app stopped, as this test asks");
    return h.div
      .attr("data-launching", "")
      .children(h.button.on("click", { _tag: "Pressed" as const }).children("Stop"));
  },
});

/** Draws no `tag` from now on: what draws one fails. Gives back what undoes it. */
const failingToDraw = (tag: string): (() => void) => {
  const createElement = document.createElement.bind(document);
  const create = vi.spyOn(document, "createElement").mockImplementation((asked: string) => {
    if (asked === tag) throw new Error(`No ${asked} is drawn, as this test asks`);
    return createElement(asked);
  });
  return () => create.mockRestore();
};

/**
 * The page that says the app stopped is all there is in `container`, with
 * the way to reload, and the document goes on being titled so.
 */
const saysStopped = async (container: Element): Promise<void> => {
  await expect.poll(() => container.querySelector("h1")?.textContent).toBe(CRASH_TITLE);
  expect(container.children).toHaveLength(1);
  expect(container.querySelector("nav")).toBeNull();
  const reload = container.querySelector("button");
  expect(reload?.textContent).toBe("Reload Bafle");
  expect(reload?.getAttribute("onclick")).toBe("location.reload()");
  // NOTE: what was being drawn as it failed has been drawn by then, the head
  // last of all.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(document.title).toBe(CRASH_TITLE);
};

describe("the mark (How it looks and installs, 8)", () => {
  const { title } = document;
  let style: Element;
  let mark: Element;

  beforeEach(() => {
    style = fromPage("head > style");
    mark = fromPage("#root + #splash");
    document.head.append(style);
  });

  afterEach(() => {
    document.getElementById("root")?.remove();
    mark.remove();
    style.remove();
    document.title = title;
  });

  /** Makes `container` the app's place, with the mark right after it, as the page has them. */
  const asOnThePage = (container: HTMLElement): void => {
    container.id = "root";
    container.after(mark);
  };

  /** An app's place with nothing drawn in it yet, as the page opens. */
  const emptyPlace = (): HTMLElement => {
    const container = document.createElement("div");
    document.body.append(container);
    asOnThePage(container);
    return container;
  };

  /** The mark covers the screen: what is in the middle of it is the mark. */
  const stands = (): void => {
    expect(getComputedStyle(mark).display).toBe("grid");
    expect(getComputedStyle(mark).opacity).toBe("1");
    expect(mark.getBoundingClientRect().height).toBe(innerHeight);
    expect(mark.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2))).toBe(true);
  };

  /** The mark fades, and is then not in the page at all. */
  const givesWay = async (): Promise<void> => {
    expect(getComputedStyle(mark).pointerEvents).toBe("none");
    await expect.poll(() => getComputedStyle(mark).display).toBe("none");
  };

  test("stands before anything of the app is drawn", () => {
    emptyPlace();
    stands();
  });

  test("stands over the app's placeholders, and gives way to the first page", () =>
    played("/", { HomeFeed: [Answer.later("1 second", Answer.value(featured))] }, (app) =>
      Effect.gen(function* () {
        asOnThePage(app.container);
        expect(app.find("#home-page")).toBeDefined();
        stands();
        yield* app.wait(1000);
        yield* Effect.promise(givesWay);
      }),
    ));

  test("gives way to a first page that could not be asked, and stays away as it is asked again", () =>
    played("/", { HomeFeed: [Answer.unavailable, Answer.unanswered] }, (app) =>
      Effect.gen(function* () {
        asOnThePage(app.container);
        yield* Effect.promise(givesWay);
        yield* app.press("#home-page button");
        expect(app.says()).toBe("Loading Home");
        expect(getComputedStyle(mark).display).toBe("none");
      }),
    ));

  // NOTE: the navigation is drawn by the shell, inside the player, whose
  // failure it is then. A section is the first page's.
  test.for([
    { part: "the app", tag: "nav" },
    { part: "the first page", tag: "section" },
  ])(
    "gives way to the page that says the app stopped, when $part could not be drawn",
    async ({ tag }) => {
      const undo = failingToDraw(tag);
      try {
        await played("/", { HomeFeed: [Answer.unanswered] }, (app) =>
          Effect.gen(function* () {
            asOnThePage(app.container);
            yield* Effect.promise(() => saysStopped(app.container));
            yield* Effect.promise(givesWay);
          }),
        );
      } finally {
        undo();
      }
    },
  );

  test("gives way to it too when what the first page holds could not be drawn", async () => {
    let undo: (() => void) | undefined;
    try {
      await played("/", { HomeFeed: [Answer.later("1 second", Answer.value(featured))] }, (app) =>
        Effect.gen(function* () {
          asOnThePage(app.container);
          stands();
          undo = failingToDraw("a");
          yield* app.wait(1000);
          undo();
          yield* Effect.promise(() => saysStopped(app.container));
          yield* Effect.promise(givesWay);
        }),
      );
    } finally {
      undo?.();
    }
  });

  test("gives way to it too when the shell itself fails as the app launches", async () => {
    const container = emptyPlace();
    await Effect.gen(function* () {
      yield* BrowserHost.mountEffect(StopsAsItLaunches, {}, container, {
        fallback: (_failure, h) => CrashFallback(h),
      });
      yield* Effect.promise(() => expect.poll(() => document.title).toBe("Home · Bafle"));
      stands();
      container.querySelector("button")?.click();
      yield* Effect.promise(() => saysStopped(container));
      yield* Effect.promise(givesWay);
    }).pipe(Effect.scoped, Effect.runPromise);
  });

  test("gives way to it too when the app could not start", async () => {
    const container = emptyPlace();
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    stands();
    const shown = Effect.runFork(
      showFailedLaunch(container, Cause.die(new Error("Nothing to start on"))),
    );
    await saysStopped(container);
    expect(logged).toHaveBeenCalledOnce();
    await givesWay();
    await Effect.runPromise(Fiber.interrupt(shown));
    logged.mockRestore();
  });
});

test("a page that fails once the app has launched stops it, for good", async () => {
  const { title } = document;
  let undo: (() => void) | undefined;
  try {
    await played(
      "/",
      { HomeFeed: [Answer.value(featured)], AlbumDetail: [Answer.value(fullAlbum)] },
      (app) =>
        Effect.gen(function* () {
          undo = failingToDraw("ol");
          yield* app.press(`#home-page a[href="/album/${fullAlbum.id}"]`);
          undo();
          expect(app.history.entries().at(-1)).toBe(`/album/${fullAlbum.id}`);
          yield* Effect.promise(() => saysStopped(app.container));
          // Nothing the browser goes on telling the app brings it back.
          yield* app.go(-1);
          yield* Effect.promise(() => saysStopped(app.container));
        }),
    );
  } finally {
    undo?.();
    document.title = title;
  }
});

test("the bar a phone draws opens on the mark's ground, and then takes the one the page carries", async () => {
  const colours = Array.from(
    launchPage.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
    (colour) => document.importNode(colour, true),
  );
  expect(colours.map((colour) => colour.media)).toEqual([
    "(prefers-color-scheme: light)",
    "(prefers-color-scheme: dark)",
  ]);
  // The mark's two grounds, as its style has them for the mark's own theme:
  // light, and then dark.
  const launchStyle = launchPage.querySelector("head > style")?.textContent ?? "";
  const said = (name: string): string | undefined =>
    new RegExp(`:root \\{[^}]*--${name}: (#\\w+);`).exec(launchStyle)?.[1];
  expect(colours.map((colour) => colour.content)).toEqual([
    said("launch-ground"),
    said("launch-ground-dark"),
  ]);
  document.head.append(...colours);
  const pageGrounds = colours.map((colour) => colour.dataset["canvas"]);
  // The ground of the app's pages: light, and then dark, where it is the mark's.
  expect(pageGrounds).toEqual([said("launch-canvas"), said("launch-ground-dark")]);
  // And the light one is the app's own, as its style sheet has it.
  expect(pageGrounds[0]).toBe(/--color-canvas: (#\w+)/.exec(styles)?.[1]);
  await Effect.runPromise(PaintSystemBar.make({}).effect);
  expect(colours.map((colour) => colour.content)).toEqual(pageGrounds);
  colours.forEach((colour) => colour.remove());
});

// NOTE: a page that names another file than the sheet's has both fetched,
// and one asked for in another mode than the sheet's (`crossorigin`) has the
// one file fetched twice. Either way nothing on screen looks wrong: the
// words are only drawn in the system's type for longer, and with no network
// for good, since the service worker keeps what the page names.
test("the page names the file of the app's type that the sheet draws it with", () => {
  const preloads = Array.from(launchPage.querySelectorAll('link[rel="preload"][as="font"]'));
  const drawnWith = Array.from(styles.matchAll(/src: url\("([^"]+)"\)/g), ([, path]) =>
    String(new URL(path ?? "", "https://bafle.app/src/styles.css").pathname),
  );

  expect(drawnWith).toHaveLength(1);
  expect(preloads.map((link) => link.getAttribute("href"))).toEqual(drawnWith);
  expect(preloads.every((link) => link.hasAttribute("crossorigin"))).toBe(true);
});

describe("the entry the page names", () => {
  const named = launchPage.querySelector('script[type="module"]')?.getAttribute("src");
  let loads = 0;

  afterEach(() => vi.unstubAllEnvs());

  /**
   * Runs the entry in a document with no place for the app, so that nothing
   * is mounted, until the page has loaded. Says what it then asked the
   * browser to register as a service worker.
   */
  const registeredByEntry = async (): Promise<ReadonlyArray<string | URL>> => {
    expect(document.getElementById("root")).toBeNull();
    const register = vi
      .spyOn(navigator.serviceWorker, "register")
      .mockRejectedValue(new Error("A test registers no service worker"));
    // NOTE: a module is run once for each address it is asked for by.
    loads += 1;
    await import(/* @vite-ignore */ `${named}?load=${loads}`);
    window.dispatchEvent(new Event("load"));
    const registered = register.mock.calls.map(([script]) => script);
    register.mockRestore();
    return registered;
  };

  test("is the app's", () => expect(named).toBe("/src/entry.ts"));

  // NOTE: before the next one, whose entry goes on listening for the load.
  test("registers no service worker while the app is being worked on", async () => {
    expect(await registeredByEntry()).toEqual([]);
  });

  test("keeps the app's shell for when there is no network, in a build", async () => {
    vi.stubEnv("PROD", true);
    expect(await registeredByEntry()).toEqual(["/sw.js"]);
  });

  /** Runs the entry with a place for the app, which is then to say that the app stopped. */
  const stopsOnEntry = async (): Promise<void> => {
    const { title } = document;
    const root = document.createElement("div");
    root.id = "root";
    document.body.append(root);
    loads += 1;
    await import(/* @vite-ignore */ `${named}?load=${loads}`);
    await saysStopped(root);
    root.remove();
    document.title = title;
  };

  test("says the app stopped when it cannot start", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const media = vi.spyOn(window, "matchMedia").mockImplementation(() => {
      throw new Error("No media query is answered, as this test asks");
    });
    await stopsOnEntry();
    expect(logged).toHaveBeenCalledOnce();
    media.mockRestore();
    logged.mockRestore();
  });

  // NOTE: the last one, since it leaves the Router it started, and a document
  // has one. What the shell listens to is started once it is mounted, and
  // fails it: the wheel is one of the ways it hears of the listener by.
  test("says the app stopped when the shell fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const listen = document.addEventListener.bind(document);
    const listening = vi
      .spyOn(document, "addEventListener")
      .mockImplementation((type: string, listener: EventListenerOrEventListenerObject, options) => {
        if (type === "wheel") throw new Error("No wheel is heard, as this test asks");
        listen(type, listener, options);
      });
    await stopsOnEntry();
    // Said by the mount: the page a failed launch has logs its cause so.
    expect(logged).not.toHaveBeenCalled();
    listening.mockRestore();
    logged.mockRestore();
  });
});
