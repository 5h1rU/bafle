import { HtmlScene } from "@effect/ui/html/testing";
import { Locator, Story } from "@effect/ui/testing";
import * as Option from "effect/Option";
import { describe, expect, test } from "vite-plus/test";
import {
  LINE_ATTRIBUTE,
  Marquee,
  MarqueeMessage,
  Measure,
  Travel,
  WaitToTravel,
} from "../src/components/Marquee.ts";

// A LINE OF WORDS THAT TRAVELS WHEN IT DOES NOT FIT, AS A STORY

// What the island's title and the line under it do (`Marquee`): whether the
// line fits is what its `Measure` says, and the waits and the passes are its
// Commands, resolved here with what they would say. Last, how a pass is
// drawn: the line is moved by a transition, which has to go the way that was
// measured and end when the Command says the pass is over.

type Steps = Story.Steps<typeof Marquee>;

// NOTE: a line that does not fit waits and travels for as long as it is
// drawn, so a story of it ends with a wait or a pass under way: it is told
// from `start`, whose steps still throw on anything a step leaves unheard,
// and each story says what is under way when it ends.
/** A story of the island's title. */
const story = (tell: (s: Steps) => void): void =>
  tell(Story.start(Marquee, { line: "title", words: "Harder, Better, Faster" }));

const fits = MarqueeMessage.Measured({ placePixels: 180, maybeTravelPixels: Option.none() });
const tooLong = MarqueeMessage.Measured({ placePixels: 180, maybeTravelPixels: Option.some(270) });
const widened = MarqueeMessage.Measured({ placePixels: 300, maybeTravelPixels: Option.none() });
const narrowed = MarqueeMessage.Measured({
  placePixels: 120,
  maybeTravelPixels: Option.some(270),
});

/** What is pending, without how it is done: each Command's name and what it was given. */
const asked = (s: Steps): ReadonlyArray<unknown> =>
  s.pending.map(({ command }) => ({ name: command.name, args: command.args }));

/** The wait before the first pass, over: the line is on its first pass. */
const onItsWay = (s: Steps): void => {
  s.send(tooLong).resolve(WaitToTravel, MarqueeMessage.CompletedWaitToTravel({ run: 1 }));
};

describe("a line of words in its place", () => {
  test("before anything is said of it, it stands, taken to fit", () =>
    story((s) => {
      expect(s.model).toEqual({
        run: 0,
        placePixels: 0,
        maybeTravelPixels: Option.none(),
        phase: "Standing",
      });
    }));

  test("one that fits stands, and asks for no wait", () =>
    story((s) => {
      s.send(fits).expectNone();
      expect(s.model.phase).toBe("Standing");
    }));

  test("one too long waits three and a half seconds before its first pass", () =>
    story((s) => {
      s.send(tooLong);
      expect(s.model.run).toBe(1);
      expect(asked(s)).toEqual([{ name: "WaitToTravel", args: { run: 1, milliseconds: 3500 } }]);
      s.resolve(WaitToTravel, MarqueeMessage.CompletedWaitToTravel({ run: 1 })).resolve(
        Travel,
        MarqueeMessage.CompletedTravel({ run: 1 }),
      );
    }));

  test("a pass takes the way measured at 45 pixels a second, and five seconds of rest follow it", () =>
    story((s) => {
      onItsWay(s);
      expect(s.model.phase).toBe("Travelling");
      expect(asked(s)).toEqual([{ name: "Travel", args: { run: 1, milliseconds: 6000 } }]);

      s.resolve(Travel, MarqueeMessage.CompletedTravel({ run: 1 }));
      expect(s.model.phase).toBe("Standing");
      expect(asked(s)).toEqual([{ name: "WaitToTravel", args: { run: 1, milliseconds: 5000 } }]);
    }));

  test("measured the same again, nothing changes: the wait under way goes on", () =>
    story((s) => {
      s.send(tooLong);
      const measured = s.model;
      s.send(tooLong);
      expect(s.model).toBe(measured);
      expect(asked(s)).toEqual([{ name: "WaitToTravel", args: { run: 1, milliseconds: 3500 } }]);
    }));

  test("its place changing width alone disturbs nothing: the pass under way goes on", () =>
    story((s) => {
      onItsWay(s);
      const travelling = s.model;
      s.send(narrowed);
      expect(s.model).toEqual({ ...travelling, placePixels: 120 });
      expect(asked(s)).toEqual([{ name: "Travel", args: { run: 1, milliseconds: 6000 } }]);
    }));

  test("and the same while it waits: the wait is not started over", () =>
    story((s) => {
      s.send(tooLong);
      const waiting = s.model;
      s.send(narrowed);
      expect(s.model).toEqual({ ...waiting, placePixels: 120 });
      expect(asked(s)).toEqual([{ name: "WaitToTravel", args: { run: 1, milliseconds: 3500 } }]);
    }));

  test("one that comes to fit in the middle of a pass ends that pass, and then stands for good", () =>
    story((s) => {
      onItsWay(s);
      s.send(widened);
      // It is not stopped where it is: the pass keeps its way to go.
      expect(s.model).toEqual({
        run: 1,
        placePixels: 300,
        maybeTravelPixels: Option.some(270),
        phase: "Finishing",
      });

      s.resolve(Travel, MarqueeMessage.CompletedTravel({ run: 1 })).expectNone();
      expect(s.model).toEqual({
        run: 2,
        placePixels: 300,
        maybeTravelPixels: Option.none(),
        phase: "Standing",
      });
    }));

  test("one that stops fitting again before its last pass is over goes on as before", () =>
    story((s) => {
      onItsWay(s);
      s.send(widened).send(tooLong);
      expect(s.model.phase).toBe("Travelling");

      s.resolve(Travel, MarqueeMessage.CompletedTravel({ run: 1 }));
      expect(s.model.phase).toBe("Standing");
      expect(asked(s)).toEqual([{ name: "WaitToTravel", args: { run: 1, milliseconds: 5000 } }]);
    }));

  test("one that fits while it stands simply stands, and what it waited for is dropped", () =>
    story((s) => {
      s.send(tooLong).send(widened);
      expect(s.model.phase).toBe("Standing");
      expect(s.model.run).toBe(2);
      const standing = s.model;

      s.resolve(WaitToTravel, MarqueeMessage.CompletedWaitToTravel({ run: 1 })).expectNone();
      expect(s.model).toBe(standing);
    }));

  test("a wait or a pass that ends for an earlier run is dropped", () =>
    story((s) => {
      onItsWay(s);
      // Measured another length: a new run, which waits again.
      s.send(MarqueeMessage.Measured({ placePixels: 180, maybeTravelPixels: Option.some(300) }));
      const remeasured = s.model;
      expect(remeasured.run).toBe(2);

      s.resolve(Travel, MarqueeMessage.CompletedTravel({ run: 1 }));
      expect(s.model).toBe(remeasured);
      expect(asked(s)).toEqual([{ name: "WaitToTravel", args: { run: 2, milliseconds: 3500 } }]);
    }));
});

describe.each(["title", "artist"] as const)("the line of the %s, as it is drawn", (line) => {
  test("is moved the way measured in the time of its pass, its copy after it, and put back at once", () => {
    const words = "Harder, Better, Faster";
    const place = Locator.attr("data-marquee", line);
    const moved = Locator.attr(`data-${LINE_ATTRIBUTE}`);
    const s = HtmlScene.start(Marquee, { line, words });
    s.mounted(Measure, { placePixels: 180, maybeTravelPixels: Option.some(270) })
      .expect(place)
      .toHaveText(`${words}${words}`)
      .expect(moved)
      .toHaveStyle({ transform: "translateX(0)", transition: "none" })
      .resolve(WaitToTravel, MarqueeMessage.CompletedWaitToTravel({ run: 1 }))
      .expect(place)
      .toHaveAttributes({ "data-phase": "Travelling" })
      .expect(moved)
      .toHaveStyle({ transform: "translateX(-270px)", transition: "transform 6000ms linear" })
      .expectExact(Travel.make({ run: 1, milliseconds: 6000 }))
      .resolve(Travel, MarqueeMessage.CompletedTravel({ run: 1 }))
      .expect(moved)
      .toHaveStyle({ transform: "translateX(0)", transition: "none" });
  });
});
