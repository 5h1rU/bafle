import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { expect, it } from "@effect/vitest";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import { REPLY_TIMEOUT } from "../src/catalog.ts";
import { AudioEngine, type EngineReport } from "../src/player/audioEngine.ts";
import * as HtmlAudioEngine from "../src/player/htmlAudioEngine.ts";
import * as Player from "../src/player/index.ts";
import { SOUND_PLACE_EVERY } from "../src/player/subscription.ts";
import { userEvent } from "vite-plus/test/browser";
import { track } from "./fixtures.ts";

const { Message } = Player;

// The stories give the player the engine's reports as Messages and never run an order. These run
// both sides of that seam: the engine over a media element, which has to report what is true
// whatever order the element's events arrive in, and the Commands, which have to reach the
// engine at once and bring back what it said.

/** What a media element lets the engine read, settable from a test. */
type Stub = {
  paused: boolean;
  ended: boolean;
  seeking: boolean;
  readyState: number;
  currentTime: number;
  duration: number;
  error: { code: number } | null;
  bufferedEnd: number;
  /** How the next `play()` ends: the browser's answer to being asked to sound. */
  playResult: () => Promise<void>;
  played: number;
};

/**
 * A media element whose state a test sets by hand and whose events it fires
 * by hand: what a browser does on its own schedule, done on the test's.
 */
const stubElement = () => {
  const stub: Stub = {
    paused: true,
    ended: false,
    seeking: false,
    readyState: 0,
    currentTime: 0,
    duration: Number.NaN,
    error: null,
    bufferedEnd: 0,
    playResult: () => Promise.resolve(),
    played: 0,
  };
  const element = document.createElement("audio");
  const read = <Key extends keyof Stub>(key: Key) => ({ configurable: true, get: () => stub[key] });
  Object.defineProperties(element, {
    paused: read("paused"),
    ended: read("ended"),
    seeking: read("seeking"),
    readyState: read("readyState"),
    duration: read("duration"),
    error: read("error"),
    currentTime: {
      configurable: true,
      get: () => stub.currentTime,
      set: (value: number) => {
        stub.currentTime = value;
        stub.seeking = true;
      },
    },
    buffered: {
      configurable: true,
      get: () => ({ length: 1, start: () => 0, end: () => stub.bufferedEnd }),
    },
    play: {
      configurable: true,
      value: () => {
        stub.played += 1;
        const result = stub.playResult();
        // As a browser does: a refusal leaves the element paused, anything else unpauses it.
        result.then(
          () => {},
          () => {},
        );
        if (stub.playResult !== refusing) {
          stub.paused = false;
        }
        return result;
      },
    },
    pause: {
      configurable: true,
      value: () => {
        stub.paused = true;
      },
    },
  });
  const fire = (type: string) => element.dispatchEvent(new Event(type));
  return { element, stub, fire };
};

const named = (name: string) => Object.assign(new Error(name), { name });
const refusing = () => Promise.reject(named("NotAllowedError"));

/** Everything the engine says while a test runs, in order. */
const listening = (engine: typeof AudioEngine.Service) =>
  Effect.gen(function* () {
    const heard: Array<EngineReport> = [];
    yield* Effect.forkScoped(
      Stream.runForEach(engine.reports, (report) => Effect.sync(() => heard.push(report))),
    );
    yield* Effect.yieldNow;
    return heard;
  });

const phases = (heard: ReadonlyArray<EngineReport>) =>
  heard.map((report) => `${report.order}:${report.phase}`);

it.effect("whoever starts listening hears where things stand, not only what changes next", () =>
  Effect.gen(function* () {
    const { element } = stubElement();
    const heard = yield* listening(HtmlAudioEngine.make(element));

    expect(phases(heard)).toEqual(["0:Idle"]);
  }),
);

it.effect(
  "an order is carried out the moment it is taken: the sound is asked for with nothing awaited first",
  () =>
    Effect.gen(function* () {
      const { element, stub } = stubElement();
      const engine = HtmlAudioEngine.make(element);

      const starting = yield* Effect.forkChild(
        engine.start({ order: 1, source: "https://audio.test/a.mp3", positionSeconds: 0 }),
        { startImmediately: true },
      );
      // Before anything else has had a turn: this is what keeps the sound inside the listener's tap.
      expect(stub.played).toBe(1);
      expect(element.src).toBe("https://audio.test/a.mp3");
      expect(yield* Fiber.join(starting)).toBe("Sounding");
    }),
);

it.effect(
  "what it reports is stamped with the last order it took, and is what is true of the element",
  () =>
    Effect.gen(function* () {
      const { element, stub, fire } = stubElement();
      const engine = HtmlAudioEngine.make(element);
      const heard = yield* listening(engine);

      yield* engine.start({ order: 1, source: "https://audio.test/a.mp3", positionSeconds: 0 });
      stub.readyState = 4;
      stub.duration = 30.4;
      stub.bufferedEnd = 12.9;
      fire("playing");
      yield* engine.pause(2);
      yield* Effect.yieldNow;

      // Anything the element said while the first order was being carried out carries the number
      // before it, and the player drops it: an order's own number is only on what answers it.
      const answers = heard.filter((report) => report.order > 0);
      expect(phases(answers)).toEqual(["1:Waiting", "1:Sounding", "2:Paused"]);
      expect(answers[1]).toEqual({
        order: 1,
        phase: "Sounding",
        positionSeconds: 0,
        maybeDurationSeconds: Option.some(30.4),
        bufferedSeconds: 12,
        isSeeking: false,
      });
    }),
);

it.effect(
  "an event is a prompt to look, not a fact: a late `pause` after play is not reported as paused",
  () =>
    Effect.gen(function* () {
      const { element, stub, fire } = stubElement();
      const engine = HtmlAudioEngine.make(element);
      yield* engine.start({ order: 1, source: "https://audio.test/a.mp3", positionSeconds: 0 });
      stub.readyState = 4;
      const heard = yield* listening(engine);

      yield* engine.pause(2);
      // The listener presses play before the element's `pause` event has been delivered.
      yield* engine.resume(3);
      fire("pause");
      fire("playing");
      yield* Effect.yieldNow;

      expect(phases(heard)).toEqual(["1:Sounding", "2:Paused", "3:Sounding"]);
    }),
);

it.effect(
  "progress is reported when the second changes, not each time the clock runs, and says the fraction it was at",
  () =>
    Effect.gen(function* () {
      const { element, stub, fire } = stubElement();
      const engine = HtmlAudioEngine.make(element);
      yield* engine.start({ order: 1, source: "https://audio.test/a.mp3", positionSeconds: 0 });
      stub.readyState = 4;
      fire("playing");
      const heard = yield* listening(engine);

      // The clock runs when it will, never on the second.
      [0.3, 0.6, 0.9, 1.2, 1.5, 1.8, 2.1].forEach((time) => {
        stub.currentTime = time;
        stub.seeking = false;
        fire("timeupdate");
      });
      yield* Effect.yieldNow;

      expect(heard.map((report) => report.positionSeconds)).toEqual([0, 1.2, 2.1]);
    }),
);

it.effect(
  "asked, the engine says where the sound is at that moment, and being asked is no report",
  () =>
    Effect.gen(function* () {
      const { element, stub, fire } = stubElement();
      const engine = HtmlAudioEngine.make(element);
      yield* engine.start({ order: 1, source: "https://audio.test/a.mp3", positionSeconds: 0 });
      stub.readyState = 4;
      fire("playing");
      const heard = yield* listening(engine);

      stub.currentTime = 0.4;
      expect((yield* engine.now).positionSeconds).toBe(0.4);
      stub.currentTime = 0.65;
      const now = yield* engine.now;
      expect(now.positionSeconds).toBe(0.65);
      expect(`${now.order}:${now.phase}`).toBe("1:Sounding");
      yield* Effect.yieldNow;

      expect(heard.map((report) => report.positionSeconds)).toEqual([0]);
    }),
);

// THE SOUND'S PLACE, ASKED AT AN EVEN PACE

it.effect(
  "while it is listened to the engine is asked where the sound is at once and four times a second, and says nothing when nothing is new",
  () =>
    Effect.gen(function* () {
      const { element, stub, fire } = stubElement();
      const engine = HtmlAudioEngine.make(element);
      yield* engine.start({ order: 1, source: "https://audio.test/a.mp3", positionSeconds: 0 });
      stub.readyState = 4;
      fire("playing");
      stub.currentTime = 12.31;

      const heard: Array<Player.Message> = [];
      const following = yield* Effect.forkChild(
        Stream.runForEach(Player.soundPlaces, (message) =>
          Effect.sync(() => heard.push(message)),
        ).pipe(Effect.provideService(AudioEngine, engine)),
      );
      yield* Effect.yieldNow;

      // The clock is read each time it is asked: it stood still for the third.
      for (const time of [12.56, 12.56, 12.81]) {
        stub.currentTime = time;
        yield* TestClock.adjust(SOUND_PLACE_EVERY);
      }

      expect(
        heard.map((message) =>
          message._tag === "UpdatedEngineStatus" ? message.report.positionSeconds : message._tag,
        ),
      ).toEqual([12.31, 12.56, 12.81]);

      // No longer listened to, it asks no more.
      yield* Fiber.interrupt(following);
      stub.currentTime = 13.06;
      yield* TestClock.adjust(SOUND_PLACE_EVERY);
      expect(heard).toHaveLength(3);
    }),
);

it.effect("audio held to its end, and sound that has ended, are the audio's whole length", () =>
  Effect.gen(function* () {
    const { element, stub, fire } = stubElement();
    const engine = HtmlAudioEngine.make(element);
    yield* engine.start({ order: 1, source: "https://audio.test/a.mp3", positionSeconds: 0 });
    stub.readyState = 4;
    stub.duration = 29.98;
    // A browser's account of what it holds can stop a few frames short of the length.
    stub.bufferedEnd = 29.9;
    fire("playing");
    const heard = yield* listening(engine);

    stub.currentTime = 29.98;
    stub.ended = true;
    stub.paused = true;
    fire("ended");
    yield* Effect.yieldNow;

    // Whole seconds of a length that is not whole never add up to it: the
    // bar would stop short of its end under audio that is all there.
    expect(
      heard.map((report) => [report.phase, report.positionSeconds, report.bufferedSeconds]),
    ).toEqual([
      ["Sounding", 0, 29.98],
      ["Ended", 29.98, 29.98],
    ]);
  }),
);

it.effect("the end, a failure and a move to another position are read from the element", () =>
  Effect.gen(function* () {
    const { element, stub, fire } = stubElement();
    const engine = HtmlAudioEngine.make(element);
    yield* engine.start({ order: 1, source: "https://audio.test/a.mp3", positionSeconds: 0 });
    stub.readyState = 4;
    const heard = yield* listening(engine);

    yield* engine.seek(2, 20);
    stub.seeking = false;
    fire("seeked");
    stub.ended = true;
    stub.paused = true;
    // The element pauses itself as it ends: the end is what is reported, not a pause.
    fire("pause");
    fire("ended");
    stub.ended = false;
    stub.error = { code: 4 };
    fire("error");
    yield* Effect.yieldNow;

    expect(
      heard.map(
        (report) => `${report.phase}@${report.positionSeconds}${report.isSeeking ? "~" : ""}`,
      ),
    ).toEqual(["Sounding@0", "Waiting@20~", "Sounding@20", "Ended@20", "Failed@20"]);
  }),
);

it.effect(
  "the system's refusal, a newer order and a source that will not play are told apart",
  () =>
    Effect.gen(function* () {
      const { element, stub } = stubElement();
      const engine = HtmlAudioEngine.make(element);

      stub.playResult = refusing;
      expect(
        yield* engine.start({ order: 1, source: "https://audio.test/a.mp3", positionSeconds: 0 }),
      ).toBe("Refused");
      stub.playResult = () => Promise.reject(named("AbortError"));
      expect(yield* engine.resume(2)).toBe("Superseded");
      stub.playResult = () => Promise.reject(named("NotSupportedError"));
      expect(yield* engine.resume(3)).toBe("Unplayable");
    }),
);

it.effect("a start from a position puts the element there before it sounds", () =>
  Effect.gen(function* () {
    const { element, stub } = stubElement();
    const engine = HtmlAudioEngine.make(element);

    yield* engine.start({ order: 1, source: "https://audio.test/a.mp3", positionSeconds: 12 });
    expect(stub.currentTime).toBe(12);
  }),
);

// COMMANDS

/** An engine that does nothing and remembers what it was asked. */
const recordingEngine = (outcome: "Sounding" | "Refused" = "Sounding") => {
  const orders: Array<ReadonlyArray<unknown>> = [];
  const layer = Layer.succeed(AudioEngine, {
    start: (order) => Effect.sync(() => (orders.push(["start", order]), outcome)),
    resume: (order) => Effect.sync(() => (orders.push(["resume", order]), outcome)),
    pause: (order) => Effect.sync(() => void orders.push(["pause", order])),
    seek: (order, positionSeconds) =>
      Effect.sync(() => void orders.push(["seek", order, positionSeconds])),
    reports: Stream.never,
    now: Effect.never,
    unlock: () => {},
  });
  return { orders, layer };
};

it.effect(
  "each order reaches the engine with its number, and brings back what the engine said",
  () => {
    const engine = recordingEngine("Refused");

    return Effect.gen(function* () {
      expect(
        yield* Player.StartPlayback({
          order: 4,
          source: "https://audio.test/a.mp3",
          positionSeconds: 0,
        }).effect,
      ).toEqual(Message.CompletedStartPlayback({ order: 4, outcome: "Refused" }));
      expect(yield* Player.ResumePlayback({ order: 5 }).effect).toEqual(
        Message.CompletedResumePlayback({ order: 5, outcome: "Refused" }),
      );
      expect(yield* Player.PausePlayback({ order: 6 }).effect).toEqual(
        Message.CompletedPausePlayback(),
      );
      expect(yield* Player.SeekPlayback({ order: 7, positionSeconds: 21 }).effect).toEqual(
        Message.CompletedSeekPlayback(),
      );
      expect(engine.orders).toEqual([
        ["start", { order: 4, source: "https://audio.test/a.mp3", positionSeconds: 0 }],
        ["resume", 5],
        ["pause", 6],
        ["seek", 7, 21],
      ]);
    }).pipe(Effect.provide(engine.layer));
  },
);

it.effect("activity is shown after 400 ms of waiting, and not a moment sooner", () =>
  Effect.gen(function* () {
    expect(Duration.toMillis(Player.SHOW_ACTIVITY_AFTER)).toBe(400);

    const waiting = yield* Effect.forkChild(Player.WaitBeforeShowingActivity({ order: 3 }).effect);
    yield* TestClock.adjust(Duration.millis(399));
    expect(waiting.pollUnsafe()).toBeUndefined();

    yield* TestClock.adjust(Duration.millis(1));
    expect(yield* Fiber.join(waiting)).toEqual(
      Message.CompletedWaitBeforeShowingActivity({ order: 3 }),
    );
  }),
);

it.effect(
  "asking the catalog for a fresh source gives up like any other query, as a failure",
  () => {
    const hung = ListenerApi.layerClientHttp("https://bafle.test/api").pipe(
      Layer.provide(FetchHttpClient.layer),
      Layer.provide(Layer.succeed(FetchHttpClient.Fetch, () => new Promise<Response>(() => {}))),
    );

    return Effect.gen(function* () {
      const asking = yield* Effect.forkChild(
        Player.RefreshSource({ order: 2, trackId: track.id }).effect,
      );
      yield* TestClock.adjust(REPLY_TIMEOUT);
      expect(yield* Fiber.join(asking)).toEqual(Message.FailedRefreshSource({ order: 2 }));
    }).pipe(Effect.provide(hung));
  },
);

it.effect(
  "letting go of the engine stops the sound and leaves nothing listening to the element",
  () =>
    Effect.gen(function* () {
      const { element, stub } = stubElement();
      const listening = { count: 0 };
      const add = element.addEventListener.bind(element);
      const remove = element.removeEventListener.bind(element);
      // NOTE: an element's way to listen is many signatures in one, and a
      // function that counts and hands on is none of them to the compiler.
      // oxlint-disable-next-line typescript/consistent-type-assertions
      element.addEventListener = ((...args: Parameters<typeof add>) => {
        listening.count += 1;
        add(...args);
      }) as typeof element.addEventListener;
      // oxlint-disable-next-line typescript/consistent-type-assertions
      element.removeEventListener = ((...args: Parameters<typeof remove>) => {
        listening.count -= 1;
        remove(...args);
      }) as typeof element.removeEventListener;

      const { engine, release } = HtmlAudioEngine.makeWithRelease(element);
      expect(listening.count).toBeGreaterThan(0);
      yield* engine.start({ order: 1, source: "https://audio.test/tr-1.mp3", positionSeconds: 0 });
      expect(stub.paused).toBe(false);

      yield* release;
      expect(stub.paused).toBe(true);
      expect(listening.count).toBe(0);
    }),
);

// UNLOCK

/** An element stubbed as above, counting the loads it is asked for. */
const stubElementCountingLoads = () => {
  const stubbed = stubElement();
  const loads = { count: 0 };
  Object.defineProperty(stubbed.element, "load", {
    configurable: true,
    value: () => {
      loads.count += 1;
    },
  });
  return { ...stubbed, loads };
};

/** The events a browser fires as it settles an element: what a load or a play might be followed by. */
const SETTLING = ["pause", "waiting", "timeupdate", "canplay", "progress"];

it.effect(
  "unlock asks an element that holds nothing to load, says nothing, and asked again is the same as once",
  () =>
    Effect.gen(function* () {
      const { element, stub, fire, loads } = stubElementCountingLoads();
      const engine = HtmlAudioEngine.make(element);
      const heard = yield* listening(engine);

      engine.unlock();
      engine.unlock();
      engine.unlock();
      // A browser that fires its prompts after the load still finds nothing new to say.
      SETTLING.forEach(fire);
      yield* Effect.yieldNow;

      expect(loads.count).toBe(3);
      expect(stub.played).toBe(0);
      expect(element.src).toBe("");
      expect(phases(heard)).toEqual(["0:Idle"]);
    }),
);

it.effect(
  "unlock before anyone listens is no report either: a listener hears where things stand",
  () =>
    Effect.gen(function* () {
      const { element, fire } = stubElementCountingLoads();
      const engine = HtmlAudioEngine.make(element);

      // Nothing has been said yet: what a prompt after the load would say is new, but for unlock.
      engine.unlock();
      const heard = yield* listening(engine);
      SETTLING.forEach(fire);
      yield* Effect.yieldNow;

      expect(phases(heard)).toEqual(["0:Idle"]);
    }),
);

it.effect("unlock leaves a track that sounds, and one that is paused, as it was", () =>
  Effect.gen(function* () {
    const { element, stub, fire, loads } = stubElementCountingLoads();
    const engine = HtmlAudioEngine.make(element);
    yield* engine.start({ order: 1, source: "https://audio.test/a.mp3", positionSeconds: 30 });
    stub.readyState = 4;
    stub.seeking = false;
    stub.duration = 224;
    fire("playing");
    const heard = yield* listening(engine);

    engine.unlock();
    yield* Effect.yieldNow;
    expect([loads.count, stub.played, stub.paused, stub.currentTime]).toEqual([0, 1, false, 30]);
    expect(element.src).toBe("https://audio.test/a.mp3");

    yield* engine.pause(2);
    engine.unlock();
    engine.unlock();
    yield* Effect.yieldNow;
    expect([loads.count, stub.played, stub.paused, stub.currentTime]).toEqual([0, 1, true, 30]);

    // Its orders go on as they would have: the next start still plays, from where it is asked to.
    expect(yield* engine.resume(3)).toBe("Sounding");
    yield* Effect.yieldNow;
    expect(phases(heard)).toEqual(["1:Sounding", "2:Paused", "3:Sounding"]);
  }),
);

/** A tenth of a second of silence: 8 kHz, mono, 8 bits, every sample at the midpoint. */
const SILENT_WAV = ((): string => {
  const samples = 800;
  const bytes = new Uint8Array(44 + samples);
  const data = new DataView(bytes.buffer);
  const write = (at: number, text: string) => {
    for (let index = 0; index < text.length; index++) bytes[at + index] = text.charCodeAt(index);
  };
  write(0, "RIFF");
  data.setUint32(4, 36 + samples, true);
  write(8, "WAVE");
  write(12, "fmt ");
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  data.setUint32(24, 8000, true);
  data.setUint32(28, 8000, true);
  data.setUint16(32, 1, true);
  data.setUint16(34, 8, true);
  write(36, "data");
  data.setUint32(40, samples, true);
  bytes.fill(128, 44);
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...bytes))}`;
})();

/** Every event a media element fires, by name, counted as it comes. */
const MEDIA_EVENTS = [
  "abort",
  "canplay",
  "canplaythrough",
  "durationchange",
  "emptied",
  "ended",
  "error",
  "loadeddata",
  "loadedmetadata",
  "loadstart",
  "pause",
  "play",
  "playing",
  "progress",
  "ratechange",
  "seeked",
  "seeking",
  "stalled",
  "suspend",
  "timeupdate",
  "volumechange",
  "waiting",
];

const realWait = (millis: number) =>
  Effect.promise(() => new Promise<void>((resolve) => setTimeout(resolve, millis)));

/** `HTMLMediaElement.NETWORK_NO_SOURCE`: the element is choosing what to load and has found nothing yet. */
const NETWORK_NO_SOURCE = 3;

it.live(
  "on a real element, unlock in the listener's press loads it and fires no event, says nothing, and leaves it able to start",
  () =>
    Effect.gen(function* () {
      const element = document.createElement("audio");
      const fired: Array<string> = [];
      MEDIA_EVENTS.forEach((type) => element.addEventListener(type, () => fired.push(type)));
      // The element's own load, counted on its way through: what unlock asks of it.
      const realLoad = element.load.bind(element);
      const loads = { count: 0 };
      Object.defineProperty(element, "load", {
        configurable: true,
        value: () => {
          loads.count += 1;
          realLoad();
        },
      });
      const engine = HtmlAudioEngine.make(element);
      const heard = yield* listening(engine);

      // A trusted press, with unlock in its own task, as the Effect UI app's shell Mount calls it.
      const button = document.createElement("button");
      button.textContent = "Press";
      document.body.append(button);
      yield* Effect.addFinalizer(() => Effect.sync(() => button.remove()));
      const pressed: Array<{ isTrusted: boolean; networkState: number }> = [];
      button.addEventListener(
        "pointerdown",
        (event) => {
          engine.unlock();
          pressed.push({ isTrusted: event.isTrusted, networkState: element.networkState });
        },
        { capture: true },
      );
      yield* Effect.promise(() => userEvent.click(button));
      yield* realWait(100);

      // The press reached the listener once, and unlock reached the element's load inside it.
      expect(pressed).toEqual([{ isTrusted: true, networkState: NETWORK_NO_SOURCE }]);
      expect(loads.count).toBe(1);
      expect(fired).toEqual([]);
      expect(phases(heard)).toEqual(["0:Idle"]);
      expect(element.paused).toBe(true);

      // NOTE: what follows is no evidence that unlock lets a later start
      // sound. Chromium lets this page sound because the press gave the
      // document its user activation, with unlock or without it (a start
      // with no press is refused here, and one after a press sounds though
      // unlock did nothing). It shows that the element unlock has loaded
      // still takes a start in a later task, out of the press, and that
      // unlock asked again once a source is in it touches nothing. Only the
      // check on an iPhone (spike 5c) can show what unlock does there.
      expect(yield* engine.start({ order: 1, source: SILENT_WAV, positionSeconds: 0 })).toBe(
        "Sounding",
      );
      expect(fired).toContain("playing");
      engine.unlock();
      expect(loads.count).toBe(1);
      expect(element.paused).toBe(false);
      expect(element.src).toBe(SILENT_WAV);
      element.pause();
    }),
);
