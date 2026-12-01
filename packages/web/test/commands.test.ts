import { expect, it } from "@effect/vitest";
import { Html } from "@effect/ui/html";
import { BrowserHost } from "@effect/ui/html";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import { pipe } from "effect/Function";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";
import { afterEach, beforeEach, describe, vi } from "vite-plus/test";
import * as Timing from "../src/timing.ts";
import { FocusElement, LetGoOfSearchField, PaintSystemBar, ScrollPageToTop } from "../src/App.ts";
import { CrashFallback } from "../src/components/Crash.ts";
import { TurnRow } from "../src/components/Turning.ts";
import { MicrotaskScheduler } from "../src/scheduler.ts";
import { PAGE_IDS, SEARCH_FIELD_ID } from "../src/view/documentIds.ts";
import { PICTURE_WAIT, preparePictures } from "../src/view/pictures.ts";
import { track } from "./catalogFixtures.ts";
import { wordsOf } from "../src/words/words.ts";

/** What the page that says the app stopped is titled, in the language a test's document speaks. */
const CRASH_TITLE = wordsOf(undefined).crash.title;

// WHAT THE COMMANDS DO TO THE DOCUMENT

// The stories settle the shell's Commands and never run them. These run the
// ones whose effect is itself a requirement: where the focus lands on a list
// the listener comes back to, how a row is turned, how long a page waits for
// its first pictures and what is written of that wait, and the page that
// stands when the app stops. The ten seconds a reply is given are in
// `protocol.test.ts` and `app.play.test.ts`, and the typing pause in
// `search.play.test.ts`.

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("the focus, given back to what a list was left by (navigation rule 9)", () => {
  const focus = (selector: string, orElse: string | null) =>
    FocusElement.make({ selector, orElse, preventScroll: true }).effect;
  const row = `#${PAGE_IDS.New} [data-track-row="${track.id}"]`;
  const page = (content: string): void => {
    document.body.innerHTML = `<div id="${PAGE_IDS.New}" tabindex="0">${content}</div>`;
  };

  it.live("goes to the row, and to one that is no longer a link too", () =>
    Effect.gen(function* () {
      page(`<a href="#" data-track-row="other">Another</a>
        <a href="#" data-track-row="${track.id}">The one</a>`);
      yield* focus(row, `#${PAGE_IDS.New}`);
      expect(document.activeElement?.textContent).toBe("The one");

      page(`<div tabindex="-1" data-track-row="${track.id}">Gone</div>`);
      yield* focus(row, `#${PAGE_IDS.New}`);
      expect(document.activeElement?.textContent).toBe("Gone");
    }),
  );

  it.live("goes to the page when the list no longer has it", () =>
    Effect.gen(function* () {
      page(`<a href="#" data-track-row="other">Another</a>`);
      yield* focus(row, `#${PAGE_IDS.New}`);
      expect(document.activeElement?.id).toBe(PAGE_IDS.New);
    }),
  );

  it.live("waits for what takes it to be shown: a page kept till then holds no focus", () =>
    Effect.gen(function* () {
      page(`<a href="#" data-track-row="${track.id}">The one</a>`);
      const kept = document.getElementById(PAGE_IDS.New);
      kept?.setAttribute("inert", "");
      setTimeout(() => kept?.removeAttribute("inert"), 40);
      yield* focus(row, `#${PAGE_IDS.New}`);
      expect(document.activeElement?.textContent).toBe("The one");
    }),
  );
});

it.live("a page chosen again goes to its top, and Search's field lets go of the focus", () =>
  Effect.gen(function* () {
    document.body.innerHTML = `
      <div id="${PAGE_IDS.New}" style="height: 100px; overflow-y: auto">
        <h1 id="${PAGE_IDS.New}-title">New</h1><div style="height: 900px"></div>
      </div>
      <input id="${SEARCH_FIELD_ID}">`;
    const page = document.getElementById(PAGE_IDS.New);
    page?.scrollTo({ top: 500 });
    expect(page?.scrollTop).toBe(500);
    yield* ScrollPageToTop.make({ pageId: PAGE_IDS.New }).effect;
    expect(page?.scrollTop).toBeLessThan(50);

    document.getElementById(SEARCH_FIELD_ID)?.focus();
    yield* LetGoOfSearchField.make({}).effect;
    expect(document.activeElement).toBe(document.body);
  }),
);

it.live(
  "the bar a phone draws takes the ground of the app's pages (How it looks and installs, 8)",
  () =>
    Effect.gen(function* () {
      const colour = document.createElement("meta");
      colour.name = "theme-color";
      colour.content = "#efdfec";
      colour.dataset["canvas"] = "#ffffff";
      document.head.append(colour);
      yield* PaintSystemBar.make({}).effect;
      expect(colour.content).toBe("#ffffff");
      colour.remove();
    }),
);

it.live("an arrow turns its row to the first tile not seen whole, and one gone is left alone", () =>
  Effect.gen(function* () {
    document.body.innerHTML = `
      <ul id="row" style="display: flex; width: 250px; margin: 0; padding: 0; overflow-x: auto; list-style: none">
        ${'<li style="flex: none; width: 100px">Tile</li>'.repeat(8)}
      </ul>`;
    const row = document.getElementById("row");
    const turned = (left: number) =>
      Effect.promise(() => vi.waitFor(() => expect(row?.scrollLeft).toBe(left)));
    yield* TurnRow.make({ rowId: "row", way: "Onward" }).effect;
    yield* turned(200);
    yield* TurnRow.make({ rowId: "row", way: "Back" }).effect;
    yield* turned(0);
    yield* TurnRow.make({ rowId: "gone", way: "Onward" }).effect;
  }),
);

describe("the wait for a page's first pictures (navigation rule 1)", () => {
  beforeEach(() => {
    performance.clearMeasures();
  });

  /** A browser in which a picture's decoding ends when the test says so. */
  const picturesThat = (decode: () => Promise<void>): ReadonlyArray<string> => {
    const asked: Array<string> = [];
    vi.stubGlobal(
      "Image",
      class {
        set src(url: string) {
          asked.push(url);
        }
        decode = decode;
      },
    );
    return asked;
  };

  /** Each wait the Tracer wrote, with what was said of it. */
  const written = () =>
    performance
      .getEntriesByType("measure")
      .map((measure) => [measure.name, "detail" in measure ? measure.detail : undefined]);

  it.effect("holds the page for 300 ms while they never finish, and not a moment more", () =>
    Effect.gen(function* () {
      expect(Duration.toMillis(PICTURE_WAIT)).toBe(300);
      const urls = ["https://img.test/a", "https://img.test/b"];
      const asked = picturesThat(() => new Promise<void>(() => {}));
      const waiting = yield* Effect.forkChild(
        preparePictures(urls).pipe(Effect.provide(Timing.layer)),
      );
      yield* TestClock.adjust(Duration.millis(299));
      expect(waiting.pollUnsafe()).toBeUndefined();
      expect(asked).toEqual(urls);
      yield* TestClock.adjust(Duration.millis(1));
      yield* Fiber.join(waiting);
      expect(written()).toMatchObject([["pictures", { pictures: 2, ended: "RanOut" }]]);
    }),
  );

  it.effect("is over at once for pictures that are ready, or fail to load, and for none", () =>
    Effect.gen(function* () {
      picturesThat(() => Promise.resolve());
      yield* pipe(
        preparePictures(["https://img.test/a"]),
        Effect.withSpan("AlbumDetail"),
        Effect.provide(Timing.layer),
      );
      expect(written()).toMatchObject([["AlbumDetail: pictures", { pictures: 1, ended: "Ready" }]]);

      picturesThat(() => Promise.reject(new Error("not a picture")));
      yield* preparePictures(["https://img.test/b"]);
      yield* preparePictures([]);
    }),
  );
});

it.live(
  "the page that says the app stopped stands when it fails as it is mounted, with a way to reload",
  () =>
    Effect.gen(function* () {
      const container = document.createElement("div");
      document.body.append(container);
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const Failing = Html.component({
        name: "Failing",
        props: Schema.Struct({}),
        model: Schema.Struct({}),
        message: Schema.Never,
      }).make({
        init: () => ({}),
        update: ($) => $.model,
        view: () => {
          throw new Error("First page could not mount");
        },
      });
      yield* BrowserHost.mountEffect(Failing, {}, container, {
        fallback: (_failure, h) => CrashFallback(h),
      }).pipe(Effect.exit);
      yield* Effect.promise(() =>
        vi.waitFor(() => expect(container.querySelector("h1")?.textContent).toBe(CRASH_TITLE)),
      );
      const reload = container.querySelector("button");
      expect(reload?.textContent).toBe("Reload Bafle");
      expect(reload?.getAttribute("onclick")).toBe("location.reload()");
      expect(document.title).toBe(CRASH_TITLE);
      log.mockRestore();
    }).pipe(Effect.scoped, Effect.provide(MicrotaskScheduler)),
);
