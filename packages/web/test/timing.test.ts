import { expect, it } from "@effect/vitest";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import type * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import { pipe } from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as TestClock from "effect/testing/TestClock";
import * as Tracer from "effect/Tracer";
import { afterEach, beforeEach, vi } from "vite-plus/test";
import { PICTURE_WAIT, preparePictures } from "../src/view/pictures.ts";
import * as Timing from "../src/timing.ts";

// What the listener waits through is written to the browser's User Timing by the Tracer the app
// names, and by no other: a wait is a span, and the Commands that open one know nothing of where
// it is written.

const written = () =>
  performance
    .getEntriesByType("measure")
    .map((measure) => [measure.name, "detail" in measure ? measure.detail : undefined]);

beforeEach(() => {
  performance.clearMeasures();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A browser in which a picture's decoding ends when the test says so. */
const picturesThat = (decode: () => Promise<void>) =>
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      decode = decode;
    },
  );

it.effect(
  "a wait is written as it ends, after the Command it was part of, with what was said of it",
  () =>
    Effect.gen(function* () {
      yield* pipe(
        Effect.annotateCurrentSpan({ reply: "SucceededAlbumDetail" }),
        Timing.asWait("catalog"),
        Effect.withSpan("AlbumDetail"),
        Effect.provide(Timing.layer),
      );

      expect(written()).toEqual([
        [
          "AlbumDetail: catalog",
          {
            reply: "SucceededAlbumDetail",
            devtools: {
              dataType: "track-entry",
              track: "Bafle",
              properties: [["reply", "SucceededAlbumDetail"]],
            },
          },
        ],
      ]);
    }),
);

it.effect("only waits are written: a Command's own span, and any other, is not", () =>
  Effect.gen(function* () {
    yield* pipe(Effect.void, Effect.withSpan("ScrollPageToTop"), Effect.provide(Timing.layer));

    expect(written()).toEqual([]);
  }),
);

it.effect("under another Tracer a wait is a span like any other, and nothing is written", () =>
  Effect.gen(function* () {
    yield* pipe(Effect.void, Timing.asWait("catalog"));

    expect(written()).toEqual([]);
  }),
);

it.effect(
  "the wait for a page's first pictures says how many they were and that they were ready",
  () =>
    Effect.gen(function* () {
      picturesThat(() => Promise.resolve());

      yield* pipe(
        preparePictures(["https://img.test/a", "https://img.test/b"]),
        Effect.provide(Timing.layer),
      );

      expect(written()).toMatchObject([["pictures", { pictures: 2, ended: "Ready" }]]);
    }),
);

it.effect("a wait for pictures that ran out says so", () =>
  Effect.gen(function* () {
    picturesThat(() => new Promise<void>(() => {}));

    const waiting = yield* Effect.forkChild(
      pipe(preparePictures(["https://img.test/a"]), Effect.provide(Timing.layer)),
    );
    yield* TestClock.adjust(PICTURE_WAIT);
    yield* Fiber.join(waiting);

    expect(written()).toMatchObject([["pictures", { pictures: 1, ended: "RanOut" }]]);
    expect(Duration.toMillis(PICTURE_WAIT)).toBe(300);
  }),
);

// THE TRACER UNDER IT

// The app's Tracer stands over another, which in a build is the one that sends the spans on
// (`telemetry.ts`). Every span is that Tracer's own, a wait among them: it is written to the
// User Timing besides, and not in place of what that Tracer does with it.

/** A Tracer that notes each span it made as the span ends, and what was said of it by then. */
const noting = () => {
  const ended: Array<readonly [name: string, attributes: Record<string, unknown>]> = [];
  class Noted extends Tracer.NativeSpan {
    override end(endTime: bigint, exit: Exit.Exit<unknown, unknown>): void {
      super.end(endTime, exit);
      ended.push([this.name, Object.fromEntries(this.attributes)]);
    }
  }
  const layer = Layer.succeed(
    Tracer.Tracer,
    Tracer.make({ span: (options) => new Noted(options) }),
  );
  return { ended, layer: Layer.provideMerge(Timing.layer, layer) };
};

it.effect("a wait is the span of the Tracer under the app's, and is written besides", () =>
  Effect.gen(function* () {
    const under = noting();

    yield* pipe(
      Effect.annotateCurrentSpan({ reply: "Succeeded" }),
      Timing.asWait("catalog"),
      Effect.withSpan("AlbumDetail"),
      Effect.provide(under.layer),
    );

    expect(under.ended).toEqual([
      ["wait:catalog", { reply: "Succeeded" }],
      ["AlbumDetail", {}],
    ]);
    expect(written()).toMatchObject([["AlbumDetail: catalog", { reply: "Succeeded" }]]);
  }),
);

it.effect("what is traced under a wait is part of the wait's trace", () =>
  Effect.gen(function* () {
    const ids = yield* pipe(
      Effect.currentSpan,
      Effect.map((span) => [span.traceId, Option.map(span.parent, (parent) => parent.spanId)]),
      Effect.withSpan("inner"),
      Effect.zip(Effect.map(Effect.currentSpan, (wait) => [wait.traceId, wait.spanId])),
      Timing.asWait("catalog"),
      Effect.provide(noting().layer),
    );

    const [[innerTrace, innerParent], [waitTrace, waitSpan]] = ids;
    expect(innerTrace).toBe(waitTrace);
    expect(innerParent).toEqual(Option.some(waitSpan));
  }),
);
