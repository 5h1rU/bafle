import { Head } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { CRASH_TITLE, Crash } from "./components/Crash.ts";

/** The page that says the app stopped, as a root of its own: it needs nothing of what could not start. */
const Stopped = Html.component({
  name: "Stopped",
  props: Schema.Struct({}),
  model: Schema.Struct({}),
  message: Schema.Never,
  restore: false,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  head: () => [Head.title(CRASH_TITLE)],
  view: (h) => Crash(h),
});

/**
 * Shows, in `root` and for good, that the app could not start at all.
 *
 * NOTE: the mount's `fallback` covers a shell that fails once mounted; the
 * Router and `Router.props` are built before the mount, and a failure there
 * would otherwise leave the mark the page opened with standing for good
 * (`#splash` in index.html), with nothing logged.
 */
export const showFailedLaunch = (
  root: HTMLElement,
  cause: Cause.Cause<unknown>,
): Effect.Effect<never> =>
  Effect.sync(() => console.error(Cause.pretty(cause))).pipe(
    Effect.andThen(BrowserHost.mountEffect(Stopped, {}, root)),
    Effect.andThen(Effect.never),
    Effect.scoped,
  );
