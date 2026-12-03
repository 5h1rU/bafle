import { expect, it } from "@effect/vitest";
import * as Telemetry from "alchemy/Telemetry";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as Layer from "effect/Layer";
import * as Scope from "effect/Scope";
import {
  RELAY_PATH,
  RELEASE,
  isNamed,
  leavesOutWhoAsked,
  namesTheRelease,
  relayed,
} from "../src/Telemetry/AxiomTelemetry.ts";

// The app posts its traces and logs to the Api's Worker, which sends them on to where its own
// go, with its own token. The Worker takes them only from a page of the app's own origin.

/** A post of the app's telemetry, as the browser said where it came from. */
const posted = (signal: string, site: string | undefined) =>
  HttpServerRequest.fromWeb(
    new Request(`https://bafle.test${RELAY_PATH}v1/${signal}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(site === undefined ? {} : { "sec-fetch-site": site }),
      },
      body: JSON.stringify({ resourceSpans: [] }),
    }),
  );

/** A place that takes telemetry, and notes what it was sent and as whom. */
const destination = () => {
  const taken: Array<readonly [url: string, as: string | undefined, body: string]> = [];
  const layer = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Effect.sync(() => {
        const body = request.body._tag === "Uint8Array" ? request.body.body : new Uint8Array();
        taken.push([url.href, request.headers["authorization"], new TextDecoder().decode(body)]);
        return HttpClientResponse.fromWeb(request, new Response("{}", { status: 200 }));
      }),
    ),
  );
  return { taken, layer };
};

/** The Worker's environment as a stage that sends its telemetry on has it bound. */
const sendsOn = ConfigProvider.layer(
  ConfigProvider.fromUnknown({
    OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: "https://otlp.test/v1/traces",
    OTEL_EXPORTER_OTLP_TRACES_HEADERS: "authorization=Bearer the-worker's",
  }),
);

/** The environment of a stage that sends nothing on. */
const sendsNothing = ConfigProvider.layer(ConfigProvider.fromUnknown({}));

const relay = (request: HttpServerRequest.HttpServerRequest) =>
  Effect.provideService(relayed, HttpServerRequest.HttpServerRequest, request);

it.effect("the app's traces are sent on as they came, with the Worker's token", () =>
  Effect.gen(function* () {
    const place = destination();

    const response = yield* relay(posted("traces", "same-origin")).pipe(
      Effect.provide([place.layer, sendsOn]),
    );

    expect(response.status).toBe(200);
    expect(place.taken).toEqual([
      ["https://otlp.test/v1/traces", "Bearer the-worker's", '{"resourceSpans":[]}'],
    ]);
  }),
);

it.effect("a post from another site's page, or from no page, is refused and sent nowhere", () =>
  Effect.gen(function* () {
    const place = destination();

    const responses = yield* Effect.forEach(["cross-site", "same-site", undefined], (site) =>
      relay(posted("traces", site)).pipe(Effect.provide([place.layer, sendsOn])),
    );

    expect(responses.map((response) => response.status)).toEqual([403, 403, 403]);
    expect(place.taken).toEqual([]);
  }),
);

it.effect("a stage that sends nothing on takes the post and drops it", () =>
  Effect.gen(function* () {
    const place = destination();

    const response = yield* relay(posted("traces", "same-origin")).pipe(
      Effect.provide([place.layer, sendsNothing]),
    );

    expect(response.status).toBe(200);
    expect(place.taken).toEqual([]);
  }),
);

it.effect("metrics are not taken", () =>
  Effect.gen(function* () {
    const response = yield* relay(posted("metrics", "same-origin")).pipe(
      Effect.provide([destination().layer, sendsNothing]),
    );

    expect(response.status).toBe(404);
  }),
);

// WHO ASKED

// Effect's HTTP server says of a request where it came from, the listener's IP address, and the
// Worker sends on nothing of who listens. What it sends is built for each event by Alchemy, from
// what the Worker has bound and from the layer the Worker names beside it: these build it as
// Alchemy's bridge does, and read what is posted when the event ends.

/** The Worker's environment, bound to send its traces and its logs on. */
const bound = ConfigProvider.layer(
  ConfigProvider.fromUnknown({
    OTEL_SERVICE_NAME: "bafle-api",
    OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: "https://otlp.test/v1/traces",
    OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: "https://otlp.test/v1/logs",
  }),
);

/**
 * What an event sent on as it ended, by where it was posted. The event's
 * telemetry is `beside`, over what is bound.
 */
const sentBy = (beside: Telemetry.TelemetryLayer | undefined) => {
  const place = destination();
  return Effect.gen(function* () {
    const scope = yield* Scope.make();
    const telemetry = yield* Telemetry.buildEventTelemetry(Context.empty(), scope, beside);
    yield* Effect.annotateCurrentSpan({
      "client.address": "203.0.113.7",
      "user_agent.original": "Brave",
    }).pipe(
      Effect.withSpan("http.server POST", { kind: "server" }),
      Effect.andThen(Effect.logWarning("Audius could not answer /search/full")),
      Effect.provide(telemetry),
    );
    yield* Scope.close(scope, Exit.void);
    return (path: string) =>
      place.taken.filter(([url]) => new URL(url).pathname === path).map(([, , body]) => body);
  }).pipe(Effect.provide([place.layer, bound]));
};

it.live("a request's span is sent on with nothing of who asked", () =>
  Effect.gen(function* () {
    const posted = yield* sentBy(leavesOutWhoAsked);

    const traces = posted("/v1/traces");
    expect(traces).toHaveLength(1);
    expect(traces[0]).toContain("http.server POST");
    expect(traces[0]).toContain("Brave");
    expect(traces[0]).not.toContain("client.address");
    expect(traces[0]).not.toContain("203.0.113.7");
  }),
);

it.live("what is logged is sent on once: the exporters are not made a second time", () =>
  Effect.gen(function* () {
    const posted = yield* sentBy(leavesOutWhoAsked);

    expect(posted("/v1/logs")).toHaveLength(1);
    expect(posted("/v1/logs")[0]?.split("Audius could not answer")).toHaveLength(2);
  }),
);

it.live("with what is bound alone, who asked is sent on: it is this layer that leaves it out", () =>
  Effect.gen(function* () {
    const posted = yield* sentBy(undefined);

    expect(posted("/v1/traces")).toHaveLength(1);
    expect(posted("/v1/traces")[0]).toContain("203.0.113.7");
  }),
);

// WHICH RELEASE

// Every span and every log says which release the Worker runs: the tag of its version, which
// the Worker reads off its own version metadata (`Effect.succeed` stands in for it here).

/** What the Worker names beside what is bound, as it runs the version tagged `tag`. */
const running = (tag: string) =>
  Layer.mergeAll(leavesOutWhoAsked, namesTheRelease(Effect.succeed(tag)));

it.live("every span and every log says the release the Worker runs", () =>
  Effect.gen(function* () {
    const posted = yield* sentBy(running("v0.1.0"));

    for (const signal of ["/v1/traces", "/v1/logs"]) {
      expect(posted(signal)).toHaveLength(1);
      expect(posted(signal)[0]).toContain(`"key":"${RELEASE}","value":{"stringValue":"v0.1.0"}`);
    }
    // And still nothing of who asked.
    expect(posted("/v1/traces")[0]).not.toContain("203.0.113.7");
  }),
);

it.live("a version with no release named says nothing of one", () =>
  Effect.gen(function* () {
    const posted = yield* sentBy(running(""));

    expect(posted("/v1/traces")[0]).not.toContain(RELEASE);
    expect(posted("/v1/logs")[0]).not.toContain(RELEASE);
  }),
);

// WHICH STAGES SEND

it("a stage sends only if the environment names it", () => {
  expect(isNamed("prod", "prod")).toBe(true);
  expect(isNamed("prod, staging", "staging")).toBe(true);
  expect(isNamed("prod", "production")).toBe(false);
  expect(isNamed("prod", "dev_felipejaner")).toBe(false);
  expect(isNamed("", "prod")).toBe(false);
});
