import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import {
  AudioEngine,
  type EnginePhase,
  type EngineReport,
  type StartOutcome,
  isSameReport,
} from "./audioEngine.ts";

// HTML AUDIO ENGINE

/** `HTMLMediaElement.HAVE_FUTURE_DATA`: enough is held to go on from the position. */
const HAVE_FUTURE_DATA = 3;

/** `HTMLMediaElement.NETWORK_EMPTY`: the element has never been given anything to load. */
const NETWORK_EMPTY = 0;

/**
 * The element events after which what the engine knows may have changed.
 * None is trusted for what it is called: each only prompts another look at
 * the element. A `pause` still queued when the listener presses play again
 * finds an element that is not paused, and is reported as what is true.
 */
const PROMPTS: ReadonlyArray<string> = [
  "playing",
  "waiting",
  "stalled",
  "canplay",
  "pause",
  "ended",
  "error",
  "seeking",
  "seeked",
  "durationchange",
  "loadedmetadata",
  "progress",
  "timeupdate",
];

const phaseOf = (element: HTMLMediaElement): EnginePhase => {
  if (element.error !== null) {
    return "Failed";
  }
  if (element.currentSrc === "" && element.src === "") {
    return "Idle";
  }
  if (element.ended) {
    return "Ended";
  }
  if (element.paused) {
    return "Paused";
  }
  return element.readyState >= HAVE_FUTURE_DATA && !element.seeking ? "Sounding" : "Waiting";
};

/** The end of the stretch of data that holds the position: what can sound without a wait. */
const bufferedUntil = (element: HTMLMediaElement): number => {
  const { buffered, currentTime } = element;
  const holding = Array.from({ length: buffered.length }, (_, index) => index).find(
    (index) => buffered.start(index) <= currentTime && currentTime <= buffered.end(index),
  );
  return holding === undefined ? currentTime : buffered.end(holding);
};

/**
 * How near its end the data held must reach to be all of the audio. A
 * browser's account of what it holds can stop a few frames short of the
 * length it gives.
 */
const END_TOLERANCE_SECONDS = 0.5;

/**
 * How far the engine holds data, in whole seconds, and the audio's whole
 * length once it holds it to the end. A length is seldom a whole number of
 * seconds, so whole seconds of it never add up to all of it: the bar would
 * stop short of its end under audio that is all there.
 */
const heldSeconds = (element: HTMLMediaElement): number => {
  const until = bufferedUntil(element);
  return Number.isFinite(element.duration) && element.duration - until < END_TOLERANCE_SECONDS
    ? element.duration
    : Math.floor(until);
};

/** Where the sound is, to the fraction, and at the audio's whole length once it has ended, as above. */
const positionOf = (element: HTMLMediaElement): number =>
  element.ended && Number.isFinite(element.duration) ? element.duration : element.currentTime;

const read = (element: HTMLMediaElement, order: number): EngineReport => ({
  order,
  phase: phaseOf(element),
  positionSeconds: positionOf(element),
  maybeDurationSeconds: Number.isFinite(element.duration)
    ? Option.some(element.duration)
    : Option.none(),
  bufferedSeconds: heldSeconds(element),
  isSeeking: element.seeking,
});

/**
 * Whether there is nothing new to say. The engine's clock runs several times
 * a second, and the interface has nothing new to say of it until the second
 * changes: a report is made then, or when anything else changes. Whenever it
 * is made it says where the sound is to the fraction, since the clock runs
 * when it will and not on the second. Whoever draws the sound's progress
 * asks for it (`now`) at a pace of its own and does not wait for these.
 */
const hasNothingNewToSay = (last: EngineReport, report: EngineReport): boolean =>
  isSameReport(last, { ...report, positionSeconds: last.positionSeconds }) &&
  Math.floor(last.positionSeconds) === Math.floor(report.positionSeconds);

const outcomeOf = (error: unknown): StartOutcome => {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError") {
    return "Refused";
  }
  return name === "AbortError" ? "Superseded" : "Unplayable";
};

type Engine = typeof AudioEngine.Service;

/**
 * The engine over one media element. The element is the caller's: it is made
 * once and never replaced, because a phone lets sound start only from the
 * listener's own tap, and an element that a tap has started stays allowed to
 * go on to the next track by itself.
 */
/**
 * An engine on an element, with the way to let go of the element when the
 * engine is done with: the sound stopped, and nothing listening to it.
 */
export const makeWithRelease = (
  element: HTMLMediaElement,
): Readonly<{ engine: Engine; release: Effect.Effect<void> }> => {
  const listeners = new Set<(report: EngineReport) => void>();
  const state: { order: number; maybeLastSaid: Option.Option<EngineReport> } = {
    order: 0,
    maybeLastSaid: Option.none(),
  };

  const say = (): void => {
    const report = read(element, state.order);
    if (Option.exists(state.maybeLastSaid, (last) => hasNothingNewToSay(last, report))) {
      return;
    }
    state.maybeLastSaid = Option.some(report);
    listeners.forEach((listener) => listener(report));
  };

  PROMPTS.forEach((prompt) => element.addEventListener(prompt, say));

  /**
   * Take an order. It counts as taken once it is carried out: whatever the
   * element says while it is being carried out is still said of the order
   * before, and from here on what is said is said in answer to this one.
   */
  const obey = (order: number, act: () => void): Effect.Effect<void> =>
    Effect.sync(() => {
      act();
      state.order = order;
      say();
    });

  /**
   * NOTE: `play()` is called in the same turn the order is taken, with
   * nothing awaited before it. A phone allows sound only while the tap that
   * asked for it is still being handled.
   */
  const sound = (order: number, prepare: () => void): Effect.Effect<StartOutcome> =>
    Effect.callback<StartOutcome>((resume) => {
      prepare();
      const sounding = element.play();
      state.order = order;
      say();
      sounding.then(
        () => resume(Effect.succeed("Sounding")),
        (error: unknown) => resume(Effect.succeed(outcomeOf(error))),
      );
    });

  /**
   * Lets the element sound later, outside a gesture, on a browser that asks
   * for one element by element. Only an element that has never been given a
   * source is touched, and only by `load()`: once a source is in it (from
   * the first start on, for good, since the engine never takes one out),
   * this does nothing, so a track loaded or sounding is never interrupted or
   * changed, and the element that has played is left as it is.
   */
  // NOTE: what is known. iOS Safari (WebKit) keeps restrictions on each
  // media element, `RequireUserGestureForAudioRateChange` (what `play()`
  // checks) among them, and lifts them all for that element, for good, the
  // first time it is asked to load or to play while a gesture is being
  // handled: `HTMLMediaElement::load()` reaches `prepareForLoad()`, which
  // calls `removeBehaviorRestrictionsAfterFirstUserGesture()` when
  // `processingUserGestureForMedia()`, as `play()` does
  // (`Source/WebCore/html/HTMLMediaElement.cpp` on WebKit's main branch, read
  // on 2026-11-28). A media gesture is wider than the page's user
  // activation: `UserGestureToken::processingUserGestureForMedia` is true for
  // a gesture that is only `Potentially` one (`dom/UserGestureIndicator.h`),
  // which WebKit made of `touchstart` so that media can start there
  // (https://bugs.webkit.org/show_bug.cgi?id=147509). Chromium decides by
  // the document's activation and not element by element (its tests sound
  // after a press made in an earlier task), so this changes nothing there;
  // Firefox is taken to do the same, and was not checked.
  //
  // `load()` and not `play()`: on an element with no source it has nothing
  // to abort and nothing to sound, and fires none of the events the engine
  // reads (`PROMPTS`; checked in Chromium by `audioEngine.test.ts`), where a
  // `play()` and `pause()` fire `play`, `waiting`, `pause` and `timeupdate`
  // by the HTML standard's own steps.
  //
  // What is not known: whether the WebKit that ships on an iPhone today
  // takes this path as main does, and whether a `pointerdown` made by a
  // touch is dispatched under a media gesture there (the HTML standard
  // counts it as user activation only for a mouse; for a touch, `pointerup`
  // and `touchend` are). Calling this from every one of
  // those events is harmless, since it is the same call each time until a
  // source is loaded. On an iPhone the first tap sounded, by the user's report
  // (spike 5c); which of the events readied the element was not measured.
  //
  // NOTE: the element's truth while it has no source is the report every
  // listener has already heard: idle, at the last order taken. It is kept as
  // the last thing said, so that should a browser fire one of `PROMPTS`
  // after this load, there is nothing new to say, and nothing is reported.
  const unlock = (): void => {
    if (element.src !== "" || element.currentSrc !== "" || element.networkState !== NETWORK_EMPTY) {
      return;
    }
    if (Option.isNone(state.maybeLastSaid)) {
      state.maybeLastSaid = Option.some(read(element, state.order));
    }
    element.load();
  };

  const engine: Engine = {
    unlock,
    start: ({ order, source, positionSeconds }) =>
      sound(order, () => {
        element.src = source;
        if (positionSeconds > 0) {
          element.currentTime = positionSeconds;
        }
      }),
    resume: (order) => sound(order, () => {}),
    pause: (order) => obey(order, () => element.pause()),
    seek: (order, positionSeconds) =>
      obey(order, () => {
        element.currentTime = positionSeconds;
      }),
    // NOTE: whoever starts listening is told where things stand before
    // anything changes. The player starts listening after its first order
    // is given, and a failure that fast would otherwise never be heard.
    now: Effect.sync(() => read(element, state.order)),
    reports: Stream.callback<EngineReport>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const listener = (report: EngineReport): void => {
            Queue.offerUnsafe(queue, report);
          };
          listeners.add(listener);
          listener(read(element, state.order));
          return listener;
        }),
        (listener) => Effect.sync(() => listeners.delete(listener)),
      ).pipe(Effect.flatMap(() => Effect.never)),
    ),
  };

  const release = Effect.sync(() => {
    element.pause();
    PROMPTS.forEach((prompt) => element.removeEventListener(prompt, say));
    listeners.clear();
  });

  return { engine, release };
};

/** An engine on an element that outlives it: a test's, which is thrown away with the test. */
export const make = (element: HTMLMediaElement): Engine => makeWithRelease(element).engine;

/**
 * One audio element for the life of the page. It is never in the document:
 * no page can rebuild it. The element is the Layer's to let go of: when the
 * runtime that was given the engine ends, the sound stops and the element
 * is left with nothing listening to it, instead of playing on with thirteen
 * listeners nobody will ever hear from.
 */
export const layer: Layer.Layer<AudioEngine> = Layer.effect(
  AudioEngine,
  Effect.map(
    Effect.acquireRelease(
      Effect.sync(() => {
        const element = new Audio();
        element.preload = "auto";
        return makeWithRelease(element);
      }),
      ({ release }) => release,
    ),
    ({ engine }) => engine,
  ),
);
