import type * as Domain from "@alchemy.run/domain";
import { AlbumNotFound } from "@bafle/domain/Catalog/AlbumNotFound.rejection";
import { ArtistNotFound } from "@bafle/domain/Catalog/ArtistNotFound.rejection";
import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import { GenreNotFound } from "@bafle/domain/Catalog/GenreNotFound.rejection";
import { PlaylistNotFound } from "@bafle/domain/Catalog/PlaylistNotFound.rejection";
import { StationNotFound } from "@bafle/domain/Catalog/StationNotFound.rejection";
import { TrackNotFound } from "@bafle/domain/Catalog/TrackNotFound.rejection";
import type { ListenerApi } from "@bafle/domain/ListenerApi.api";
import * as Cause from "effect/Cause";
import type * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import type * as RpcClientError from "effect/rpc/RpcClientError";
import * as Schema from "effect/Schema";
import { type CatalogError, Unreachable } from "../catalog/CatalogError.ts";

// The one way the Effect UI app asks the catalog: a call of the Api's client
// (`ListenerApi.Client`), told apart as Alchemy's Foldkit bridge tells it
// (`classifyQueryFailure` in `@alchemy.run/domain/src/Foldkit.ts`) and then
// as the Foldkit app settles it (`toLoadError` and `to*Outcome` in
// `src/catalog.ts`), with the same wait for a reply (`asking` in
// `src/command.ts`). Each query in this folder is one such call.
//
// NOTE: written by hand until Alchemy ships an Effect UI connector for
// `@alchemy.run/domain`, which replaces it (`EFFECT_UI_MIGRATION.md`, "Why
// and where").

/**
 * How long a read may go unanswered before it counts as failed (navigation
 * rule 3).
 *
 * NOTE: the Foldkit app's own (`REPLY_TIMEOUT` in `src/catalog.ts`), written
 * again: that module is the Foldkit bridge's, which the Effect UI app does
 * not import.
 */
export const REPLY_TIMEOUT = Duration.seconds(10);

/** The Api's client, the service every query of the catalog captures. */
export type CatalogClient = Context.Service.Shape<typeof ListenerApi.Client>;

/** What a call of the client can fail with that the catalog itself declares: every read's refusals. */
type DeclaredRefusal = {
  readonly [Name in keyof CatalogClient]: Exclude<
    Effect.Error<ReturnType<CatalogClient[Name]>>,
    RpcClientError.RpcClientError
  >;
}[keyof CatalogClient];

/** That the catalog has no such thing: each detail read's own refusal, which it answers with `Option.none()`. */
const Missing = Schema.Union([
  TrackNotFound,
  AlbumNotFound,
  ArtistNotFound,
  PlaylistNotFound,
  GenreNotFound,
  StationNotFound,
]);

/**
 * Every refusal a read declares is the catalog's own (`CatalogUnavailable`)
 * or a missing thing: one the Api adds stops compiling here, as it does in
 * the Foldkit app's `toLoadError`.
 */
const _everyRefusalIsKnown = (refusal: DeclaredRefusal): CatalogUnavailable | typeof Missing.Type =>
  refusal;

/** Whether `read` declares `error` among its rejections, as the bridge tells a `Rejected` failure. */
const declares = (read: Domain.Query.Any, error: unknown): boolean =>
  (read.definition.rejects ?? []).some((rejection) => Schema.is(rejection)(error));

/** What a failed call said: the catalog's refusal, that the thing is missing, or nothing the app can tell apart. */
type Told = CatalogError | "Missing";

/**
 * What a call that failed or died told. A defect, from the client or from
 * the code that called it, tells nothing: the bridge calls it `Unknown`. So
 * does an error the read does not declare (the bridge's `Denied`,
 * `TimedOut` and `Unknown`), a transport error among them, which the Foldkit
 * app settles as `Unreachable` all three.
 */
const toldBy = (read: Domain.Query.Any, cause: Cause.Cause<unknown>): Told => {
  if (Cause.hasDies(cause)) return new Unreachable();
  const error = Option.getOrUndefined(Cause.findErrorOption(cause));
  if (!declares(read, error)) return new Unreachable();
  if (Schema.is(CatalogUnavailable)(error)) return error;
  if (Schema.is(Missing)(error)) return "Missing";
  return new Unreachable();
};

/**
 * A call of the client, settled: its reply, or what it told (`settle`). An
 * interruption is no answer and is left alone, so the query cache reverts
 * the entry and stores nothing (`@effect/ui/src/Query.ts:5800-5808`), as the
 * bridge sends no Message for it.
 *
 * NOTE: a cause with neither a failure nor a defect holds interruptions only;
 * it is raised again as an interruption of this fiber, which is all the
 * cache reads of it.
 *
 * NOTE: `Effect.suspend`, so that a client that throws as it is called is a
 * defect of the read, as it is in the bridge's `Effect.fn`, and not of the
 * code that asks: a defect that escapes a fetcher fails the component that
 * watches it (`Query.ts:5744-5767`).
 *
 * The reply is given up on after `REPLY_TIMEOUT`, as `Unreachable`: a
 * failure, and not an interruption, which the cache would take for no answer
 * at all and leave the page waiting (`EFFECT_UI_MIGRATION.md`, "Other
 * answers"). The call is interrupted when the time runs out.
 *
 * NOTE: the wait is the call's, not the intention's. The cache makes one
 * call for an entry, and a `get` that finds it on the way joins it
 * (`Query.ts:5676`); a `get` given up on leaves it running for the cache
 * (`leave`, `Query.ts:5958-5966`). So a page asked again while an earlier,
 * abandoned call for it is still unanswered, or a section chosen while it
 * is asked ahead, fails when that call's `REPLY_TIMEOUT` runs out, sooner
 * than ten seconds after the tap. The Foldkit app sends every intention a
 * request of its own, with a wait of its own (`asking` in `src/command.ts`),
 * so the tap's ten seconds are `OpenPage`'s to keep (step 11,
 * `EFFECT_UI_MIGRATION.md`, "Other answers"); this fetcher only makes sure
 * no call waits longer. `protocol.test.ts` pins what the cache does.
 */
const asking = <A, B>(
  read: Domain.Query.Any,
  call: () => Effect.Effect<A, unknown>,
  settle: (told: Told) => Effect.Effect<B, CatalogError>,
): Effect.Effect<A | B, CatalogError> =>
  Effect.suspend(call).pipe(
    Effect.catchCause((cause) =>
      Cause.hasFails(cause) || Cause.hasDies(cause)
        ? settle(toldBy(read, cause))
        : Effect.interrupt,
    ),
    Effect.timeoutOrElse({
      duration: REPLY_TIMEOUT,
      orElse: () => Effect.fail(new Unreachable({ outOfTime: true })),
    }),
  );

/**
 * A read of a list (Home, New, Genres, Radio, Search): its reply, or the
 * `CatalogError` it failed with.
 *
 * NOTE: no list read declares a missing thing, and none can be told one
 * (`declares`): were a list read to declare one, it would fail
 * `Unreachable` here, since a list has no absence to answer with.
 */
export const askingList = <A>(
  read: Domain.Query.Any,
  call: () => Effect.Effect<A, unknown>,
): Effect.Effect<A, CatalogError> =>
  asking(read, call, (told) => Effect.fail(told === "Missing" ? new Unreachable() : told));

/**
 * A read of one thing (a track, an album, an artist, a playlist, a genre, a
 * station): the thing, `Option.none()` when the catalog does not have it,
 * or the `CatalogError` it failed with. That the thing is missing is a final
 * answer, held as any other (`to*Outcome` in `src/catalog.ts`).
 */
export const askingDetail = <A>(
  read: Domain.Query.Any,
  call: () => Effect.Effect<A, unknown>,
): Effect.Effect<Option.Option<A>, CatalogError> =>
  asking(
    read,
    () => Effect.map(call(), Option.some),
    (told): Effect.Effect<Option.Option<A>, CatalogError> =>
      told === "Missing" ? Effect.succeed(Option.none()) : Effect.fail(told),
  );
