import type * as Domain from "@alchemy.run/domain";
import { AlbumNotFound } from "@bafle/domain/Catalog/AlbumNotFound.rejection";
import { ArtistNotFound } from "@bafle/domain/Catalog/ArtistNotFound.rejection";
import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import { GenreNotFound } from "@bafle/domain/Catalog/GenreNotFound.rejection";
import { PlaylistNotFound } from "@bafle/domain/Catalog/PlaylistNotFound.rejection";
import { StationNotFound } from "@bafle/domain/Catalog/StationNotFound.rejection";
import { TrackNotFound } from "@bafle/domain/Catalog/TrackNotFound.rejection";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Router } from "effect/ui";
import type * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { TestClock } from "effect/testing";
import { AudioEngine, type EngineReport, type StartOutcome } from "../src/player/audioEngine.ts";
import type { CatalogClient } from "../src/queries/asking.ts";
import { AppRoute } from "../src/routes.ts";
import { MicrotaskScheduler } from "../src/scheduler.ts";
import * as DocumentGestures from "../src/services/DocumentGestures.ts";
import * as HistoryMoves from "../src/services/HistoryMoves.ts";
import * as MediaSession from "../src/services/MediaSession.ts";
import * as Preferences from "../src/services/Preferences.ts";
import { channel } from "../src/services/streams.ts";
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
  workingHealth,
} from "./catalogFixtures.ts";

// The fakes the app's tests give it in place of the platform: the catalog's
// client, the audio engine, the system's media controls and the document's
// gestures, each a Layer a test builds and the handle it drives it by, and the
// clock that holds still until a test moves it.
//
// NOTE: the services' own fakes are written beside their browser Layers
// (`makeFake` in `src/services/`), so that the two are read together; they are
// named here with the rest.

// THE CATALOG

/** The name of each read of the catalog's client. */
export type ReadName = keyof CatalogClient;

/** The reads of one thing, which can answer that the catalog does not have it. */
export type DetailReadName =
  | "TrackDetail"
  | "AlbumDetail"
  | "ArtistDetail"
  | "PlaylistDetail"
  | "GenreDetail"
  | "StationDetail";

type ArgsOf<Name extends ReadName> = Parameters<CatalogClient[Name]>[0];
type ValueOf<Name extends ReadName> = Effect.Success<ReturnType<CatalogClient[Name]>>;

/**
 * How the catalog answers one call of a read: with a value, that it does not
 * have the thing (a read of one thing only), with its own refusal, not at
 * all, with something on the way to it broken (`Unreachable`, to the app), or
 * with one of those after a while on Effect's clock (a `TestClock`'s in a
 * test that holds it).
 */
export type Answer<A> =
  | Readonly<{ _tag: "Value"; value: A }>
  | Readonly<{ _tag: "NotFound" }>
  | Readonly<{ _tag: "Unavailable" }>
  | Readonly<{ _tag: "Unanswered" }>
  | Readonly<{ _tag: "Broken" }>
  | Readonly<{ _tag: "Later"; after: Duration.Input; answer: Answer<A> }>;

export const Answer = {
  value: <A>(value: A): Answer<A> => ({ _tag: "Value", value }),
  notFound: { _tag: "NotFound" } as const satisfies Answer<never>,
  unavailable: { _tag: "Unavailable" } as const satisfies Answer<never>,
  unanswered: { _tag: "Unanswered" } as const satisfies Answer<never>,
  broken: { _tag: "Broken" } as const satisfies Answer<never>,
  later: <A>(after: Duration.Input, answer: Answer<A>): Answer<A> => ({
    _tag: "Later",
    after,
    answer,
  }),
};

/** One answer of a read: given as it is, or worked out from what the read was asked. */
type Entry<Name extends ReadName> =
  | Answer<ValueOf<Name>>
  | ((args: ArgsOf<Name>) => Answer<ValueOf<Name>>);

/**
 * The answers of each read, in the order its calls are made: the first
 * call has the first, the second the second, and every call past the last
 * has the last again. A read with no answers is never answered, as the
 * client of a catalog that is not there.
 */
export type CatalogScript = { readonly [Name in ReadName]?: ReadonlyArray<Entry<Name>> };

/** One call the client was asked, in the order it was asked. */
export type CatalogCall = Readonly<{ read: ReadName; args: unknown }>;

/** A detail read's answer by the id it was asked for: the thing when it is `has`, and that it is missing otherwise. */
const byId =
  <Id, A>(has: Id, value: A) =>
  (id: Id): Answer<A> =>
    id === has ? Answer.value(value) : Answer.notFound;

/**
 * What `WorkingCatalog` answers (`catalogServer.ts`): one of each thing,
 * and that it has no other.
 */
export const WORKING_CATALOG: CatalogScript = {
  HomeFeed: [Answer.value(featured)],
  NewMusic: [Answer.value(trending)],
  GenreList: [Answer.value(allGenres)],
  StationList: [Answer.value(allStations)],
  CatalogSearch: [Answer.value(found)],
  TrackDetail: [({ trackId }) => byId(fullTrack.id, fullTrack)(trackId)],
  AlbumDetail: [({ albumId }) => byId(fullAlbum.id, fullAlbum)(albumId)],
  ArtistDetail: [({ artistId }) => byId(fullArtist.id, fullArtist)(artistId)],
  PlaylistDetail: [({ playlistId }) => byId(fullPlaylist.id, fullPlaylist)(playlistId)],
  GenreDetail: [({ genreId }) => byId(fullGenre.id, fullGenre)(genreId)],
  StationDetail: [({ stationId }) => byId(fullStation.id, fullStation)(stationId)],
  CatalogCheck: [Answer.value(workingHealth)],
};

/** The catalog's client, answering as a test says, and what it was asked. */
export interface CatalogFake {
  readonly layer: Layer.Layer<Domain.Api.ClientKey<"ListenerApi">>;
  readonly calls: ReadonlyArray<CatalogCall>;
}

/**
 * The client of a catalog that answers as `script` says. Each answer is
 * what the client over HTTP gives for the same reply of Bafle's Api: the
 * value, the read's own refusal for a missing thing (`TrackNotFound` and the
 * rest), `CatalogUnavailable`, or no reply (`layers.test.ts` holds it to
 * `connectedTo` in `catalogServer.ts`). A call is counted, and its answer
 * taken, when its Effect runs, as the client's request is sent.
 */
export const makeCatalogFake = (script: CatalogScript): CatalogFake => {
  const calls: Array<CatalogCall> = [];
  const counts = new Map<ReadName, number>();

  const answerOf = <Name extends ReadName>(
    read: Name,
    args: ArgsOf<Name>,
  ): Answer<ValueOf<Name>> => {
    const entries: ReadonlyArray<Entry<Name>> = script[read] ?? [];
    const count = counts.get(read) ?? 0;
    counts.set(read, count + 1);
    const entry = entries[Math.min(count, entries.length - 1)];
    if (entry === undefined) return Answer.unanswered;
    return typeof entry === "function" ? entry(args) : entry;
  };

  const settle = <A, E>(
    read: ReadName,
    answer: Answer<A>,
    missing: (() => E) | undefined,
  ): Effect.Effect<A, CatalogUnavailable | E> => {
    switch (answer._tag) {
      case "Value":
        return Effect.succeed(answer.value);
      case "NotFound":
        return missing === undefined
          ? Effect.die(new Error(`${read} reads a list, which has nothing to be missing`))
          : Effect.fail(missing());
      case "Unavailable":
        return Effect.fail(new CatalogUnavailable());
      case "Unanswered":
        return Effect.never;
      case "Broken":
        return Effect.die(new Error(`Nothing answered ${read}, as this test asks`));
      case "Later":
        return Effect.andThen(Effect.sleep(answer.after), settle(read, answer.answer, missing));
    }
  };

  const asked = <Name extends ReadName, E = never>(
    read: Name,
    args: ArgsOf<Name>,
    missing?: () => E,
  ): Effect.Effect<ValueOf<Name>, CatalogUnavailable | E> =>
    Effect.suspend(() => {
      calls.push({ read, args });
      return settle(read, answerOf(read, args), missing);
    });

  const client: CatalogClient = {
    HomeFeed: (args) => asked("HomeFeed", args),
    NewMusic: (args) => asked("NewMusic", args),
    GenreList: (args) => asked("GenreList", args),
    StationList: (args) => asked("StationList", args),
    CatalogSearch: (args) => asked("CatalogSearch", args),
    TrackDetail: (args) =>
      asked("TrackDetail", args, () => new TrackNotFound({ trackId: args.trackId })),
    AlbumDetail: (args) =>
      asked("AlbumDetail", args, () => new AlbumNotFound({ albumId: args.albumId })),
    ArtistDetail: (args) =>
      asked("ArtistDetail", args, () => new ArtistNotFound({ artistId: args.artistId })),
    PlaylistDetail: (args) =>
      asked("PlaylistDetail", args, () => new PlaylistNotFound({ playlistId: args.playlistId })),
    GenreDetail: (args) =>
      asked("GenreDetail", args, () => new GenreNotFound({ genreId: args.genreId })),
    StationDetail: (args) =>
      asked("StationDetail", args, () => new StationNotFound({ stationId: args.stationId })),
    // NOTE: the check declares no refusal, so a catalog's refusal is no
    // answer it can give: told one, it is as broken as a wire cut.
    CatalogCheck: (args) => asked("CatalogCheck", args).pipe(Effect.orDie),
  };

  return { layer: Layer.succeed(ListenerApi.Client, ListenerApi.Client.of(client)), calls };
};

// THE AUDIO ENGINE

/** An order the engine was given, as the player gave it. */
export type EngineOrder =
  | Readonly<{ _tag: "Start"; order: number; source: string; positionSeconds: number }>
  | Readonly<{ _tag: "Resume"; order: number }>
  | Readonly<{ _tag: "Pause"; order: number }>
  | Readonly<{ _tag: "Seek"; order: number; positionSeconds: number }>;

/** What an engine that holds nothing says: what the engine over a fresh audio element says. */
export const IDLE_REPORT: EngineReport = {
  order: 0,
  phase: "Idle",
  positionSeconds: 0,
  maybeDurationSeconds: Option.none(),
  bufferedSeconds: 0,
  isSeeking: false,
};

/** An engine that carries out nothing and says what a test tells it to, and what it was asked. */
export interface EngineFake {
  readonly layer: Layer.Layer<AudioEngine>;
  readonly engine: typeof AudioEngine.Service;
  /** Every order, in the order it was taken. */
  readonly orders: ReadonlyArray<EngineOrder>;
  /** How many times `unlock` was called. */
  readonly unlocks: () => number;
  /** How many times it was asked what it knows (`now`). */
  readonly asks: () => number;
  /** How a start or a resume ends from now on: `Sounding` until a test says otherwise. */
  readonly answerStartsWith: (outcome: StartOutcome) => void;
  /**
   * Says a report: what it was before, changed by `report`, and stamped with
   * the last order taken unless `report` says another. It is what `now`
   * answers from then on. Returns what was said.
   */
  readonly say: (report?: Partial<EngineReport>) => EngineReport;
  /** Whether anyone is listening to the reports. */
  readonly isListening: () => boolean;
}

/**
 * An engine that does nothing and remembers what it was asked, with reports a
 * test drives.
 *
 * NOTE: as the engine over an audio element (`htmlAudioEngine.ts`), each
 * order is taken the moment its Effect runs, with nothing awaited first (it
 * is what keeps the sound inside the tap); whoever starts listening hears
 * where things stand before anything else; every report and `now` carry the
 * last order taken; being asked `now` is no report; and `unlock` says
 * nothing. Unlike it, it says nothing by itself: an order taken is not
 * followed by what the element would have said, and nothing is left out as
 * having nothing new to say. A test says each report it means.
 */
export const makeEngineFake = (): EngineFake => {
  const orders: Array<EngineOrder> = [];
  const state: {
    order: number;
    report: EngineReport;
    unlocks: number;
    asks: number;
    outcome: StartOutcome;
  } = {
    order: 0,
    report: IDLE_REPORT,
    unlocks: 0,
    asks: 0,
    outcome: "Sounding",
  };
  const current = (): EngineReport => ({ ...state.report, order: state.order });
  const reports = channel<EngineReport>(current);

  const take = (order: EngineOrder): void => {
    orders.push(order);
    state.order = order.order;
  };

  const engine: typeof AudioEngine.Service = {
    start: ({ order, source, positionSeconds }) =>
      Effect.sync(() => {
        take({ _tag: "Start", order, source, positionSeconds });
        return state.outcome;
      }),
    resume: (order) =>
      Effect.sync(() => {
        take({ _tag: "Resume", order });
        return state.outcome;
      }),
    pause: (order) => Effect.sync(() => take({ _tag: "Pause", order })),
    seek: (order, positionSeconds) =>
      Effect.sync(() => take({ _tag: "Seek", order, positionSeconds })),
    reports: reports.stream,
    now: Effect.sync(() => {
      state.asks += 1;
      return current();
    }),
    unlock: () => {
      state.unlocks += 1;
    },
  };

  return {
    layer: Layer.succeed(AudioEngine, engine),
    engine,
    orders,
    unlocks: () => state.unlocks,
    asks: () => state.asks,
    answerStartsWith: (outcome) => {
      state.outcome = outcome;
    },
    say: (report = {}) => {
      const said = { ...current(), ...report };
      state.report = said;
      reports.push(said);
      return said;
    },
    isListening: () => reports.listening() > 0,
  };
};

// THE SYSTEM'S MEDIA CONTROLS, THE DOCUMENT'S GESTURES, AND WHAT THE DEVICE KEEPS

export const makeMediaSessionFake = MediaSession.makeFake;

export const makeDocumentGesturesFake = DocumentGestures.makeFake;

export const makePreferencesFake = Preferences.makeFake;

/** The history a test mounts the app over, kept in memory. It is the test's to make, so it is none of the fakes below. */
export const makeHistoryFake = HistoryMoves.makeFake;

export type HistoryFake = HistoryMoves.HistoryFake;

/** The Router over a test's history, and beside it the moves it says nothing of, as the entry provides the two. */
export const routerOver = (history: HistoryFake) =>
  Layer.mergeAll(Router.memory({ routes: AppRoute, history }), history.moves);

// ALL OF THEM

/** Every fake, and the one Layer that gives them all to the app. */
export interface Fakes {
  readonly catalog: CatalogFake;
  readonly engine: EngineFake;
  readonly mediaSession: MediaSession.MediaSessionFake;
  readonly gestures: DocumentGestures.DocumentGesturesFake;
  readonly preferences: Preferences.PreferencesFake;
  readonly layer: Layer.Layer<
    | Domain.Api.ClientKey<"ListenerApi">
    | AudioEngine
    | MediaSession.MediaSession
    | DocumentGestures.DocumentGestures
    | Preferences.Preferences
  >;
}

/** A fake of each platform service, the catalog answering as `script` says (the working catalog's answers unless told otherwise). */
export const makeFakes = (script: CatalogScript = WORKING_CATALOG): Fakes => {
  const catalog = makeCatalogFake(script);
  const engine = makeEngineFake();
  const mediaSession = makeMediaSessionFake();
  const gestures = makeDocumentGesturesFake();
  const preferences = makePreferencesFake();
  return {
    catalog,
    engine,
    mediaSession,
    gestures,
    preferences,
    layer: Layer.mergeAll(
      catalog.layer,
      engine.layer,
      mediaSession.layer,
      gestures.layer,
      preferences.layer,
    ),
  };
};

// THE CLOCK

/**
 * How long a held clock waits before it warns that time is used and never
 * moved: longer than any scene, so that one that never moves it is quiet.
 */
export const HELD_CLOCK_WARNING: Duration.Input = "1 minute";

/**
 * Runs `effect`, a mount and what a test does with it, under a `TestClock`:
 * everything on Effect's clock stands still until the test moves it with
 * `TestClock.adjust` (the 400 ms before activity shows, `PICTURE_WAIT`,
 * the 10 s a reply is given, the typing pause, the marquee's waits,
 * `SOUND_PLACE_EVERY`, staleness, `SCROLL_ENDS_AFTER`), while promises,
 * images, animation frames and timers inside Mounts go by real time.
 *
 * NOTE: spike 5h (`test/spikes/clock.test.ts`). A mounted tree runs its
 * Commands and Subscriptions with the context it was mounted in, so the clock
 * is provided around the mount and not around `adjust` alone.
 * `TestClock.layer` provides a Scheduler too, wrapping the one it is built
 * over, and BrowserHost then runs Commands on it: so it is built over the
 * app's `MicrotaskScheduler`, provided outside it, and the tree is scheduled
 * as the app's is (a Command's body in a microtask of the task that issued it,
 * spike 5c). No timer is stubbed.
 */
export const withHeldClock = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
): Effect.Effect<A, E, Exclude<R, TestClock.TestClock>> =>
  effect.pipe(
    Effect.provide(TestClock.layer({ warningDelay: HELD_CLOCK_WARNING })),
    Effect.provide(MicrotaskScheduler),
  );
