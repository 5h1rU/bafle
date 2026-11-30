import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { pipe } from "effect/Function";
import * as Layer from "effect/Layer";
import * as OtlpExporter from "effect/observability/OtlpExporter";
import { afterEach, beforeEach, vi } from "vite-plus/test";
import * as Telemetry from "../src/telemetry.ts";
import * as Timing from "../src/timing.ts";

// What the app traces and logs is posted to its own origin, where the server sends it on
// (`telemetry.ts`). The entry names this layer under the app's Tracer, in a build only, so it is
// put together here as the entry does.

const Observed = Layer.provideMerge(Timing.layer, Telemetry.layer);

/** What was posted, by the path it was posted to. */
const posted = new Map<string, Array<string>>();

beforeEach(() => {
  posted.clear();
  performance.clearMeasures();
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const body = init?.body;
    const text = body instanceof Uint8Array ? new TextDecoder().decode(body) : String(body);
    posted.set(url.pathname, [...(posted.get(url.pathname) ?? []), text]);
    return Promise.resolve(new Response("{}", { status: 200 }));
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Sends what waits to be sent, as the layer does when the page is put away. */
const flushed = Effect.flatMap(OtlpExporter.Flusher, (flusher) => flusher.flush);

it.effect("a Command's span and the wait in it are posted to the app's own origin", () =>
  Effect.gen(function* () {
    yield* pipe(
      Effect.annotateCurrentSpan({ reply: "Succeeded" }),
      Timing.asWait("catalog"),
      Effect.withSpan("AlbumDetail"),
      Effect.andThen(flushed),
      Effect.provide(Observed),
    );

    const [traces] = posted.get("/api/telemetry/v1/traces") ?? [];
    expect(traces).toContain('"bafle-web"');
    expect(traces).toContain('"AlbumDetail"');
    expect(traces).toContain('"wait:catalog"');
    expect(performance.getEntriesByType("measure").map((measure) => measure.name)).toEqual([
      "AlbumDetail: catalog",
    ]);
  }),
);

it.effect("what is logged is posted too, with what failed", () =>
  Effect.gen(function* () {
    yield* pipe(
      Effect.logError("App/Player failed in update"),
      Effect.andThen(flushed),
      Effect.provide(Observed),
    );

    const [logs] = posted.get("/api/telemetry/v1/logs") ?? [];
    expect(logs).toContain("App/Player failed in update");
  }),
);

it.effect("what is sent asks for no trace of itself", () =>
  Effect.gen(function* () {
    yield* pipe(
      Effect.void,
      Effect.withSpan("AlbumDetail"),
      Effect.andThen(flushed),
      Effect.andThen(flushed),
      Effect.provide(Observed),
    );

    expect(posted.get("/api/telemetry/v1/traces")).toHaveLength(1);
  }),
);
