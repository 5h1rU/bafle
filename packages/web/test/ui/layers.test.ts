import { AlbumNotFound } from "@bafle/domain/Catalog/AlbumNotFound.rejection";
import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import { AlbumId } from "@bafle/domain/Catalog/Album";
import { ArtistId } from "@bafle/domain/Catalog/Artist";
import { GenreId } from "@bafle/domain/Catalog/Genre";
import { PlaylistId } from "@bafle/domain/Catalog/Playlist";
import { StationId } from "@bafle/domain/Catalog/Station";
import { TrackId } from "@bafle/domain/Catalog/Track";
import type * as Domain from "@alchemy.run/domain";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Command, Query, UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { describe, expect, it } from "@effect/vitest";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import { userEvent } from "vite-plus/test/browser";
import type { AudioEngine, EngineReport } from "../../src/player/audioEngine.ts";
import * as HtmlAudioEngine from "../../src/player/htmlAudioEngine.ts";
import { Unreachable } from "../../src/ui/catalog/CatalogError.ts";
import { AlbumDetail } from "../../src/ui/queries/AlbumDetail.ts";
import { ArtistDetail } from "../../src/ui/queries/ArtistDetail.ts";
import { REPLY_TIMEOUT } from "../../src/ui/queries/asking.ts";
import { CatalogQueries } from "../../src/ui/queries/catalogLayer.ts";
import { CatalogSearch } from "../../src/ui/queries/CatalogSearch.ts";
import { GenreDetail } from "../../src/ui/queries/GenreDetail.ts";
import { GenreList } from "../../src/ui/queries/GenreList.ts";
import { HomeFeed } from "../../src/ui/queries/HomeFeed.ts";
import { NewMusic } from "../../src/ui/queries/NewMusic.ts";
import { PlaylistDetail } from "../../src/ui/queries/PlaylistDetail.ts";
import { StationDetail } from "../../src/ui/queries/StationDetail.ts";
import { StationList } from "../../src/ui/queries/StationList.ts";
import { TrackDetail } from "../../src/ui/queries/TrackDetail.ts";
import {
  featured,
  fullAlbum,
  fullArtist,
  fullGenre,
  fullPlaylist,
  fullStation,
  fullTrack,
} from "./catalogFixtures.ts";
import { BrokenCatalog, WorkingCatalog, connectedTo } from "./catalogServer.ts";
import {
  Answer,
  type CatalogScript,
  IDLE_REPORT,
  type ReadName,
  WORKING_CATALOG,
  makeCatalogFake,
  makeEngineFake,
  makeFakes,
  withHeldClock,
} from "./layers.ts";

// The fakes of `layers.ts`, each held to the real thing on what later tests
// rely on, and the held clock, held to what spike 5h found. The fakes of the
// services are held to their browser Layers beside them
// (`documentGestures.test.ts`, `mediaSession.test.ts`).

// THE CATALOG

/** Every read the app makes, of what the working catalog has and of what it does not. */
const READS: ReadonlyArray<
  readonly [
    name: string,
    read: Effect.Effect<unknown, unknown, Layer.Success<typeof CatalogQueries> | Query.Cache>,
  ]
> = [
  ["HomeFeed", HomeFeed.get({})],
  ["NewMusic", NewMusic.get({})],
  ["GenreList", GenreList.get({})],
  ["StationList", StationList.get({})],
  ["CatalogSearch", CatalogSearch.get({ term: "daft" })],
  ["TrackDetail", TrackDetail.get({ trackId: fullTrack.id })],
  ["AlbumDetail", AlbumDetail.get({ albumId: fullAlbum.id })],
  ["ArtistDetail", ArtistDetail.get({ artistId: fullArtist.id })],
  ["PlaylistDetail", PlaylistDetail.get({ playlistId: fullPlaylist.id })],
  ["GenreDetail", GenreDetail.get({ genreId: fullGenre.id })],
  ["StationDetail", StationDetail.get({ stationId: fullStation.id })],
  ["TrackDetail, missing", TrackDetail.get({ trackId: TrackId.make("tr-404") })],
  ["AlbumDetail, missing", AlbumDetail.get({ albumId: AlbumId.make("al-404") })],
  ["ArtistDetail, missing", ArtistDetail.get({ artistId: ArtistId.make("ar-404") })],
  ["PlaylistDetail, missing", PlaylistDetail.get({ playlistId: PlaylistId.make("pl-404") })],
  ["GenreDetail, missing", GenreDetail.get({ genreId: GenreId.make("ge-404") })],
  ["StationDetail, missing", StationDetail.get({ stationId: StationId.make("st-404") })],
];

/** What a read came to, said plainly: its value, or the failure it failed with and nothing else. */
const outcomeOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isSuccess(exit)
    ? { value: exit.value }
    : {
        failure: Option.getOrUndefined(Cause.findErrorOption(exit.cause)),
        dies: Cause.hasDies(exit.cause),
        interrupted: Cause.hasInterrupts(exit.cause),
      };

/** What every read comes to, asked as a Command asks it, over `client`. */
const outcomesOver = (client: Layer.Layer<Domain.Api.ClientKey<"ListenerApi">>) =>
  Effect.forEach(READS, ([name, read]) =>
    Effect.map(Effect.exit(read), (exit) => [name, outcomeOf(exit)] as const),
  ).pipe(Effect.provide(Layer.merge(CatalogQueries.pipe(Layer.provide(client)), Query.layer())));

/** Every read answered the same way. */
const everyRead = (answer: Answer<never>): CatalogScript => ({
  HomeFeed: [answer],
  NewMusic: [answer],
  GenreList: [answer],
  StationList: [answer],
  CatalogSearch: [answer],
  TrackDetail: [answer],
  AlbumDetail: [answer],
  ArtistDetail: [answer],
  PlaylistDetail: [answer],
  GenreDetail: [answer],
  StationDetail: [answer],
});

describe("the catalog's fake", () => {
  it.live(
    "answers every read as Bafle's Api over HTTP answers it from the working catalog, a missing thing as none",
    () =>
      Effect.gen(function* () {
        const real = yield* outcomesOver(connectedTo(WorkingCatalog));
        const faked = yield* outcomesOver(makeCatalogFake(WORKING_CATALOG).layer);
        expect(faked).toEqual(real);
        expect(faked.filter(([, outcome]) => "value" in outcome)).toHaveLength(READS.length);
      }),
  );

  it.live("refuses as the catalog does when its provider cannot answer", () =>
    Effect.gen(function* () {
      const real = yield* outcomesOver(connectedTo(BrokenCatalog));
      const faked = yield* outcomesOver(makeCatalogFake(everyRead(Answer.unavailable)).layer);
      expect(faked).toEqual(real);
      expect(faked.every(([, outcome]) => "failure" in outcome)).toBe(true);
    }),
  );

  it.effect(
    "a read it was given no answer for is never answered, and fails Unreachable as a call does",
    () =>
      Effect.gen(function* () {
        const fake = makeCatalogFake({});
        const asking = yield* Effect.forkChild(
          Effect.exit(HomeFeed.get({})).pipe(
            Effect.provide(
              Layer.merge(CatalogQueries.pipe(Layer.provide(fake.layer)), Query.layer()),
            ),
          ),
        );
        yield* TestClock.adjust(REPLY_TIMEOUT);
        const exit = yield* Fiber.join(asking);
        expect(outcomeOf(exit)).toEqual({
          failure: new Unreachable({ outOfTime: true }),
          dies: false,
          interrupted: false,
        });
        expect(fake.calls).toEqual([{ read: "HomeFeed", args: {} }]);
      }),
  );

  it.effect(
    "answers each call of a read in turn, the last again after that, and later on Effect's clock",
    () =>
      Effect.gen(function* () {
        const fake = makeCatalogFake({
          AlbumDetail: [
            Answer.notFound,
            Answer.unavailable,
            Answer.later("2 seconds", Answer.value(fullAlbum)),
          ],
        });
        const client = yield* ListenerApi.Client.pipe(Effect.provide(fake.layer));
        const ask = Effect.exit(client.AlbumDetail({ albumId: fullAlbum.id }));

        expect(yield* ask).toEqual(Exit.fail(new AlbumNotFound({ albumId: fullAlbum.id })));
        expect(yield* ask).toEqual(Exit.fail(new CatalogUnavailable()));
        for (let call = 0; call < 2; call++) {
          const later = yield* Effect.forkChild(ask);
          yield* TestClock.adjust("1999 millis");
          expect(later.pollUnsafe()).toBeUndefined();
          yield* TestClock.adjust("1 millis");
          expect(yield* Fiber.join(later)).toEqual(Exit.succeed(fullAlbum));
        }
        expect(fake.calls.map(({ read }): ReadName => read)).toEqual(
          Array.from({ length: 4 }, () => "AlbumDetail"),
        );
      }),
  );
});

// THE AUDIO ENGINE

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

/** Waits by the browser's clock until `ready` holds, a frame at a time, for two seconds at most. */
const until = (ready: () => boolean) =>
  Effect.promise(
    () =>
      new Promise<void>((resolve, reject) => {
        const started = performance.now();
        const check = () => {
          if (ready()) resolve();
          else if (performance.now() - started > 2000) reject(new Error("timed out"));
          else requestAnimationFrame(check);
        };
        check();
      }),
  );

/** An engine to hold the fake to: the real one over an audio element, or the fake, and how each comes to sound. */
interface EngineDriver {
  readonly engine: typeof AudioEngine.Service;
  /** What the engine was told to load, read off what took the order. */
  readonly loaded: () => string | undefined;
  /** The sound starts: by itself for the element, said by the test for the fake. */
  readonly sounds: () => void;
  readonly release: Effect.Effect<void>;
}

const realEngine = (): EngineDriver => {
  const element = document.createElement("audio");
  element.muted = true;
  const { engine, release } = HtmlAudioEngine.makeWithRelease(element);
  return {
    engine,
    loaded: () => (element.src === "" ? undefined : element.src),
    sounds: () => {},
    release,
  };
};

const fakeEngine = (): EngineDriver => {
  const fake = makeEngineFake();
  return {
    engine: fake.engine,
    loaded: () => {
      const last = fake.orders.at(-1);
      return last?._tag === "Start" ? last.source : undefined;
    },
    sounds: () => void fake.say({ phase: "Sounding" }),
    release: Effect.void,
  };
};

describe.each([
  ["the engine over an audio element", realEngine],
  ["the engine's fake", fakeEngine],
])("%s", (_name, make) => {
  it.live(
    "says where it stands first, takes an order at once, stamps what it says with it, and unlock says nothing",
    () =>
      Effect.gen(function* () {
        // A press first, so that Chromium lets the page sound.
        const button = document.createElement("button");
        button.textContent = "Press";
        document.body.append(button);
        yield* Effect.promise(() => userEvent.click(button));
        button.remove();

        const { engine, loaded, sounds, release } = make();
        yield* Effect.addFinalizer(() => release);
        const heard: Array<EngineReport> = [];
        yield* Effect.forkScoped(
          Stream.runForEach(engine.reports, (report) => Effect.sync(() => heard.push(report))),
        );
        yield* Effect.yieldNow;
        expect(heard).toEqual([IDLE_REPORT]);

        engine.unlock();
        engine.unlock();
        expect((yield* engine.now).order).toBe(0);
        yield* Effect.yieldNow;
        expect(heard).toEqual([IDLE_REPORT]);

        const starting = yield* Effect.forkChild(
          engine.start({ order: 1, source: SILENT_WAV, positionSeconds: 0 }),
          { startImmediately: true },
        );
        // Before anything else has had a turn.
        expect(loaded()).toBe(SILENT_WAV);
        expect(yield* Fiber.join(starting)).toBe("Sounding");
        sounds();
        yield* until(() => heard.some(({ phase }) => phase === "Sounding"));

        expect(heard.slice(1).every(({ order }) => order === 1)).toBe(true);
        expect((yield* engine.now).order).toBe(1);
      }),
  );
});

describe("the engine's fake", () => {
  it.effect("ends a start as the test says, and remembers every order and unlock", () =>
    Effect.gen(function* () {
      const fake = makeEngineFake();
      fake.answerStartsWith("Refused");
      expect(yield* fake.engine.start({ order: 1, source: "a.mp3", positionSeconds: 3 })).toBe(
        "Refused",
      );
      fake.answerStartsWith("Sounding");
      expect(yield* fake.engine.resume(2)).toBe("Sounding");
      yield* fake.engine.pause(3);
      yield* fake.engine.seek(4, 12);
      fake.engine.unlock();

      expect(fake.orders).toEqual([
        { _tag: "Start", order: 1, source: "a.mp3", positionSeconds: 3 },
        { _tag: "Resume", order: 2 },
        { _tag: "Pause", order: 3 },
        { _tag: "Seek", order: 4, positionSeconds: 12 },
      ]);
      expect(fake.unlocks()).toBe(1);
      expect(fake.say({ phase: "Paused", positionSeconds: 12 })).toEqual({
        ...IDLE_REPORT,
        order: 4,
        phase: "Paused",
        positionSeconds: 12,
      });
      expect(yield* fake.engine.now).toEqual({
        ...IDLE_REPORT,
        order: 4,
        phase: "Paused",
        positionSeconds: 12,
      });
    }),
  );
});

// ALL OF THEM

describe("the fakes together", () => {
  it.effect("give every platform service at once, the catalog working unless told otherwise", () =>
    Effect.gen(function* () {
      const fakes = makeFakes();
      const home = yield* HomeFeed.get({}).pipe(
        Effect.provide(Layer.merge(CatalogQueries.pipe(Layer.provide(fakes.layer)), Query.layer())),
      );
      expect(home).toEqual(featured);
      expect(fakes.engine.isListening()).toBe(false);
      expect(fakes.mediaSession.isListening()).toBe(false);
      expect(fakes.catalog.calls).toEqual([{ read: "HomeFeed", args: {} }]);
    }),
  );
});

// THE CLOCK

const BellMessage = UiSchema.TaggedEnum({ ClickedRing: {}, Rang: {} });

/** Marks of what ran, and in what order. */
const marks: Array<string> = [];

/** A Command that marks itself as its body starts, and rings a second later. */
const RingInASecond = Command.make("layers/RingInASecond", {}, () =>
  Effect.sync(() => marks.push("body")).pipe(
    Effect.andThen(Effect.sleep("1 second")),
    Effect.as(BellMessage.Rang()),
  ),
);

const Bell = Html.component({
  name: "Bell",
  model: Schema.Struct({ rang: Schema.Boolean }),
  message: BellMessage,
}).make({
  init: () => ({ rang: false }),
  update: {
    ClickedRing: ($) => $.run(RingInASecond.make()),
    Rang: ($) => $.evolve({ rang: true }),
  },
  view: (h, model) =>
    h.button
      .attr("data-rang", String(model.rang))
      .on("click", BellMessage.ClickedRing())
      .children("Ring"),
});

const realWait = (millis: number) =>
  Effect.promise(() => new Promise<void>((resolve) => setTimeout(resolve, millis)));

describe("a held clock", () => {
  it.live(
    "holds a mount's sleeps until the test moves it, and runs Commands as the app does, inside the press",
    () =>
      withHeldClock(
        Effect.gen(function* () {
          marks.length = 0;
          const container = document.createElement("div");
          document.body.append(container);
          yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
          yield* BrowserHost.mountEffect(Bell, {}, container);
          yield* realWait(0);
          const button = container.querySelector("button");
          const rang = () => button?.getAttribute("data-rang");

          // A message posted in the press is a task of its own, after the press's.
          const onPress = () => {
            marks.push("press");
            const channel = new MessageChannel();
            channel.port1.onmessage = () => marks.push("next task");
            channel.port2.postMessage(undefined);
          };
          window.addEventListener("click", onPress, { capture: true });
          yield* Effect.addFinalizer(() =>
            Effect.sync(() => window.removeEventListener("click", onPress, { capture: true })),
          );
          yield* Effect.promise(() => userEvent.click(button ?? document.body));
          yield* realWait(1200);
          expect(marks).toEqual(["press", "body", "next task"]);
          expect(rang()).toBe("false");

          yield* TestClock.adjust("999 millis");
          yield* realWait(0);
          expect(rang()).toBe("false");
          yield* TestClock.adjust("1 millis");
          yield* realWait(0);
          expect(rang()).toBe("true");
        }),
      ),
  );
});
