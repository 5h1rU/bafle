import { Router } from "@effect/ui";
import { BrowserHost, BrowserRouter } from "@effect/ui/html";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Scheduler from "effect/Scheduler";
import { App } from "./App.ts";
import { AppRoute, tidiedAddress } from "./routes.ts";

// The browser entry of the Effect UI app, served by `index-ui.html`. It
// mounts the shell and provides the platform's Layers, and defines nothing
// of the app.
//
// NOTE: no catalog yet. The plan's step 6 adds the catalog's queries
// (`queries/`, `CatalogQueries`), and with them `FetchHttpClient` and the
// `CatalogConnection` the Foldkit entry builds (`src/entry.ts`).
//
// NOTE: no Tracer yet. The waits a page is held for are measured from the
// shell's `OpenPage` (step 11), and the Tracer that writes them to the
// browser's User Timing (`timing.ts`) is named here then.
//
// NOTE: no service worker yet. The installed app's shell is the Foldkit
// app's until the switch (step 19), which registers `/sw.js` here with the
// new entry's files in its list.

/**
 * The scheduler Commands and Subscriptions run on: a microtask of the task
 * that issued them.
 *
 * NOTE: an ordinary Command yields before its body runs
 * (`@effect/ui/src/internal/fork.ts:39-51`), and `BrowserHost`'s own
 * `HtmlScheduler` runs it in a new task (`html/HtmlScheduler.ts:202-239`),
 * out of the tap that issued it, where a phone refuses sound (playback rule
 * 5). `BrowserHost` takes the caller's Scheduler when there is one in the
 * mount's context (`html/BrowserHost.ts:611-617`, a raw lookup), so this one,
 * provided around the mount, runs the body in a microtask of the tap's own
 * task (`EFFECT_UI_MIGRATION.md`, answer 4).
 */
const MicrotaskScheduler = Layer.succeed(
  Scheduler.Scheduler,
  new Scheduler.MixedScheduler("async", (run) => {
    let pending = true;
    queueMicrotask(() => {
      if (pending) run();
    });
    return () => {
      pending = false;
    };
  }),
);

/**
 * The Router over `window.history`.
 *
 * NOTE: the shell moves the scroll and the focus itself and says nothing on
 * a change of page (navigation rules 9 and 11). Left on, the Router would
 * restore the window's scroll, move the focus and announce the page's `h1`
 * as each navigation settles (`html/BrowserRouter.ts:319-362`).
 */
const AppRouter = BrowserRouter.layer({
  routes: AppRoute,
  scroll: false,
  focus: false,
  announce: false,
});

/**
 * The address the Router starts on, with its escapes that do not decode
 * written so that they do (`tidiedAddress` in `routes.ts`, which says why).
 */
const tidyAddress = (): void => {
  const given = `${location.pathname}${location.search}`;
  const tidied = tidiedAddress(given);
  if (tidied !== given) history.replaceState(history.state, "", `${tidied}${location.hash}`);
};

/**
 * What stands in `root` when the app could not start at all.
 *
 * NOTE: `fallback` covers a shell that fails once mounted; the Router and
 * `Router.props` are built before the mount, and a failure there would
 * otherwise leave a blank page with nothing logged.
 */
const showFailedLaunch = (root: HTMLElement, cause: Cause.Cause<unknown>): void => {
  console.error(Cause.pretty(cause));
  const main = document.createElement("main");
  main.dataset["place"] = "Crash";
  main.setAttribute("role", "alert");
  const heading = document.createElement("h1");
  heading.textContent = "Bafle stopped.";
  const line = document.createElement("p");
  line.textContent = "Reload the app to keep listening.";
  main.append(heading, line);
  root.replaceChildren(main);
};

const root = document.getElementById("root");

if (root !== null) {
  tidyAddress();

  const Main = BrowserHost.mount(App, Router.props(AppRoute), root, {
    // NOTE: shown in the shell's place when the shell itself fails. The
    // Foldkit app's crash page (`view/crash.ts`) is ported with the leaf views
    // (step 9).
    fallback: (_failure, h) =>
      h.main
        .attr("data-place", "Crash")
        .attr("role", "alert")
        .children(h.h1("Bafle stopped."), h.p("Reload the app to keep listening.")),
  }).pipe(Layer.provide([AppRouter, MicrotaskScheduler]));

  Layer.launch(Main).pipe(
    Effect.catchCause((cause) => Effect.sync(() => showFailedLaunch(root, cause))),
    Effect.runFork,
  );
}
