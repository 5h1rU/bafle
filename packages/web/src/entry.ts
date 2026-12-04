import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Renderer, Router } from "effect/ui";
import { BrowserHost, BrowserRouter } from "effect/ui/html";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as HtmlAudioEngine from "./player/htmlAudioEngine.ts";
import * as Telemetry from "./telemetry.ts";
import * as Timing from "./timing.ts";
import { holdWhatBrowserDrew } from "./view/shownByBrowser.ts";
import { App } from "./App.ts";
import { CrashFallback } from "./components/Crash.ts";
import { showFailedLaunch } from "./failedLaunch.ts";
import { AppRoute, tidiedAddress } from "./routes.ts";
import { MicrotaskScheduler } from "./scheduler.ts";
import * as DocumentGestures from "./services/DocumentGestures.ts";
import * as HistoryMoves from "./services/HistoryMoves.ts";
import * as MediaSession from "./services/MediaSession.ts";
import * as NavigationHistory from "./services/NavigationHistory.ts";
import * as Preferences from "./services/Preferences.ts";
import { paintTheme } from "./theme/themes.ts";
import { makeViewTransition } from "./viewTransitions.ts";
import { sayLanguage } from "./words/languages.ts";

// The browser entry of the app, named by `index.html`. It mounts the shell,
// provides the platform's Layers and registers the service worker, and defines
// nothing of the app.

/**
 * The Api client for the life of the app, over plain HTTP on the app's own
 * origin. The app only asks queries: one request, one answer. The WebSocket
 * protocol exists for live reads (`watch`, `events`), and Bafle has none.
 *
 * NOTE: deployed, the app Worker answers `/api` on that origin
 * (`src/worker.ts`), and so it does under `pnpm dev`.
 *
 * NOTE: a platform Layer, so the entry provides it; the queries that call it
 * (`CatalogQueries` in `queries/catalogLayer.ts`) are a domain Layer, which
 * the component that owns them provides
 * (`effect/ai-docs/src/90_ui/02_composition/LLMS.md`, "Organizing an Effect
 * UI app"). No headers are set on a call.
 */
const CatalogConnection = ListenerApi.layerClientHttp(`${location.origin}/api`).pipe(
  Layer.provide(FetchHttpClient.layer),
);

/**
 * The Router, and beside it where each move through the history it is over
 * lands (`services/HistoryMoves.ts`). In a browser that has the Navigation
 * API the history is that one's (`services/NavigationHistory.ts`); in any
 * other, `window.history`, under the BrowserRouter.
 *
 * NOTE: the shell moves the scroll and the focus itself and says nothing on
 * a change of page (navigation rules 9 and 11). Left on, the BrowserRouter
 * would restore the window's scroll, move the focus and announce the page's
 * `h1` as each navigation settles (`html/BrowserRouter.ts:330-379`).
 */
const AppRouter = NavigationHistory.isSupported()
  ? NavigationHistory.layer
  : Layer.provideMerge(
      HistoryMoves.layer,
      BrowserRouter.layer({
        routes: AppRoute,
        scroll: false,
        focus: false,
        announce: false,
      }),
    );

/**
 * The Tracer that writes what the listener waits through to the browser's
 * User Timing (`timing.ts`), and under it, in a build, the Tracer and the
 * Logger that send what the app traces and logs on to the server
 * (`telemetry.ts`).
 *
 * NOTE: in a build only, as the service worker is: while the app is worked
 * on, what it does is read in Effect UI's devtools, and nothing is sent.
 */
const Observed = import.meta.env.PROD
  ? Layer.provideMerge(Timing.layer, Telemetry.layer)
  : Timing.layer;

/**
 * What the app's Commands, Mounts and Subscriptions are given for the life
 * of the page: the catalog's client, the one audio element (playback rule
 * 4), the system's controls for a player, the document's gestures, what the
 * listener chose in Settings, as their device keeps it, and the Tracer and
 * what stands under it (`Observed`).
 */
const resources = Layer.mergeAll(
  CatalogConnection,
  HtmlAudioEngine.layer,
  MediaSession.layer,
  DocumentGestures.layer,
  Preferences.layer,
  Observed,
);

// THE DEVTOOLS

/**
 * Effect UI's devtools, while the app is worked on (`vp dev`) and in no
 * build: the app's message log, shown in a panel over a corner of the page,
 * and sent to the server the Vite plugin runs, which an agent reads over MCP
 * (`vite.config.ts`).
 *
 * NOTE: imported only here and only then, so a build has none of it: the
 * build stays one script ("How it looks and installs", 8).
 *
 * NOTE: the shell is mounted with `Renderer.mount`, for the host's hook, and
 * only a root `BrowserHost.mount` made is handed to the devtools to control
 * (`BrowserHost.Controllables`). So the panel and the server have what the
 * log tells, the timeline, the instances, each Model and what changed in it,
 * and what a Command came of, and have none of what needs the root: Pick,
 * Time travel, a message sent to an instance, and the instance an element
 * was drawn by.
 */
const DevLog = import.meta.env.DEV
  ? Layer.unwrap(
      Effect.map(
        Effect.promise(() => import("@effect/ui-devtools")),
        ({ DevTools }) => DevTools.layer({ position: "TopRight" }),
      ),
    )
  : Layer.empty;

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
  if (tidied === given) return;
  // NOTE: an entry written the old way loses the state the Navigation API
  // keeps in it, which is the Router's when the history is that one's
  // (`services/NavigationHistory.ts`): it is put back.
  const kept = NavigationHistory.isSupported() ? navigation.currentEntry?.getState() : undefined;
  history.replaceState(history.state, "", `${tidied}${location.hash}`);
  if (kept !== undefined) navigation.updateCurrentEntry({ state: kept });
};

/**
 * What the shell starts from: the entry the browser is at, and the language
 * and the theme the listener chose another day, which the document is told
 * of here, before the shell draws anything in them.
 *
 * NOTE: the page has said the theme already, before its first paint
 * (index.html). It is said again from what the app itself read, so the two
 * cannot differ: a name the page took from the storage that no theme has
 * gives way to the mark's.
 */
const shellProps = Effect.gen(function* () {
  const { route } = yield* Router.props(AppRoute);
  const moves = yield* HistoryMoves.HistoryMoves;
  const initialPosition = yield* moves.position;
  const { behind, ahead } = yield* moves.around;
  const { language, theme } = yield* Effect.flatMap(
    Preferences.Preferences,
    ({ preferred }) => preferred,
  );
  sayLanguage(language);
  paintTheme(theme);
  return {
    route,
    initialPosition,
    initialTrail: behind,
    initialAhead: ahead,
    initialLanguage: language,
    initialTheme: theme,
  };
});

const root = document.getElementById("root");

if (root !== null) {
  tidyAddress();
  holdWhatBrowserDrew();

  // NOTE: mounted with `Renderer.mount` on the host above, which leaves out
  // what `BrowserHost.mount` adds round its own: the default Scheduler (the
  // app provides its own, `MicrotaskScheduler`), hot reload and what the
  // devtools do to a root (`DevLog`).
  const Main = Layer.effectDiscard(
    Renderer.mount(App, shellProps, root, {
      // NOTE: shown in the shell's place when the shell itself fails: the page
      // that says the app stopped (`components/Crash.ts`).
      fallback: (_failure, h) => CrashFallback(h),
    }),
  ).pipe(Layer.provide([ShellHost, AppRouter, MicrotaskScheduler, resources, DevLog]));

  Layer.launch(Main).pipe(
    Effect.catchCause((cause) => showFailedLaunch(root, cause)),
    Effect.runFork,
  );
}

// THE APP WITH NO NETWORK

// NOTE: the app's shell is kept for when there is no network (`public/sw.js`),
// so the app added to a home screen starts without one and says in its own
// words that it could not reach the catalog. Only in a build: while the app
// is being worked on, a page kept from a moment ago is the wrong page.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}
