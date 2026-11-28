import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Router } from "@effect/ui";
import { BrowserHost, BrowserRouter } from "@effect/ui/html";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import { App } from "./App.ts";
import { MicrotaskScheduler } from "./scheduler.ts";
import { AppRoute, tidiedAddress } from "./routes.ts";

// The browser entry of the Effect UI app, served by `index-ui.html`. It
// mounts the shell and provides the platform's Layers, and defines nothing
// of the app.
//
// NOTE: no Tracer yet. The waits a page is held for are measured from the
// shell's `OpenPage` (step 11), and the Tracer that writes them to the
// browser's User Timing (`timing.ts`) is named here then.
//
// NOTE: no service worker yet. The installed app's shell is the Foldkit
// app's until the switch (step 19), which registers `/sw.js` here with the
// new entry's files in its list.

/**
 * The Api client for the life of the app, over plain HTTP on the app's own
 * origin, as the Foldkit entry builds it (`src/entry.ts`). The app only asks
 * queries: one request, one answer. The WebSocket protocol exists for live
 * reads (`watch`, `events`), and Bafle has none.
 *
 * NOTE: deployed, the app Worker answers `/api` on that origin
 * (`src/worker.ts`). Under `pnpm dev:ui` Vite does not: it sends `/api` on
 * to the app Worker of `pnpm dev`, which has to be running
 * (`vite.ui.config.ts`).
 *
 * NOTE: a platform Layer, so the entry provides it; the queries that call it
 * (`CatalogQueries` in `queries/catalogLayer.ts`) are a domain Layer, which
 * the component that owns them provides (`@effect/ui/AGENTS.md`,
 * "Organizing an app"). No headers are set on a call, as none are in the
 * Foldkit app, which provides no `CommandHeaders`.
 */
const CatalogConnection = ListenerApi.layerClientHttp(`${location.origin}/api`).pipe(
  Layer.provide(FetchHttpClient.layer),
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
  }).pipe(Layer.provide([AppRouter, MicrotaskScheduler, CatalogConnection]));

  Layer.launch(Main).pipe(
    Effect.catchCause((cause) => Effect.sync(() => showFailedLaunch(root, cause))),
    Effect.runFork,
  );
}
