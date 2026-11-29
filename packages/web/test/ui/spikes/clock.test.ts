import { Command, Subscription, UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Scheduler from "effect/Scheduler";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import * as Stream from "effect/Stream";
import { TestClock } from "effect/testing";
import { describe, expect, test } from "vite-plus/test";
import { MicrotaskScheduler } from "../../../src/ui/scheduler.ts";

// Spike 5h (EFFECT_UI_MIGRATION.md, step 5): a TestClock reaches the sleeps
// of Command and Subscription bodies under BrowserHost, in the real document,
// as it does under TestHost, so the picture driver can hold and move time
// with `TestClock.adjust` and needs no fake timer services.
//
// NOTE: a mounted tree runs its Commands and Subscriptions with the context
// it was mounted in (`ui/src/internal/runtime.ts:520-529`, `fork.ts:39-51`),
// so the TestClock has to be provided around `BrowserHost.mountEffect`. One
// provided only around `adjust` reaches nothing, and the tree goes by the
// real clock: the last test holds that.

// A BELL THAT RINGS A SECOND AFTER IT IS PRESSED

const BellMessage = UiSchema.TaggedEnum({ ClickedRing: {}, Rang: {}, Chimed: {} });

/** A Command that sleeps a second, as a timer of the app's would. */
const RingInASecond = Command.make("RingInASecond", {}, () =>
  Effect.as(Effect.sleep("1 second"), BellMessage.Rang()),
);

/**
 * Rings by a Command and chimes by a Subscription, each a second after the
 * press: the two ways the app's timers are written.
 */
const Bell = Html.component({
  name: "Bell",
  model: Schema.Struct({ pressed: Schema.Boolean, rang: Schema.Boolean, chimed: Schema.Boolean }),
  message: BellMessage,
}).make({
  init: () => ({ pressed: false, rang: false, chimed: false }),
  update: ($, message) =>
    BellMessage.match(message, {
      ClickedRing: () => $.evolve({ pressed: true }).run(RingInASecond.make()),
      Rang: () => $.evolve({ rang: true }),
      Chimed: () => $.evolve({ chimed: true }),
    }),
  subscriptions: ({ model }) => [
    model.pressed &&
      !model.chimed &&
      Subscription.make(
        "chime",
        Stream.fromEffect(Effect.as(Effect.sleep("1 second"), BellMessage.Chimed())),
      ),
  ],
  view: (h, model) =>
    h.div.children(
      h.button.on("click", BellMessage.ClickedRing()).children("Ring"),
      h.p.attr("data-rang", String(model.rang)).children(model.rang ? "Rang" : "Not rung"),
      h.p
        .attr("data-chimed", String(model.chimed))
        .children(model.chimed ? "Chimed" : "Not chimed"),
    ),
});

// IN THE REAL DOCUMENT

/** Waits by the browser's own clock, whatever Clock the Effect is given. */
const realWait = (millis: number): Effect.Effect<void> =>
  Effect.promise(() => new Promise<void>((resolve) => setTimeout(resolve, millis)));

/** What the bell in `container` shows, read off the document. */
const bellIn = (container: Element): { readonly rang: boolean; readonly chimed: boolean } => ({
  rang: container.querySelector("[data-rang]")?.getAttribute("data-rang") === "true",
  chimed: container.querySelector("[data-chimed]")?.getAttribute("data-chimed") === "true",
});

const NOTHING_YET = { rang: false, chimed: false };
const BOTH = { rang: true, chimed: true };

/**
 * Mounts the bell in the document with BrowserHost, presses it, and gives
 * the container to `then` once the press is drawn.
 */
const pressedBell = <A, R>(
  then: (container: Element) => Effect.Effect<A, never, R>,
): Effect.Effect<A, never, R | Scope.Scope> =>
  Effect.gen(function* () {
    const container = document.createElement("div");
    document.body.append(container);
    yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
    yield* BrowserHost.mountEffect(Bell, {}, container);
    yield* realWait(0);
    container.querySelector("button")?.click();
    yield* realWait(0);
    expect(bellIn(container)).toEqual(NOTHING_YET);
    return yield* then(container);
  });

/** Moves `adjust`'s clock a hair short of the second, then onto it. */
const rungBy = (adjust: (duration: Duration.Input) => Effect.Effect<void>) =>
  pressedBell((container) =>
    Effect.gen(function* () {
      yield* adjust("999 millis");
      yield* realWait(0);
      expect(bellIn(container)).toEqual(NOTHING_YET);
      yield* adjust("1 millis");
      yield* realWait(0);
      expect(bellIn(container)).toEqual(BOTH);
    }),
  );

/**
 * The app's Scheduler (`src/ui/entry.ts`): Commands run in a microtask of
 * the task that issued them.
 */

describe("a TestClock", () => {
  test("drives a Command's and a Subscription's sleep under HtmlPlay, on TestHost", async () => {
    await Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Bell, {});
      yield* play.click(HtmlLocator.role("button", { name: "Ring" }));
      yield* TestClock.adjust("999 millis");
      yield* play.expect(Locator.text("Not rung", { exact: true })).toExist();
      yield* play.expect(Locator.text("Not chimed", { exact: true })).toExist();
      yield* TestClock.adjust("1 millis");
      yield* play.expect(Locator.text("Rang", { exact: true })).toExist();
      yield* play.expect(Locator.text("Chimed", { exact: true })).toExist();
    }).pipe(
      Effect.scoped,
      Effect.provide(TestHost.layer()),
      Effect.provide(TestClock.layer()),
      Effect.runPromise,
    );
  });

  // NOTE: `TestClock.layer()` provides a Scheduler too, which wraps the one
  // it was built over, so BrowserHost then runs Commands on that one and
  // not on its own `HtmlScheduler` (`html/BrowserHost.ts:611-617`). Built
  // over the app's microtask Scheduler, the tree is scheduled as the app's
  // is. The Clock alone, with no Scheduler, leaves BrowserHost on its own.
  test("provided around the mount, drives them under BrowserHost, over the app's Scheduler", async () => {
    await rungBy(TestClock.adjust).pipe(
      Effect.scoped,
      Effect.provide(TestClock.layer()),
      Effect.provide(MicrotaskScheduler),
      Effect.runPromise,
    );
  });

  test("provided around the mount, drives them under BrowserHost, on its own HtmlScheduler", async () => {
    await Effect.gen(function* () {
      const clock = yield* TestClock.make();
      yield* Effect.gen(function* () {
        // BrowserHost takes its HtmlScheduler only when the mount's context
        // holds no Scheduler, by a raw lookup (`html/BrowserHost.ts:611-613`).
        const context = yield* Effect.context<never>();
        expect(Context.getOrUndefined(context, Scheduler.Scheduler)).toBeUndefined();
        yield* rungBy(clock.adjust);
      }).pipe(Effect.provideService(Clock.Clock, clock));
    }).pipe(Effect.scoped, Effect.runPromise);
  });

  test("holds time under BrowserHost: unadjusted, a real second and more rings nothing", async () => {
    await pressedBell((container) =>
      Effect.gen(function* () {
        yield* realWait(1200);
        expect(bellIn(container)).toEqual(NOTHING_YET);
      }),
    ).pipe(
      Effect.scoped,
      Effect.provide(TestClock.layer({ warningDelay: "1 minute" })),
      Effect.provide(MicrotaskScheduler),
      Effect.runPromise,
    );
  });

  test("reaches nothing when it is not around the mount: the bell goes by the real clock", async () => {
    await pressedBell((container) =>
      Effect.gen(function* () {
        yield* TestClock.adjust("1 second").pipe(Effect.provide(TestClock.layer()));
        yield* realWait(0);
        expect(bellIn(container)).toEqual(NOTHING_YET);
        yield* realWait(1200);
        expect(bellIn(container)).toEqual(BOTH);
      }),
    ).pipe(Effect.scoped, Effect.provide(MicrotaskScheduler), Effect.runPromise);
  });
});
