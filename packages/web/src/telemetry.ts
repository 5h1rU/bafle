import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as OtlpExporter from "effect/observability/OtlpExporter";
import * as OtlpLogger from "effect/observability/OtlpLogger";
import * as OtlpSerialization from "effect/observability/OtlpSerialization";
import * as OtlpTracer from "effect/observability/OtlpTracer";

// TELEMETRY

// What the app traces and logs leaves it as OpenTelemetry (OTLP). Nothing is
// marked for it by hand: Effect UI gives every run of a Command and every
// fetch of a Query a span, the waits are spans of the app's own
// (`timing.ts`), a call to the Api carries its trace to the server, which
// goes on with it, and what fails is logged by Effect UI as it happens. This
// names where all of that is sent, and adds the two things nothing in the
// runtime sees: an error no Effect caught, and the page being put away.

/**
 * Where the app posts its telemetry: its own origin, where the Api's Worker
 * sends it on with a token the browser never holds (`relayed` in the
 * server's `Telemetry/AxiomTelemetry.ts`, which names this path too).
 */
const RELAY = `${location.origin}/api/telemetry`;

/**
 * What the app is called in what it sends, and the release it was built from
 * (`vite.config.ts`), which a build with no release named leaves out. A page
 * can run a release older than the server's, kept by the service worker, and
 * says its own.
 */
const resource = {
  serviceName: "bafle-web",
  ...(import.meta.env.BAFLE_RELEASE === ""
    ? {}
    : { serviceVersion: import.meta.env.BAFLE_RELEASE }),
};

/**
 * The Tracer and the Logger that send on what they are given, a batch every
 * few seconds, as JSON. The Logger stands beside Effect's own, so what is
 * logged is still written to the console.
 */
const Exported = Layer.mergeAll(
  OtlpTracer.layer({ url: `${RELAY}/v1/traces`, resource }),
  OtlpLogger.layer({ url: `${RELAY}/v1/logs`, resource }),
).pipe(Layer.provide([OtlpSerialization.layerJson, FetchHttpClient.layer]));

/**
 * Logs what no Effect caught: an error thrown in a listener or a timer, and a
 * promise refused with nobody to hear it. The browser has written both to its
 * console already; logged here they are sent on as well.
 */
const LogsUncaught = Layer.effectDiscard(
  Effect.gen(function* () {
    const run = Effect.runForkWith(yield* Effect.context<never>());
    const onError = (event: ErrorEvent): void => {
      run(Effect.logError("Uncaught error", Cause.die(event.error ?? event.message)));
    };
    const onRejection = (event: PromiseRejectionEvent): void => {
      run(Effect.logError("Unhandled rejection", Cause.die(event.reason)));
    };
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        window.addEventListener("error", onError);
        window.addEventListener("unhandledrejection", onRejection);
      }),
      () =>
        Effect.sync(() => {
          window.removeEventListener("error", onError);
          window.removeEventListener("unhandledrejection", onRejection);
        }),
    );
  }),
);

/**
 * Sends what is still waiting when the page is put away: a tab left, an app
 * sent to the back of a phone. A batch is otherwise sent every few seconds,
 * and a page put away may never be shown again.
 */
const SendsWhenHidden = Layer.effectDiscard(
  Effect.gen(function* () {
    const flusher = yield* OtlpExporter.Flusher;
    const run = Effect.runForkWith(yield* Effect.context<never>());
    const onVisibility = (): void => {
      if (document.visibilityState === "hidden") run(flusher.flush);
    };
    yield* Effect.acquireRelease(
      Effect.sync(() => document.addEventListener("visibilitychange", onVisibility)),
      () => Effect.sync(() => document.removeEventListener("visibilitychange", onVisibility)),
    );
  }),
);

/**
 * The app's telemetry, for the life of the page: the Tracer and the Logger
 * that send on, and what is logged and sent that they would not see.
 *
 * NOTE: named in `entry.ts`, in a build only. The Tracer of `timing.ts`
 * stands over this one, so a wait is sent as any span is and written to the
 * browser's User Timing besides.
 */
export const layer = Layer.provideMerge(Layer.mergeAll(LogsUncaught, SendsWhenHidden), Exported);
