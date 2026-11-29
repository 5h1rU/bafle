import { Command, Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

// A LINE OF WORDS THAT TRAVELS WHEN IT DOES NOT FIT

// The Foldkit app's (`src/marquee/`), as a component of its own: the island's
// title and the line under it are two of them, each keyed by its track and
// its line (`${trackId}/title`), so other words are another line, which
// stands, unmeasured, from the start. One that fits stands. One that does not
// waits, travels across its place once with its copy following it in, and
// waits again. Whether it fits is the document's to say (`Measure`); the
// waits and the passes are Commands (`WaitToTravel`, `Travel`), and the view
// moves the words.

// THE TIMES

// The line's times and speed were read off the app the island is modelled
// on, frame by frame: a title starts to move about three and a half seconds
// after its place last changed, and crosses it at about 45 points a second.
// The wait between two passes is five seconds.

/** How long a line stands before its first pass. */
export const STARTS_AFTER = Duration.millis(3500);

/** How long a line stands between one pass and the next. */
export const RESTS_FOR = Duration.seconds(5);

export const PIXELS_PER_SECOND = 45;

/** How long one pass takes: the way it goes, at the line's speed. */
export const passDuration = (travelPixels: number): Duration.Duration =>
  Duration.millis((travelPixels / PIXELS_PER_SECOND) * 1000);

// MODEL

/** Which line of the island a marquee is: the title, or who the track is by under it. */
export const MarqueeLine = Schema.Literals(["title", "artist"]);
export type MarqueeLine = typeof MarqueeLine.Type;

const MarqueeProps = Schema.Struct({ line: MarqueeLine, words: Schema.String });

/**
 * `run` counts the line's lives: it is told again each time the words stop
 * or start fitting, and a wait or a pass counts only for the run it was
 * started in. `placePixels` is how wide the place is, and
 * `maybeTravelPixels` how far one pass takes the line, or nothing when it
 * fits: both are the document's to say (`Measure`).
 *
 * `Finishing` is a pass under way of a line that has come to fit: it ends
 * that pass before it stands, since stopping where it is would be a jump.
 */
const MarqueeModel = Schema.Struct({
  run: Schema.Int,
  placePixels: Schema.Number,
  maybeTravelPixels: Schema.Option(Schema.Number),
  phase: Schema.Literals(["Standing", "Travelling", "Finishing"]),
});
export type MarqueeModel = typeof MarqueeModel.Type;

export const MarqueeMessage = UiSchema.TaggedEnum({
  /**
   * The line as it lies in the document: how wide its place is, and how far
   * one pass takes it, or nothing when it fits.
   */
  Measured: { placePixels: Schema.Number, maybeTravelPixels: Schema.Option(Schema.Number) },
  CompletedWaitToTravel: { run: Schema.Int },
  CompletedTravel: { run: Schema.Int },
});
export type MarqueeMessage = typeof MarqueeMessage.Type;

/** A line before the document has said anything of it: standing, and taken to fit. */
const INITIAL: MarqueeModel = {
  run: 0,
  placePixels: 0,
  maybeTravelPixels: Option.none(),
  phase: "Standing",
};

// COMMANDS

// NOTE: `switch`, so that a wait asked for again leaves no earlier one
// running: a wait or a pass that ends for an earlier run would be dropped by
// `update` all the same.

/** The line stands for a while before it travels: before its first pass, and between passes. */
export const WaitToTravel = Command.make(
  "WaitToTravel",
  { args: { run: Schema.Int, milliseconds: Schema.Number }, mode: "switch" },
  ({ run, milliseconds }) =>
    Effect.sleep(Duration.millis(milliseconds)).pipe(
      Effect.as(MarqueeMessage.CompletedWaitToTravel({ run })),
    ),
);

/**
 * One pass of the line. The view moves it, with a transition as long as
 * this; the Command is the clock that says when the pass is over.
 */
export const Travel = Command.make(
  "Travel",
  { args: { run: Schema.Int, milliseconds: Schema.Number }, mode: "switch" },
  ({ run, milliseconds }) =>
    Effect.sleep(Duration.millis(milliseconds)).pipe(
      Effect.as(MarqueeMessage.CompletedTravel({ run })),
    ),
);

// MOUNT

// Whether a line fits is a matter of pixels, known only in the document: the
// Mount bound to the line's place says how wide the place and the words are,
// again whenever either changes.

/** Marks the words themselves, within the line's place. */
export const WORDS_ATTRIBUTE = "marquee-words";

/** Marks the piece that is moved: the words, with their copy after them. */
export const LINE_ATTRIBUTE = "marquee-line";

/** A line fits when it is no wider than its place, give or take the rounding of a layout. */
const FITS_WITHIN_PIXELS = 0.5;

/** How long a line has to keep its width before it is measured. */
export const MEASURES_AFTER = Duration.millis(120);

const pixels = (length: string): number => {
  const parsed = Number.parseFloat(length);
  return Number.isFinite(parsed) ? parsed : 0;
};

export type Measurement = Readonly<{
  placePixels: number;
  maybeTravelPixels: Option.Option<number>;
}>;

const measure = (place: Element): Option.Option<Measurement> =>
  Option.gen(function* () {
    const words = yield* Option.fromNullishOr(place.querySelector(`[data-${WORDS_ATTRIBUTE}]`));
    const line = yield* Option.fromNullishOr(place.querySelector(`[data-${LINE_ATTRIBUTE}]`));
    const placeStyle = getComputedStyle(place);
    const placePixels =
      place.clientWidth - pixels(placeStyle.paddingLeft) - pixels(placeStyle.paddingRight);
    const wordsPixels = pixels(getComputedStyle(words).width);
    const gapPixels = pixels(getComputedStyle(line).columnGap);

    return {
      placePixels: Math.round(placePixels),
      maybeTravelPixels:
        wordsPixels > placePixels + FITS_WITHIN_PIXELS
          ? Option.some(Math.round(wordsPixels + gapPixels))
          : Option.none(),
    };
  });

/**
 * How a line lies in its place, said again whenever either changes width:
 * the place with whatever holds it, the words with what they say. While the
 * place is on its way from one width to another it changes on every frame,
 * and nothing is said until it has settled.
 */
// NOTE: the Foldkit app's `Measure` (`src/marquee/mount.ts`), its body
// unchanged.
export const Measure = Mount.makeStream("Measure", {}, (element: HTMLElement) =>
  Stream.callback<void>((queue) =>
    Effect.gen(function* () {
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          const sizes = new ResizeObserver(() => Queue.offerUnsafe(queue, undefined));
          sizes.observe(element);
          const words = element.querySelector(`[data-${WORDS_ATTRIBUTE}]`);
          if (words !== null) {
            sizes.observe(words);
          }
          return sizes;
        }),
        (sizes) => Effect.sync(() => sizes.disconnect()),
      );
      return yield* Effect.never;
    }),
  ).pipe(
    Stream.debounce(MEASURES_AFTER),
    Stream.map(() => Option.toArray(measure(element))),
    Stream.flattenIterable,
    Stream.changesWith<Measurement>(
      (a, b) =>
        a.placePixels === b.placePixels && Equal.equals(a.maybeTravelPixels, b.maybeTravelPixels),
    ),
  ),
);

// UPDATE

const MarqueeDef = Html.component({
  name: "Marquee",
  props: MarqueeProps,
  model: MarqueeModel,
  message: MarqueeMessage,
  // NOTE: a line starts over from standing whenever it is drawn anew. After
  // a reload nothing is playing, so there is nothing of it to restore.
  restore: false,
});

/**
 * The line was measured again. What follows depends on what changed.
 *
 * Only its place: what holds it grew or narrowed under it. A pass goes as
 * far as the line is long, whatever the width of its place, so whatever is
 * under way, a wait or a pass, goes on undisturbed.
 *
 * It fits now, in the middle of a pass: it ends that pass, and stands for
 * good when it is over. Stopping it where it is would be a jump.
 *
 * Anything else, a line of another length or one that has started or
 * stopped fitting while it stood: it stands, and if it does not fit, the
 * wait before its first pass starts over.
 */
const measured = MarqueeDef.update("Measured", ($, { placePixels, maybeTravelPixels }) => {
  const { model } = $;
  const isMidPass = model.phase !== "Standing";

  if (Option.isNone(maybeTravelPixels) && isMidPass) {
    return model.placePixels === placePixels && model.phase === "Finishing"
      ? model
      : $.evolve({ placePixels, phase: "Finishing" });
  }
  if (Equal.equals(model.maybeTravelPixels, maybeTravelPixels)) {
    const phase = model.phase === "Finishing" ? "Travelling" : model.phase;
    return model.placePixels === placePixels && model.phase === phase
      ? model
      : $.evolve({ placePixels, phase });
  }
  const run = model.run + 1;
  const standing = $.evolve({ run, placePixels, maybeTravelPixels, phase: "Standing" });
  return Option.isSome(maybeTravelPixels)
    ? standing.run(WaitToTravel.make({ run, milliseconds: Duration.toMillis(STARTS_AFTER) }))
    : standing;
});

/** A wait is over: the line travels, if the wait was for its run and it still does not fit. */
const waited = MarqueeDef.update("CompletedWaitToTravel", ($, { run }) =>
  run !== $.model.run
    ? $.model
    : Option.match($.model.maybeTravelPixels, {
        onNone: () => $.model,
        onSome: (travelPixels) =>
          $.evolve({ phase: "Travelling" }).run(
            Travel.make({ run, milliseconds: Duration.toMillis(passDuration(travelPixels)) }),
          ),
      }),
);

/**
 * A pass is over. The line stands and waits for the next; one that came to
 * fit while it travelled has made its last, and stands unmeasured against
 * no wait: the run is closed.
 */
const travelled = MarqueeDef.update("CompletedTravel", ($, { run }) => {
  if (run !== $.model.run || Option.isNone($.model.maybeTravelPixels)) {
    return $.model;
  }
  return $.model.phase === "Finishing"
    ? $.evolve({ run: run + 1, maybeTravelPixels: Option.none(), phase: "Standing" })
    : $.evolve({ phase: "Standing" }).run(
        WaitToTravel.make({ run, milliseconds: Duration.toMillis(RESTS_FOR) }),
      );
});

// VIEW

/**
 * Where the line is, and how it gets there. Standing, it is where it
 * begins, at once. Travelling, it goes one pass's way at the line's speed:
 * the transition is as long as the Command that says when the pass is over.
 */
const lineStyle = (model: MarqueeModel): Record<string, string> =>
  Option.match(model.phase === "Standing" ? Option.none() : model.maybeTravelPixels, {
    onNone: () => ({ transform: "translateX(0)", transition: "none" }),
    onSome: (travelPixels) => ({
      transform: `translateX(${-travelPixels}px)`,
      transition: `transform ${Math.round((travelPixels / PIXELS_PER_SECOND) * 1000)}ms linear`,
    }),
  });

/** Whether the line reaches past its place, and so fades at both its ends, or only where it comes in. */
type Overflow = "Fits" | "Overflows";

// NOTE: the line comes in from under the edge of what stands before it and
// fades there, so its place reaches a little under that edge; a line that
// does not fit fades at the far end too. Under reduced motion the line keeps
// still, whatever the view says of where it is. Each line's words have their
// own look: the title's bold, the line under it smaller and quieter.
const PLACE_CLASSES: Readonly<Record<MarqueeLine, Readonly<Record<Overflow, string>>>> = {
  title: {
    Fits: "-ml-2 overflow-hidden pl-2 whitespace-nowrap mask-[linear-gradient(to_right,transparent,black_0.5rem)] text-15 leading-tight font-bold",
    Overflows:
      "-ml-2 overflow-hidden pl-2 whitespace-nowrap mask-[linear-gradient(to_right,transparent,black_0.5rem,black_calc(100%-1rem),transparent)] text-15 leading-tight font-bold",
  },
  artist: {
    Fits: "-ml-2 overflow-hidden pl-2 whitespace-nowrap mask-[linear-gradient(to_right,transparent,black_0.5rem)] mt-0.5 text-xs leading-tight tracking-wide text-island-muted",
    Overflows:
      "-ml-2 overflow-hidden pl-2 whitespace-nowrap mask-[linear-gradient(to_right,transparent,black_0.5rem,black_calc(100%-1rem),transparent)] mt-0.5 text-xs leading-tight tracking-wide text-island-muted",
  },
};

const LINE_CLASS =
  "inline-flex gap-10 will-change-transform motion-reduce:transform-none! motion-reduce:transition-none!";

/**
 * A line of words in its place. One that fits is just its words. One that
 * does not waits, then travels across its place once, its copy following it
 * in, until the copy stands where the words began; then it waits again. The
 * words that reach an end of the place fade there.
 */
export const Marquee = MarqueeDef.make({
  init: () => INITIAL,
  update: { Measured: measured, CompletedWaitToTravel: waited, CompletedTravel: travelled },
  view: (h, model) => {
    const isOverflowing = Option.isSome(model.maybeTravelPixels);
    const { line, words } = h.props;

    return h.div
      .attrs({
        "data-marquee": line,
        "data-phase": model.phase,
        ...(isOverflowing ? { "data-overflowing": "" } : {}),
      })
      .class(PLACE_CLASSES[line][isOverflowing ? "Overflows" : "Fits"])
      .onMount(
        Measure().pipe(
          Mount.map(({ placePixels, maybeTravelPixels }) =>
            MarqueeMessage.Measured({ placePixels, maybeTravelPixels }),
          ),
        ),
      )
      .children(
        h.div
          .attr(`data-${LINE_ATTRIBUTE}`, "")
          .class(LINE_CLASS)
          .style(lineStyle(model))
          .children(
            h.span.attr(`data-${WORDS_ATTRIBUTE}`, "").children(words),
            isOverflowing ? h.span.attr("aria-hidden", "true").children(words) : undefined,
          ),
      );
  },
});
