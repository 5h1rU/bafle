import * as Effect from "effect/Effect";
import type * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Tracer from "effect/Tracer";

// TIMING

// What the listener waits through is measured where a browser measures: its
// User Timing, which its own tools draw on their timeline and list in
// `performance.getEntriesByType("measure")`. Nothing is marked by hand. A
// wait is a span, Effect's own way to say that a stretch of work has a name
// and a length, and the Tracer named in `entry.ts` writes each wait down as
// it ends. Under any other Tracer, a test's among them, a wait is a span
// like any other and nothing is written. Where the spans go besides, if
// anywhere, is the Tracer's under this one (`over`, `telemetry.ts`).

const WAIT = "wait:";

/**
 * Names a stretch of a Command as one the listener waits through: `what` is
 * what they wait for. What is known of the wait when it ends is said with
 * `Effect.annotateCurrentSpan` inside it, and is written down with it.
 */
export const asWait = (what: string) => Effect.withSpan(`${WAIT}${what}`);

/** The track of a browser's timeline the waits are drawn on, where it draws tracks by name. */
const TRACK = "Bafle";

/**
 * The name a wait is written under: what was waited for, after the name of
 * the span it was part of, which is the query's the page is drawn from. So an
 * album's pictures are `AlbumDetail: pictures`.
 */
const nameOf = (span: Tracer.Span): string => {
  const what = span.name.slice(WAIT.length);
  return Option.match(span.parent, {
    onNone: () => what,
    onSome: (parent) => (parent._tag === "Span" ? `${parent.name}: ${what}` : what),
  });
};

// NOTE: `detail.devtools` is how a measure asks Chrome's Performance panel
// for a track of its own and for what to say of the entry. A browser that
// does not know it draws the measure among the others.
const detailOf = (span: Tracer.Span) => ({
  ...Object.fromEntries(span.attributes),
  devtools: {
    dataType: "track-entry",
    track: TRACK,
    properties: [...span.attributes].map(([key, value]) => [key, String(value)]),
  },
});

/**
 * A wait, which writes itself down as it ends. It is the span the Tracer
 * under this one made, and does all that one does: whatever that Tracer does
 * with a span as it ends, sending it somewhere among that, it does with a
 * wait too. It notes when it began by the browser's own clock for measures,
 * since a span's times are the wall's.
 */
class WaitSpan implements Tracer.Span {
  readonly _tag = "Span";
  // NOTE: a span is made and ended by the runtime as a Command runs, never
  // by `update` or a view: the clock is read where the work is done.
  private readonly beganAt = performance.now();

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
    this.span.attribute(key, value);
  }

  event(name: string, startTime: bigint, attributes?: Record<string, unknown>): void {
    this.span.event(name, startTime, attributes);
  }

  addLinks(links: ReadonlyArray<Tracer.SpanLink>): void {
    this.span.addLinks(links);
  }

  end(endTime: bigint, exit: Exit.Exit<unknown, unknown>): void {
    const isEnding = this.span.status._tag === "Started";
    this.span.end(endTime, exit);
    if (!isEnding) {
      return;
    }
    // NOTE: a Tracer is called from inside the runtime, where nothing can
    // fail: a browser that will not take the measure is left without it,
    // and the Command it was part of goes on.
    try {
      performance.measure(nameOf(this.span), {
        start: this.beganAt,
        end: performance.now(),
        detail: detailOf(this.span),
      });
    } catch {
      return;
    }
  }
}

const isWait = (name: string): boolean => name.startsWith(WAIT);

/**
 * The Tracer `under`, but for the waits, which are written to the browser's
 * User Timing besides. Every span is still that Tracer's own.
 */
export const over = (under: Tracer.Tracer): Tracer.Tracer =>
  Tracer.make({
    span: (options) => {
      const span = under.span(options);
      return isWait(options.name) ? new WaitSpan(span) : span;
    },
    context: under.context,
  });

/**
 * The Tracer for the life of the page: named in `entry.ts`, with the rest of
 * what Commands are given. It stands over the Tracer it finds: Effect's own,
 * which keeps a span to itself, or the one that sends the spans on
 * (`telemetry.ts`), when the entry provides that one to it.
 */
export const layer: Layer.Layer<never> = Layer.effect(
  Tracer.Tracer,
  Effect.map(Effect.tracer, over),
);
