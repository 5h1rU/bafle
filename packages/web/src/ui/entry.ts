import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Renderer, Router } from "@effect/ui";
import { BrowserHost, BrowserRouter } from "@effect/ui/html";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as HtmlAudioEngine from "../player/htmlAudioEngine.ts";
import * as Timing from "../timing.ts";
import { SHOWN_BY_BROWSER_ATTRIBUTE } from "../view/shownByBrowser.ts";
import { App } from "./App.ts";
import { CrashFallback } from "./components/Crash.ts";
import { MicrotaskScheduler } from "./scheduler.ts";
import { AppRoute, tidiedAddress } from "./routes.ts";
import * as DocumentGestures from "./services/DocumentGestures.ts";
import * as MediaSession from "./services/MediaSession.ts";
import { makeViewTransition } from "./viewTransitions.ts";

// The browser entry of the Effect UI app, served by `index-ui.html`. It
// mounts the shell and provides the platform's Layers, and defines nothing
// of the app.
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
 * What the app's Commands, Mounts and Subscriptions are given for the life
 * of the page: the catalog's client, the one audio element (playback rule
 * 4), the system's controls for a player, the document's gestures, and the
 * Tracer that writes what the listener waits through to the browser's User
 * Timing (`timing.ts`).
 */
const resources = Layer.mergeAll(
  CatalogConnection,
  HtmlAudioEngine.layer,
  MediaSession.layer,
  DocumentGestures.layer,
  Timing.layer,
);

// A MOVE THE BROWSER DREW ITSELF

// NOTE: a move through the history that the browser drew itself says so on
// its `popstate`, which reaches the page before the Router is told. It is
// noted here, at the edge, and said on the document for as long as the app
// takes to draw the page the browser has already shown
// (`view/shownByBrowser.ts`). How long that is cannot be told by a clock:
// after a swipe from the screen's edge Safari keeps the page from drawing
// for a third of a second or so. So it holds until the app draws the change
// of page that answers this move (`LetGoOfBrowserDrawing` in `App.ts`). A
// drawing that never comes lets go by itself.
const LETS_GO_AFTER_MS = 2000;

/** Says on the document that the browser drew a move itself, until the app lets go or its time runs out. */
const holdWhatBrowserDrew = (): void => {
  const timers = { lettingGo: 0 };
  const letGo = (): void => {
    window.clearTimeout(timers.lettingGo);
    document.documentElement.removeAttribute(SHOWN_BY_BROWSER_ATTRIBUTE);
  };
  window.addEventListener(
    "popstate",
    (event) => {
      if (event.hasUAVisualTransition) {
        document.documentElement.setAttribute(SHOWN_BY_BROWSER_ATTRIBUTE, "");
        window.clearTimeout(timers.lettingGo);
        timers.lettingGo = window.setTimeout(letGo, LETS_GO_AFTER_MS);
      }
    },
    { capture: true },
  );
};

// THE HOST

/**
 * The browser's host, with the shell's own hook for view transitions, and
 * every document service the browser's host provides beside it
 * (`BrowserHost.layer`): the shell's Subscriptions read the media queries,
 * the connectivity and the document's events from them.
 */
const ShellHost = Layer.provideMerge(
  Layer.effect(
    Renderer.Renderer,
    Effect.map(Renderer.Renderer, ({ host }) => ({
      host: { ...host, viewTransition: makeViewTransition() },
    })),
  ),
  BrowserHost.layer(),
);

// THE MOUNT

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
  holdWhatBrowserDrew();

  // NOTE: mounted with `Renderer.mount` on the host above, which leaves out
  // what `BrowserHost.mount` adds round its own: the default Scheduler (the
  // app provides its own, `MicrotaskScheduler`), hot reload and the devtools.
  const Main = Layer.effectDiscard(
    Renderer.mount(App, Router.props(AppRoute), root, {
      // NOTE: shown in the shell's place when the shell itself fails: the
      // page that says the app stopped, as the Foldkit app's
      // (`view/crash.ts`).
      fallback: (_failure, h) => CrashFallback(h),
    }),
  ).pipe(Layer.provide([ShellHost, AppRouter, MicrotaskScheduler, resources]));

  Layer.launch(Main).pipe(
    Effect.catchCause((cause) => Effect.sync(() => showFailedLaunch(root, cause))),
    Effect.runFork,
  );
}
