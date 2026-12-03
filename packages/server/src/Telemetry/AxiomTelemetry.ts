import * as Axiom from "@alchemy.run/axiom";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Telemetry from "alchemy/Telemetry";
import { Stage } from "alchemy/Stage";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import type * as Exit from "effect/Exit";
import { HttpServerRequest } from "effect/http/HttpServerRequest";
import * as Layer from "effect/Layer";
import * as References from "effect/References";
import * as Tracer from "effect/Tracer";

// TELEMETRY

// What the Worker traces and logs leaves it as OpenTelemetry (OTLP), and
// nothing here is written for the place it goes to but the three resources
// below: Effect's spans and logs are the instrumentation, the model's own
// among them (`Domain.read`, `Domain.external`), and Alchemy's exporter ships
// them as each event ends. Another place that takes OTLP is another layer in
// the place of `Axiom.Telemetry` (`Telemetry.layerOtlp`), and no other change.

/**
 * The stages that send their telemetry to Axiom, by name and with commas
 * between them (`AXIOM_TELEMETRY=prod` in `.env`). No stage does unless the
 * environment names it, so the stack is deployed and run with no account on
 * Axiom, as it was.
 *
 * NOTE: it names stages, and is no switch for them all, because each stage
 * that sends has two datasets of its own and Axiom's free plan has three in
 * all: a second stage's are refused ("dataset license limit exceeded"), and
 * its deploy with them. `alchemy dev` is a stage too.
 *
 * NOTE: for a stage named here, a deploy makes the datasets and the token
 * below, which needs Axiom's credentials: `AXIOM_TOKEN` in the environment of
 * whoever deploys, or the profile (`alchemy profile edit`). That token is the
 * deployer's and is never read here: a `Config` read in a Worker is bound to
 * it as a secret.
 */
export const AXIOM_TELEMETRY = Config.String("AXIOM_TELEMETRY").pipe(Config.withDefault(""));

/** Whether `stage` is one of those `named`. */
export const isNamed = (named: string, stage: string): boolean =>
  named
    .split(",")
    .map((name) => name.trim())
    .includes(stage);

/** What the Worker is called in what it sends. */
const SERVICE = "bafle-api";

// WHO ASKED

// Effect's HTTP server says of each request where it came from
// (`client.address`), which Alchemy reads off Cloudflare's own header: the
// listener's IP address. Bafle keeps nothing of who listens, so it is left
// out of what is sent. What the listener's browser calls itself
// (`user_agent.original`) is sent: it says which browser a fault is seen in,
// and by itself not who.

/** What is said of a request and never sent. */
const NEVER_SENT: ReadonlySet<string> = new Set(["client.address"]);

/**
 * The span of a request, which does all the span under it does but for
 * taking what is never sent.
 */
class RequestSpan implements Tracer.Span {
  readonly _tag = "Span";

  constructor(private readonly span: Tracer.Span) {}

  get name() {
    return this.span.name;
  }
  get spanId() {
    return this.span.spanId;
  }
  get traceId() {
    return this.span.traceId;
  }
  get parent() {
    return this.span.parent;
  }
  get annotations() {
    return this.span.annotations;
  }
  get status() {
    return this.span.status;
  }
  get attributes() {
    return this.span.attributes;
  }
  get links() {
    return this.span.links;
  }
  get sampled() {
    return this.span.sampled;
  }
  get kind() {
    return this.span.kind;
  }

  attribute(key: string, value: unknown): void {
    if (!NEVER_SENT.has(key)) this.span.attribute(key, value);
  }

  event(name: string, startTime: bigint, attributes?: Record<string, unknown>): void {
    this.span.event(name, startTime, attributes);
  }

  addLinks(links: ReadonlyArray<Tracer.SpanLink>): void {
    this.span.addLinks(links);
  }

  end(endTime: bigint, exit: Exit.Exit<unknown, unknown>): void {
    this.span.end(endTime, exit);
  }
}

/** The Tracer `under`, whose spans of a request take nothing of who asked. */
const withoutWhoAsked = (under: Tracer.Tracer): Tracer.Tracer =>
  Tracer.make({
    span: (options) => {
      const span = under.span(options);
      return options.kind === "server" ? new RequestSpan(span) : span;
    },
    context: under.context,
  });

/**
 * What an event's telemetry is built from besides what the Worker has bound:
 * the Tracer that sends, with nothing of who asked.
 *
 * NOTE: Alchemy builds this beside the layer of what is bound (`sends`, the
 * value of `Telemetry.Telemetry`), in one build, where a layer named twice is
 * built once: so this stands over the very Tracer that sends, and is the
 * Tracer the event is given, and the exporters are not made a second time.
 * `telemetry.test.ts` holds Alchemy to both.
 */
export const leavesOutWhoAsked = Layer.unwrap(
  Effect.map(Telemetry.Telemetry, (sends) =>
    Layer.provideMerge(
      Layer.effect(Tracer.Tracer, Effect.map(Effect.tracer, withoutWhoAsked)),
      sends,
    ),
  ),
);

// WHICH RELEASE

// Every span and every log the Worker sends says which release it came from,
// so that what is read in Axiom is told apart by release (`v0.1.0`, or
// `v0.1.0-3-g1a2b3c4` between two), as a version is in Cloudflare. It is the
// tag of the version Cloudflare runs (`Release.ts`), which the Worker reads
// off its own version metadata as it runs: what it says is what runs, a
// rollback included. Alchemy's exporter makes the resource of what is sent
// and has nothing for a version, so it is said on each span and each log.

/** What a span or a log calls the release it came from, as OpenTelemetry names it. */
export const RELEASE = "service.version";

/**
 * What an event's spans and logs say of the release, from `tagOf`, the tag of
 * the version the Worker runs. A version uploaded with no release named
 * (`alchemy deploy` run by itself, `alchemy dev`) has no tag, and they say
 * nothing of it.
 */
export const namesTheRelease = <R>(tagOf: Effect.Effect<string, never, R>) =>
  Layer.unwrap(
    Effect.map(tagOf, (tag) =>
      tag === ""
        ? Layer.empty
        : Layer.mergeAll(
            Layer.effect(
              References.TracerSpanAnnotations,
              Effect.map(References.TracerSpanAnnotations, (said) => ({ ...said, [RELEASE]: tag })),
            ),
            Layer.effect(
              References.CurrentLogAnnotations,
              Effect.map(References.CurrentLogAnnotations, (said) => ({ ...said, [RELEASE]: tag })),
            ),
          ),
    ),
  );

/**
 * The Worker's telemetry, sent to Axiom: a dataset for the traces and one for
 * the logs, each of the stage's own, and a token that can write to those two
 * and do nothing else, bound to the Worker as a secret. What it sends says
 * nothing of who asked, and which release it came from.
 *
 * NOTE: no metrics: they would be a dataset more (`metrics` here, of the
 * kind `otel:metrics:v1`), for numbers nothing reads yet.
 */
export const AxiomTelemetry = Layer.unwrap(
  Effect.gen(function* () {
    const stage = yield* Stage;
    if (!isNamed(yield* AXIOM_TELEMETRY, stage)) return Layer.empty;
    const version = yield* Cloudflare.Workers.VersionMetadata();
    const names = { traces: `bafle-${stage}-traces`, logs: `bafle-${stage}-logs` };
    const traces = yield* Axiom.Dataset("Traces", { name: names.traces, kind: "otel:traces:v1" });
    const logs = yield* Axiom.Dataset("Logs", { name: names.logs, kind: "otel:logs:v1" });
    const token = yield* Axiom.ApiToken("Ingest", {
      name: `bafle-${stage}-ingest`,
      description: "Bafle's Worker writes its traces and logs with it",
      datasetCapabilities: {
        [names.traces]: { ingest: ["create"] },
        [names.logs]: { ingest: ["create"] },
      },
    });
    return Layer.mergeAll(
      Axiom.Telemetry({ token, traces, logs, serviceName: SERVICE }),
      Telemetry.layer(
        Layer.mergeAll(leavesOutWhoAsked, namesTheRelease(Effect.map(version, ({ tag }) => tag))),
      ),
    );
  }),
).pipe(Layer.provide(Cloudflare.Workers.VersionMetadataBinding));

// THE APP'S TELEMETRY

/** The path the app posts its own telemetry to, on its own origin. */
export const RELAY_PATH = "/api/telemetry/";

/**
 * Whether a post comes from a page of the app's own origin, by the browser's
 * word (`Sec-Fetch-Site`), which a page cannot set or change.
 *
 * NOTE: it keeps another site's pages from writing through the relay, and
 * nothing else: what is no browser says what it likes. The relay is public,
 * as any place a browser writes to is, and the token it writes with can do
 * nothing but write to the two datasets.
 */
const isFromTheApp = Effect.map(
  HttpServerRequest,
  (request) => request.headers["sec-fetch-site"] === "same-origin",
);

/**
 * Takes the app's traces and logs and sends them on to where the Worker's
 * own go, with the Worker's token: the browser posts to its own origin and
 * never holds a token. With nowhere to send them (a stage `AXIOM_TELEMETRY`
 * does not name) a post is taken and dropped.
 */
export const relayed = Telemetry.relay({ signals: ["traces", "logs"], authorize: isFromTheApp });
