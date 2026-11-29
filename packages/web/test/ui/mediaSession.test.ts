import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import type * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import { afterEach } from "vite-plus/test";
import {
  MEDIA_ACTIONS,
  MediaAction,
  MediaSession,
  type NowPlaying,
  layer,
  makeFake,
} from "../../src/ui/services/MediaSession.ts";

// The system's own controls for a player as the Effect UI app hears them
// (`src/ui/services/MediaSession.ts`, playback rule 14): the browser's Layer
// over a Media Session that keeps what it is handed and refuses what it is
// told to, as the Foldkit app's test stubs it (`test/mediaSession.test.ts`),
// and the fake, held to the browser's Layer on what later tests rely on.

type Handlers = Map<MediaSessionAction, MediaSessionActionHandler | null>;

/** A browser whose Media Session keeps what it is handed, and refuses the controls named, by throwing as a browser does. */
const browserWith = (refused: ReadonlyArray<MediaSessionAction> = []) => {
  const handlers: Handlers = new Map();
  const session: { metadata: MediaMetadata | null } = { metadata: null };
  Object.defineProperty(navigator, "mediaSession", {
    configurable: true,
    value: {
      get metadata() {
        return session.metadata;
      },
      set metadata(metadata: MediaMetadata | null) {
        session.metadata = metadata;
      },
      setActionHandler: (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
        if (refused.includes(action)) {
          throw new TypeError(`The provided value '${action}' is not a valid enum value`);
        }
        handlers.set(action, handler);
      },
    },
  });
  return { handlers, session };
};

afterEach(() => {
  Reflect.deleteProperty(navigator, "mediaSession");
});

/** Everything the app hears of the system's controls while the test runs, in order. */
const listening = Effect.gen(function* () {
  const session = yield* MediaSession;
  const heard: Array<MediaAction> = [];
  yield* Effect.forkScoped(
    Stream.runForEach(session.actions, (action) => Effect.sync(() => heard.push(action))),
  );
  yield* Effect.yieldNow;
  return heard;
});

const NOW_PLAYING: NowPlaying = {
  title: "Harder, Better, Faster, Stronger",
  artist: "Daft Punk",
  album: "Discovery",
  maybeArtworkUrl: Option.some("https://img.test/al-1/large.jpg"),
};

describe("the browser's Layer", () => {
  it.effect(
    "hands each control to the system while it is listened to, and takes them back after",
    () =>
      Effect.gen(function* () {
        const { handlers } = browserWith();
        yield* Effect.scoped(
          Effect.gen(function* () {
            yield* listening;
            expect([...handlers.keys()]).toEqual(MEDIA_ACTIONS.map(([action]) => action));
            expect([...handlers.values()].every((handler) => typeof handler === "function")).toBe(
              true,
            );
          }),
        );
        expect([...handlers.values()]).toEqual(MEDIA_ACTIONS.map(() => null));
      }).pipe(Effect.provide(layer)),
  );

  it.effect("says which key was pressed, and where the bar for the sound was moved to", () =>
    Effect.gen(function* () {
      const { handlers } = browserWith();
      const heard = yield* listening;

      handlers.get("play")?.({ action: "play" });
      handlers.get("pause")?.({ action: "pause" });
      handlers.get("nexttrack")?.({ action: "nexttrack" });
      handlers.get("previoustrack")?.({ action: "previoustrack" });
      handlers.get("seekto")?.({ action: "seekto", seekTime: 21.5 });
      // A bar moved with no place handed over says nothing.
      handlers.get("seekto")?.({ action: "seekto" });
      yield* Effect.yieldNow;

      expect(heard).toEqual([
        MediaAction.pressed("Play"),
        MediaAction.pressed("Pause"),
        MediaAction.pressed("Next"),
        MediaAction.pressed("Previous"),
        MediaAction.movedTo(21.5),
      ]);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("a browser that refuses one control, by throwing, still hands over the others", () =>
    Effect.gen(function* () {
      const { handlers } = browserWith(["seekto", "previoustrack"]);
      yield* Effect.scoped(
        Effect.gen(function* () {
          const heard = yield* listening;
          expect([...handlers.keys()]).toEqual(["play", "pause", "nexttrack"]);

          handlers.get("nexttrack")?.({ action: "nexttrack" });
          yield* Effect.yieldNow;
          expect(heard).toEqual([MediaAction.pressed("Next")]);
        }),
      );
      // Taking them back throws for the same two, and still takes back the rest.
      expect([...handlers.values()]).toEqual([null, null, null]);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("tells the system what is playing, with its cover, and a cover not known as none", () =>
    Effect.gen(function* () {
      const { session } = browserWith();
      const media = yield* MediaSession;

      yield* media.publish(NOW_PLAYING);
      expect(session.metadata?.title).toBe(NOW_PLAYING.title);
      expect(session.metadata?.artist).toBe(NOW_PLAYING.artist);
      expect(session.metadata?.album).toBe(NOW_PLAYING.album);
      expect(session.metadata?.artwork.map(({ src }) => src)).toEqual([
        "https://img.test/al-1/large.jpg",
      ]);

      yield* media.publish({ ...NOW_PLAYING, maybeArtworkUrl: Option.none() });
      expect(session.metadata?.artwork).toEqual([]);
    }).pipe(Effect.provide(layer)),
  );

  it.effect(
    "a browser with no Media Session hands over nothing and is told nothing, and nothing fails",
    () =>
      Effect.gen(function* () {
        // Chromium has one, on the prototype: taken away for the test, as a browser without one.
        const own = Object.getOwnPropertyDescriptor(Navigator.prototype, "mediaSession");
        Reflect.deleteProperty(Navigator.prototype, "mediaSession");
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            if (own !== undefined) Object.defineProperty(Navigator.prototype, "mediaSession", own);
          }),
        );
        expect("mediaSession" in navigator).toBe(false);
        const media = yield* MediaSession;
        const heard = yield* listening;
        yield* media.publish(NOW_PLAYING);
        expect(heard).toEqual([]);
      }).pipe(Effect.provide(layer)),
  );
});

// THE FAKE, HELD TO THE BROWSER'S LAYER

/** How a test uses the system's controls: through a stubbed browser, or through the fake. */
interface Driver {
  readonly layer: Layer.Layer<MediaSession>;
  /** The system's Pause is pressed. Says whether the app held the control to hear it. */
  readonly pause: () => boolean;
  readonly published: () => ReadonlyArray<string | undefined>;
}

const real = (): Driver => {
  const { handlers, session } = browserWith();
  const held: { maybeLast: MediaSessionActionHandler | null } = { maybeLast: null };
  return {
    layer,
    pause: () => {
      const handler = handlers.get("pause") ?? null;
      if (handler !== null) held.maybeLast = handler;
      // A system that held on to the handler it was last given, though it was taken back, presses that one.
      (handler ?? held.maybeLast)?.({ action: "pause" });
      return handler !== null;
    },
    published: () => [session.metadata?.title],
  };
};

const faked = (): Driver => {
  const fake = makeFake();
  return {
    layer: fake.layer,
    pause: () => fake.use(MediaAction.pressed("Pause")),
    published: () => fake.published.map(({ title }) => title),
  };
};

describe.each([
  ["the browser's Layer", real],
  ["the fake", faked],
])("%s", (_name, make) => {
  it.effect(
    "hears a control only while the app listens, and tells the system what it is given",
    () => {
      const driver = make();
      return Effect.gen(function* () {
        expect(driver.pause()).toBe(false);
        const told = yield* Effect.scoped(
          Effect.gen(function* () {
            const listened = yield* listening;
            expect(driver.pause()).toBe(true);
            yield* Effect.yieldNow;
            const media = yield* MediaSession;
            yield* media.publish(NOW_PLAYING);
            return listened;
          }),
        );
        expect(driver.pause()).toBe(false);
        yield* Effect.yieldNow;

        expect(told).toEqual([MediaAction.pressed("Pause")]);
        expect(driver.published()).toEqual([NOW_PLAYING.title]);
      }).pipe(Effect.provide(driver.layer));
    },
  );
});

describe("the fake", () => {
  it.effect("says whether a control was heard, and whether the app listens to them", () =>
    Effect.gen(function* () {
      const fake = makeFake();
      expect(fake.isListening()).toBe(false);
      expect(fake.use(MediaAction.pressed("Play"))).toBe(false);
      const heard = yield* Effect.scoped(
        Effect.gen(function* () {
          const told = yield* listening;
          expect(fake.isListening()).toBe(true);
          expect(fake.use(MediaAction.movedTo(12))).toBe(true);
          yield* Effect.yieldNow;
          return told;
        }),
      ).pipe(Effect.provide(fake.layer));
      expect(fake.isListening()).toBe(false);
      expect(heard).toEqual([MediaAction.movedTo(12)]);
    }),
  );
});
