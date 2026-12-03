import type * as Domain from "@alchemy.run/domain";
import { AlbumId } from "@bafle/domain/Catalog/Album";
import { ArtistId } from "@bafle/domain/Catalog/Artist";
import { AlbumNotFound } from "@bafle/domain/Catalog/AlbumNotFound.rejection";
import { ArtistNotFound } from "@bafle/domain/Catalog/ArtistNotFound.rejection";
import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import { GenreNotFound } from "@bafle/domain/Catalog/GenreNotFound.rejection";
import { GenreId } from "@bafle/domain/Catalog/Genre";
import { PlaylistId } from "@bafle/domain/Catalog/Playlist";
import { PlaylistNotFound } from "@bafle/domain/Catalog/PlaylistNotFound.rejection";
import { StationId } from "@bafle/domain/Catalog/Station";
import { StationNotFound } from "@bafle/domain/Catalog/StationNotFound.rejection";
import { TrackId } from "@bafle/domain/Catalog/Track";
import { TrackNotFound } from "@bafle/domain/Catalog/TrackNotFound.rejection";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Query } from "effect/ui";
import { describe, expect, it } from "@effect/vitest";
import * as Cause from "effect/Cause";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Logger from "effect/Logger";
import * as Option from "effect/Option";
import * as TestClock from "effect/testing/TestClock";
import { type CatalogError, Unreachable } from "../src/catalog/CatalogError.ts";
import { AlbumDetail } from "../src/queries/AlbumDetail.ts";
import { ArtistDetail } from "../src/queries/ArtistDetail.ts";
import { type CatalogClient, REPLY_TIMEOUT } from "../src/queries/asking.ts";
import { CatalogQueries } from "../src/queries/catalogLayer.ts";
import { CatalogSearch } from "../src/queries/CatalogSearch.ts";
import { GenreDetail } from "../src/queries/GenreDetail.ts";
import { GenreList } from "../src/queries/GenreList.ts";
import { HomeFeed } from "../src/queries/HomeFeed.ts";
import { NewMusic } from "../src/queries/NewMusic.ts";
import { PlaylistDetail } from "../src/queries/PlaylistDetail.ts";
import { StationDetail } from "../src/queries/StationDetail.ts";
import { StationList } from "../src/queries/StationList.ts";
import { TrackDetail } from "../src/queries/TrackDetail.ts";
import {
  allGenres,
  allStations,
  featured,
  found,
  fullAlbum,
  fullArtist,
  fullGenre,
  fullPlaylist,
  fullStation,
  fullTrack,
  trending,
} from "./catalogFixtures.ts";
import { BrokenCatalog, WorkingCatalog, clientOver, connectedTo } from "./catalogServer.ts";

// The app's catalog reads (`src/queries`): the value of each read, a missing
// thing as an answer, the catalog's own refusal kept, and everything else
// `Unreachable`, never a defect.
//
// NOTE: each read is run as a Command runs it, `Query.get` under a query
// cache: `Query.layer()` is the cache for plain Effect code
// (`effect/src/ui/Query.ts:2060`), the same service the runtime gives every
// Command body (`FrameworkServices.Cache`, `effect/src/ui/Command.ts:353`),
// and `get` stores, shares and reverts as it does under a mount. It needs no
// document, so the cache's own rules (one fetch for one entry, nothing
// stored for an interruption) are seen here too, which calling the fetcher
// alone would not show.

// THE CLIENT

/** A client that is never answered, whatever it is asked. */
const SILENT: CatalogClient = {
  HomeFeed: () => Effect.never,
  NewMusic: () => Effect.never,
  GenreList: () => Effect.never,
  StationList: () => Effect.never,
  CatalogSearch: () => Effect.never,
  TrackDetail: () => Effect.never,
  AlbumDetail: () => Effect.never,
  ArtistDetail: () => Effect.never,
  PlaylistDetail: () => Effect.never,
  GenreDetail: () => Effect.never,
  StationDetail: () => Effect.never,
  CatalogCheck: () => Effect.never,
};

/** A client of the test's own, in place of the one over HTTP: `calls` for the reads it answers, and silence for the rest. */
const clientWith = (calls: Partial<CatalogClient>) =>
  Layer.succeed(ListenerApi.Client, ListenerApi.Client.of({ ...SILENT, ...calls }));

/** A client every call of which does `call`, for each read alike. */
const clientDoing = (call: () => Effect.Effect<never>) =>
  clientWith({
    HomeFeed: call,
    NewMusic: call,
    GenreList: call,
    StationList: call,
    CatalogSearch: call,
    TrackDetail: call,
    AlbumDetail: call,
    ArtistDetail: call,
    PlaylistDetail: call,
    GenreDetail: call,
    StationDetail: call,
    CatalogCheck: call,
  });

/** The catalog's queries over `client`, with a query cache of their own. */
const reading = (client: Layer.Layer<Domain.Api.ClientKey<"ListenerApi">>) =>
  Layer.merge(CatalogQueries.pipe(Layer.provide(client)), Query.layer());

// THE READS

const missingTrack = TrackId.make("tr-404");
const missingAlbum = AlbumId.make("al-404");
const missingArtist = ArtistId.make("ar-404");
const missingPlaylist = PlaylistId.make("pl-404");
const missingGenre = GenreId.make("ge-404");
const missingStation = StationId.make("st-404");

/** A read, as a Command asks it: of one of the catalog's queries, under the cache. */
type Asked = Effect.Effect<
  unknown,
  CatalogError,
  Layer.Success<typeof CatalogQueries> | Query.Cache
>;

interface ListRead {
  readonly name: string;
  readonly get: Asked;
  readonly value: unknown;
}

interface DetailRead extends ListRead {
  readonly missing: Asked;
}

/** Each read of a list, and what the working catalog answers it with. */
const LISTS: ReadonlyArray<ListRead> = [
  { name: "HomeFeed", get: HomeFeed.get({}), value: featured },
  { name: "NewMusic", get: NewMusic.get({}), value: trending },
  { name: "GenreList", get: GenreList.get({}), value: allGenres },
  { name: "StationList", get: StationList.get({}), value: allStations },
  {
    name: "CatalogSearch",
    get: CatalogSearch.get({ term: "daft" }),
    value: { term: "daft", results: found },
  },
];

/** Each read of one thing: of the thing the working catalog has, and of one it does not. */
const DETAILS: ReadonlyArray<DetailRead> = [
  {
    name: "TrackDetail",
    get: TrackDetail.get({ trackId: fullTrack.id }),
    value: fullTrack,
    missing: TrackDetail.get({ trackId: missingTrack }),
  },
  {
    name: "AlbumDetail",
    get: AlbumDetail.get({ albumId: fullAlbum.id }),
    value: fullAlbum,
    missing: AlbumDetail.get({ albumId: missingAlbum }),
  },
  {
    name: "ArtistDetail",
    get: ArtistDetail.get({ artistId: fullArtist.id }),
    value: fullArtist,
    missing: ArtistDetail.get({ artistId: missingArtist }),
  },
  {
    name: "PlaylistDetail",
    get: PlaylistDetail.get({ playlistId: fullPlaylist.id }),
    value: fullPlaylist,
    missing: PlaylistDetail.get({ playlistId: missingPlaylist }),
  },
  {
    name: "GenreDetail",
    get: GenreDetail.get({ genreId: fullGenre.id }),
    value: fullGenre,
    missing: GenreDetail.get({ genreId: missingGenre }),
  },
  {
    name: "StationDetail",
    get: StationDetail.get({ stationId: fullStation.id }),
    value: fullStation,
    missing: StationDetail.get({ stationId: missingStation }),
  },
];

/** Every read, as asked of a catalog whatever it holds. */
const EVERY_READ: ReadonlyArray<ListRead> = [...LISTS, ...DETAILS];

/** A read in a list of reads: its name, and the read itself. */
interface NamedRead {
  readonly name: string;
  readonly get: Asked;
}

/** Every read, and every read of a thing the catalog does not have. */
const EVERY_ANSWER: ReadonlyArray<NamedRead> = [
  ...EVERY_READ,
  ...DETAILS.map(({ name, missing }) => ({ name: `${name}, missing`, get: missing })),
];

/**
 * What a read failed with, held to be a failure and nothing else: a read
 * that died would fail the component that watches it
 * (`effect/src/ui/Query.ts:5852-5875`), and one interrupted would leave its
 * page waiting.
 */
const failureOf = <A>(exit: Exit.Exit<A, CatalogError>): CatalogError | undefined => {
  expect(Exit.isFailure(exit)).toBe(true);
  if (Exit.isSuccess(exit)) return undefined;
  expect(Cause.hasDies(exit.cause)).toBe(false);
  expect(Cause.hasInterrupts(exit.cause)).toBe(false);
  return Option.getOrUndefined(Cause.findErrorOption(exit.cause));
};

/** Whether a read failed `Unreachable`, and with nothing else. */
const expectUnreachable = <A>(exit: Exit.Exit<A, CatalogError>): void => {
  const failure = failureOf(exit);
  expect(failure).toBeInstanceOf(Unreachable);
  expect(failure?._tag).toBe("Unreachable");
};

// VALUES

it.live("each read answers with what the catalog has, over plain HTTP", () =>
  Effect.gen(function* () {
    for (const { name, get, value } of LISTS) {
      expect([name, yield* get]).toEqual([name, value]);
    }
    for (const { name, get, value } of DETAILS) {
      expect([name, yield* get]).toEqual([name, Option.some(value)]);
    }
  }).pipe(Effect.provide(reading(connectedTo(WorkingCatalog)))),
);

it.live("a thing the catalog does not have is an answer: none, and no failure", () =>
  Effect.gen(function* () {
    for (const { name, missing } of DETAILS) {
      const exit = yield* Effect.exit(missing);
      expect([name, exit]).toEqual([name, Exit.succeed(Option.none())]);
    }
  }).pipe(Effect.provide(reading(connectedTo(WorkingCatalog)))),
);

// FAILURES

it.live("the catalog's own refusal is kept as it crossed the wire", () =>
  Effect.gen(function* () {
    for (const { name, get } of EVERY_READ) {
      const failure = failureOf(yield* Effect.exit(get));
      expect([name, failure]).toEqual([name, new CatalogUnavailable()]);
      expect(failure).toBeInstanceOf(CatalogUnavailable);
    }
    // A thing asked for that the catalog cannot look up is refused the same way.
    for (const { name, missing } of DETAILS) {
      const failure = failureOf(yield* Effect.exit(missing));
      expect([name, failure?._tag]).toEqual([name, "CatalogUnavailable"]);
    }
  }).pipe(Effect.provide(reading(connectedTo(BrokenCatalog)))),
);

describe("everything else on the way is Unreachable, never a defect", () => {
  it.live("a server that cannot be reached", () =>
    Effect.gen(function* () {
      for (const { get } of EVERY_READ) expectUnreachable(yield* Effect.exit(get));
    }).pipe(
      Effect.provide(reading(clientOver(() => Promise.reject(new TypeError("Failed to fetch"))))),
    ),
  );

  it.live("a server that answers with an error page", () =>
    Effect.gen(function* () {
      for (const { get } of EVERY_READ) expectUnreachable(yield* Effect.exit(get));
    }).pipe(
      Effect.provide(
        reading(clientOver(() => Promise.resolve(new Response("Bad Gateway", { status: 502 })))),
      ),
    ),
  );

  it.live("a client that throws as it is called", () =>
    Effect.gen(function* () {
      for (const { get } of EVERY_READ) expectUnreachable(yield* Effect.exit(get));
    }).pipe(
      Effect.provide(
        reading(
          clientDoing(() => {
            throw new Error("the client broke");
          }),
        ),
      ),
    ),
  );

  it.live("a client that dies", () =>
    Effect.gen(function* () {
      for (const { get } of EVERY_READ) expectUnreachable(yield* Effect.exit(get));
    }).pipe(Effect.provide(reading(clientDoing(() => Effect.die(new Error("the client died")))))),
  );
});

describe("a defect is logged with its cause before it is settled, and nothing else is", () => {
  /** Every log written at Error, with its cause, as the queries' layer writes them. */
  const loggedErrors = (client: Layer.Layer<Domain.Api.ClientKey<"ListenerApi">>) => {
    const logged: Array<Cause.Cause<unknown>> = [];
    const logger = Logger.make<unknown, void>(({ logLevel, cause }) => {
      if (logLevel === "Error") logged.push(cause);
    });
    return { logged, layer: reading(client).pipe(Layer.provide(Logger.layer([logger]))) };
  };

  it.live("a client that dies: one log, holding what it died of", () => {
    const died = new Error("the client died");
    const { logged, layer } = loggedErrors(clientDoing(() => Effect.die(died)));
    return Effect.gen(function* () {
      for (const { get } of EVERY_READ) expectUnreachable(yield* Effect.exit(get));
      expect(logged).toHaveLength(EVERY_READ.length);
      for (const cause of logged) expect(Cause.squash(cause)).toBe(died);
    }).pipe(Effect.provide(layer));
  });

  it.live("a server that cannot be reached: no log of a defect", () => {
    const { logged, layer } = loggedErrors(
      clientOver(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    return Effect.gen(function* () {
      for (const { get } of EVERY_READ) expectUnreachable(yield* Effect.exit(get));
      expect(logged).toEqual([]);
    }).pipe(Effect.provide(layer));
  });
});

// THE WAIT FOR A REPLY

/** How long the test's own client takes to answer, on the TestClock. */
const ANSWERS_AFTER = Duration.seconds(1);

/** Lets the fibers the test started run until `done` holds: the cache starts a call a step after it is asked. */
const until = (done: () => boolean): Effect.Effect<void> =>
  Effect.suspend(() => (done() ? Effect.void : Effect.andThen(Effect.yieldNow, until(done))));

it.effect("a reply that never comes fails Unreachable after REPLY_TIMEOUT, and not before", () =>
  Effect.gen(function* () {
    expect(Duration.toMillis(REPLY_TIMEOUT)).toBe(10_000);
    for (const { name, get } of EVERY_READ) {
      const waiting = yield* Effect.forkChild(get);
      yield* TestClock.adjust(Duration.subtract(REPLY_TIMEOUT, Duration.millis(1)));
      expect([name, waiting.pollUnsafe()]).toEqual([name, undefined]);
      yield* TestClock.adjust(Duration.millis(1));
      expectUnreachable(yield* Fiber.await(waiting));
    }
  }).pipe(Effect.provide(reading(clientDoing(() => Effect.never)))),
);

it.effect("a read that joins a call on its way fails with that call, when its wait runs out", () =>
  Effect.gen(function* () {
    // NOTE: what the cache does, and not yet what a tap is owed: ten seconds
    // of its own, which `OpenPage` keeps (`EFFECT_UI_MIGRATION.md`, "Other
    // answers").
    const calls: Array<string> = [];
    const client = clientWith({
      TrackDetail: ({ trackId }) =>
        Effect.sync(() => calls.push(trackId)).pipe(Effect.andThen(Effect.never)),
    });
    yield* Effect.gen(function* () {
      // Asked, and given up on 5 s later: the call goes on for the cache.
      const first = yield* Effect.forkChild(TrackDetail.get({ trackId: fullTrack.id }));
      yield* until(() => calls.length === 1);
      yield* TestClock.adjust(Duration.seconds(5));
      yield* Fiber.interrupt(first);

      // Asked again at 9 s: it joins that call, and fails with it at 10 s.
      yield* TestClock.adjust(Duration.seconds(4));
      const second = yield* Effect.forkChild(TrackDetail.get({ trackId: fullTrack.id }));
      yield* Effect.yieldNow;
      yield* TestClock.adjust(Duration.subtract(Duration.seconds(1), Duration.millis(1)));
      expect(second.pollUnsafe()).toBeUndefined();
      yield* TestClock.adjust(Duration.millis(1));
      expectUnreachable(yield* Fiber.await(second));
      expect(calls).toEqual([fullTrack.id]);
    }).pipe(Effect.provide(reading(client)));
  }),
);

// THE CACHE

/** `answer`, as a call the client notes in `calls` under `name` as it is made. */
const noted = <A, E>(
  calls: Array<string>,
  name: string,
  answer: Effect.Effect<A, E>,
): Effect.Effect<A, E> =>
  Effect.andThen(
    Effect.sync(() => calls.push(name)),
    answer,
  );

/** A client that answers every read at once, as the working catalog would, and notes each call. */
const countingClient = (calls: Array<string>) =>
  clientWith({
    HomeFeed: () => noted(calls, "HomeFeed", Effect.succeed(featured)),
    NewMusic: () => noted(calls, "NewMusic", Effect.succeed(trending)),
    GenreList: () => noted(calls, "GenreList", Effect.succeed(allGenres)),
    StationList: () => noted(calls, "StationList", Effect.succeed(allStations)),
    CatalogSearch: () => noted(calls, "CatalogSearch", Effect.succeed(found)),
    TrackDetail: ({ trackId }) =>
      noted(
        calls,
        "TrackDetail",
        trackId === fullTrack.id
          ? Effect.succeed(fullTrack)
          : Effect.fail(new TrackNotFound({ trackId })),
      ),
    AlbumDetail: ({ albumId }) =>
      noted(
        calls,
        "AlbumDetail",
        albumId === fullAlbum.id
          ? Effect.succeed(fullAlbum)
          : Effect.fail(new AlbumNotFound({ albumId })),
      ),
    ArtistDetail: ({ artistId }) =>
      noted(
        calls,
        "ArtistDetail",
        artistId === fullArtist.id
          ? Effect.succeed(fullArtist)
          : Effect.fail(new ArtistNotFound({ artistId })),
      ),
    PlaylistDetail: ({ playlistId }) =>
      noted(
        calls,
        "PlaylistDetail",
        playlistId === fullPlaylist.id
          ? Effect.succeed(fullPlaylist)
          : Effect.fail(new PlaylistNotFound({ playlistId })),
      ),
    GenreDetail: ({ genreId }) =>
      noted(
        calls,
        "GenreDetail",
        genreId === fullGenre.id
          ? Effect.succeed(fullGenre)
          : Effect.fail(new GenreNotFound({ genreId })),
      ),
    StationDetail: ({ stationId }) =>
      noted(
        calls,
        "StationDetail",
        stationId === fullStation.id
          ? Effect.succeed(fullStation)
          : Effect.fail(new StationNotFound({ stationId })),
      ),
  });

it.effect(
  "every answer is kept: a day later, with nothing watching it, it is read with no call",
  () =>
    Effect.gen(function* () {
      const calls: Array<string> = [];
      yield* Effect.gen(function* () {
        const answers: Array<unknown> = [];
        for (const { get } of EVERY_ANSWER) answers.push(yield* get);
        expect(calls).toHaveLength(EVERY_ANSWER.length);

        // Never stale by age (`staleTime`), and never let go of while nothing
        // watches it (`idleTimeToLive`): a station is dealt once for as long as
        // the app is loaded (navigation rule 4), and every page is found as it
        // was left (rule 9).
        yield* TestClock.adjust(Duration.days(1));
        for (const [index, { name, get }] of EVERY_ANSWER.entries()) {
          // Forked, so that a read that calls again fails here and does not hang.
          const later = yield* Effect.forkChild(get);
          yield* until(
            () => later.pollUnsafe() !== undefined || calls.length > EVERY_ANSWER.length,
          );
          expect([name, calls.length]).toEqual([name, EVERY_ANSWER.length]);
          expect([name, yield* Fiber.join(later)]).toEqual([name, answers[index]]);
        }
      }).pipe(Effect.provide(reading(countingClient(calls))));
    }),
);

it.effect("a station answered while nothing waited for it is kept, and dealt once", () =>
  Effect.gen(function* () {
    const calls: Array<string> = [];
    const client = clientWith({
      StationDetail: () =>
        noted(calls, "StationDetail", Effect.as(Effect.sleep(ANSWERS_AFTER), fullStation)),
    });
    yield* Effect.gen(function* () {
      // The page asked for the station, and was left before the answer came.
      const left = yield* Effect.forkChild(StationDetail.get({ stationId: fullStation.id }));
      yield* until(() => calls.length === 1);
      yield* Fiber.interrupt(left);
      yield* TestClock.adjust(ANSWERS_AFTER);

      yield* TestClock.adjust(Duration.days(1));
      const later = yield* Effect.forkChild(StationDetail.get({ stationId: fullStation.id }));
      yield* until(() => later.pollUnsafe() !== undefined || calls.length > 1);
      expect(calls).toEqual(["StationDetail"]);
      expect(yield* Fiber.join(later)).toEqual(Option.some(fullStation));
    }).pipe(Effect.provide(reading(client)));
  }),
);

it.effect("two reads of the same args share one call, and a read after them makes none", () =>
  Effect.gen(function* () {
    const calls: Array<string> = [];
    const client = clientWith({
      HomeFeed: () =>
        Effect.sync(() => calls.push("HomeFeed")).pipe(
          Effect.andThen(Effect.sleep(ANSWERS_AFTER)),
          Effect.as(featured),
        ),
      TrackDetail: ({ trackId }) =>
        Effect.sync(() => calls.push(trackId)).pipe(
          Effect.andThen(Effect.sleep(ANSWERS_AFTER)),
          Effect.as(fullTrack),
        ),
    });
    yield* Effect.gen(function* () {
      const first = yield* Effect.forkChild(HomeFeed.get({}));
      const second = yield* Effect.forkChild(HomeFeed.get({}));
      const track = yield* Effect.forkChild(TrackDetail.get({ trackId: fullTrack.id }));
      const sameTrack = yield* Effect.forkChild(TrackDetail.get({ trackId: fullTrack.id }));
      yield* until(() => calls.length === 2);
      yield* TestClock.adjust(ANSWERS_AFTER);
      expect(yield* Fiber.join(first)).toEqual(featured);
      expect(yield* Fiber.join(second)).toEqual(featured);
      expect(yield* Fiber.join(track)).toEqual(Option.some(fullTrack));
      expect(yield* Fiber.join(sameTrack)).toEqual(Option.some(fullTrack));
      expect(calls).toEqual(["HomeFeed", fullTrack.id]);

      // Only the app's own invalidation asks again (navigation rule 4).
      yield* HomeFeed.invalidate({});
      const again = yield* Effect.forkChild(HomeFeed.get({}));
      yield* until(() => calls.length === 3);
      yield* TestClock.adjust(ANSWERS_AFTER);
      expect(yield* Fiber.join(again)).toEqual(featured);
      expect(calls).toEqual(["HomeFeed", fullTrack.id, "HomeFeed"]);
    }).pipe(Effect.provide(reading(client)));
  }),
);

it.effect("an interrupted read stores no failure, and the reply it was waiting for is kept", () =>
  Effect.gen(function* () {
    const calls: Array<string> = [];
    const client = clientWith({
      HomeFeed: () =>
        Effect.sync(() => calls.push("HomeFeed")).pipe(
          Effect.andThen(Effect.sleep(ANSWERS_AFTER)),
          Effect.as(featured),
        ),
    });
    yield* Effect.gen(function* () {
      const reading = yield* Effect.forkChild(HomeFeed.get({}));
      yield* until(() => calls.length === 1);
      yield* Fiber.interrupt(reading);
      expect((yield* HomeFeed.peek({}))._tag).toBe("Initial");

      // The call goes on for the cache, and what it answers is stored.
      yield* TestClock.adjust(ANSWERS_AFTER);
      expect(yield* HomeFeed.get({})).toEqual(featured);
      expect(calls).toEqual(["HomeFeed"]);
    }).pipe(Effect.provide(reading(client)));
  }),
);
it.effect(
  "a call that is interrupted is no answer: nothing is stored, and an earlier answer stays",
  () =>
    Effect.gen(function* () {
      const calls: Array<string> = [];
      const client = clientWith({
        // The first call is answered; every later one is interrupted, as a fetch is
        // when the cache restarts it or its Layer closes.
        HomeFeed: () =>
          Effect.suspend(() => {
            calls.push("HomeFeed");
            return calls.length === 1 ? Effect.succeed(featured) : Effect.interrupt;
          }),
        TrackDetail: () => Effect.interrupt,
      });
      yield* Effect.gen(function* () {
        // Never answered: the read is interrupted with its call, and the cache holds nothing.
        const track = yield* Effect.exit(TrackDetail.get({ trackId: fullTrack.id }));
        expect(Exit.hasInterrupts(track)).toBe(true);
        expect(Exit.isFailure(track) && Cause.hasFails(track.cause)).toBe(false);
        expect((yield* TrackDetail.peek({ trackId: fullTrack.id }))._tag).toBe("Initial");

        // Answered once, then asked again and interrupted: the answer stays, and is no failure.
        expect(yield* HomeFeed.get({})).toEqual(featured);
        yield* HomeFeed.invalidate({});
        const again = yield* Effect.exit(HomeFeed.get({}));
        expect(Exit.hasInterrupts(again)).toBe(true);
        const kept = yield* HomeFeed.peek({});
        expect(kept._tag).toBe("Success");
        expect(kept._tag === "Success" && kept.value).toEqual(featured);
        expect(calls).toEqual(["HomeFeed", "HomeFeed"]);
      }).pipe(Effect.provide(reading(client)));
    }),
);
