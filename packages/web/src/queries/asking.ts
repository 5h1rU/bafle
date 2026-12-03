import type { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import type { ListenerApi } from "@bafle/domain/ListenerApi.api";
import * as Cause from "effect/Cause";
import type * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import type * as RpcClientError from "effect/rpc/RpcClientError";
import { type CatalogError, Unreachable } from "../catalog/CatalogError.ts";

// The one way the app asks the catalog: a call of the Api's client
// (`ListenerApi.Client`), settled as the app needs it, with a limit on the
// wait for a reply. Each query in this folder is one such call.
//
// Each query handles its own read's rejection by its tag before it asks here:
// a detail read answers its `…NotFound` with `Option.none()` (`Effect.catchTag`),
// since that the catalog has no such thing is a final answer (navigation rule
// 7). What is left is the catalog's own refusal, `CatalogUnavailable`, which
// is kept as it crossed the wire, and the client's own error, which is
// `Unreachable`. A rejection the Api adds to a read stops its query compiling,
// since `asking` takes no other error.
//
// NOTE: written by hand over the Api's client. Alchemy's adapter for Effect UI
// (`@alchemy.run/domain/EffectUI`, from 2.0.0-beta.88) answers a missing thing
// with a failure, which the query cache does not keep
// (`EFFECT_UI_MIGRATION.md`, "When Alchemy is upgraded").

/**
 * How long a read may go unanswered before it counts as failed (navigation
 * rule 3).
 */
export const REPLY_TIMEOUT = Duration.seconds(10);

/** The Api's client, the service every query of the catalog captures. */
export type CatalogClient = Context.Service.Shape<typeof ListenerApi.Client>;

/** What a call may still fail with once its query has answered what is missing. */
type CallError = CatalogUnavailable | RpcClientError.RpcClientError;

/**
 * A call of the client, settled: its reply, the catalog's refusal, or
 * `Unreachable` for anything else on the way. An interruption is no answer
 * and is left alone, so the query cache reverts the entry and stores nothing
 * (`effect/src/ui/Query.ts:5913-5921`).
 *
 * A defect, from the client or from the code that called it, is settled as
 * `Unreachable` too, at this boundary only: a defect that escapes a fetcher
 * fails the component that watches it (`Query.ts:5852-5875`). It is logged
 * first, with its cause, so that a bug is read as a bug in the telemetry and
 * not as a cut wire.
 *
 * NOTE: `Effect.suspend`, so that a client that throws as it is called is a
 * defect of the read, and not of the code that asks.
 *
 * The reply is given up on after `REPLY_TIMEOUT`, as `Unreachable`: a
 * failure, and not an interruption, which the cache would take for no answer
 * at all and leave the page waiting (`EFFECT_UI_MIGRATION.md`, "Other
 * answers"). The call is interrupted when the time runs out.
 *
 * NOTE: the wait is the call's, not the intention's. The cache makes one call
 * for an entry, and a `get` that finds it on the way joins it
 * (`Query.ts:5782`); a `get` given up on leaves it running for the cache
 * (`leave`, `Query.ts:6071-6079`). So a page asked again while an earlier,
 * abandoned call for it is still unanswered, or a section chosen while it is
 * asked ahead, fails when that call's `REPLY_TIMEOUT` runs out, sooner than
 * ten seconds after the tap. The tap's ten seconds are `OpenPage`'s to keep
 * (step 11, `EFFECT_UI_MIGRATION.md`, "Other answers"); this fetcher only
 * makes sure no call waits longer. `protocol.test.ts` pins what the cache
 * does.
 */
export const asking = <A>(
  call: () => Effect.Effect<A, CallError>,
): Effect.Effect<A, CatalogError> =>
  Effect.suspend(call).pipe(
    Effect.catchTag("RpcClientError", () => Effect.fail(new Unreachable())),
    Effect.catchDefect((defect) =>
      Effect.logError("A read of the catalog died", Cause.die(defect)).pipe(
        Effect.andThen(Effect.fail(new Unreachable())),
      ),
    ),
    Effect.timeoutOrElse({
      duration: REPLY_TIMEOUT,
      orElse: () => Effect.fail(new Unreachable({ outOfTime: true })),
    }),
  );
