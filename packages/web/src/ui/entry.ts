import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Renderer, Router } from "@effect/ui";
import { BrowserHost, BrowserRouter } from "@effect/ui/html";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as Layer from "effect/Layer";
import * as HtmlAudioEngine from "../player/htmlAudioEngine.ts";
import * as Timing from "../timing.ts";
import { SHOWN_BY_BROWSER_ATTRIBUTE, isShownByBrowser } from "../view/shownByBrowser.ts";
import { App, CLOSE_DETAIL, OPEN_DETAIL, POP_PAGE, PUSH_PAGE, SWITCH_SECTION } from "./App.ts";
import { CHOOSE_TRACK } from "./components/Artwork.ts";
import { Crash } from "./components/Crash.ts";
import { MicrotaskScheduler } from "./scheduler.ts";
import { AppRoute, tidiedAddress } from "./routes.ts";
import * as DocumentGestures from "./services/DocumentGestures.ts";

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
 * 4), the document's gestures, and the Tracer that writes what the listener
 * waits through to the browser's User Timing (`timing.ts`).
 */
const resources = Layer.mergeAll(
  CatalogConnection,
  HtmlAudioEngine.layer,
  DocumentGestures.layer,
  Timing.layer,
);

// THE VIEW TRANSITIONS

// Older browsers can snapshot a page without supporting transition types.
// Shared artwork needs types so both snapshots can opt in the same picture.
const canSelectCover =
  typeof ViewTransition !== "undefined" &&
  "types" in ViewTransition.prototype &&
  CSS.supports("selector(:active-view-transition-type(choose-track))");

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

// NOTE: which pages came over their list from the side, by the name of the
// picture they would have carried. Only the document knows whether a picture
// was there to carry, so this is kept here, beside the question, and not in
// the Model: it is how a page was drawn in, which decides how it is drawn out.
const cameOver = new Set<string>();

/** Whether the outgoing screen draws a picture under `name`, on the page on screen. */
const hasPictureOf = (name: string | undefined): boolean =>
  name !== undefined &&
  document.querySelector(`[data-flight="${CSS.escape(name)}"]:not([inert] *)`) !== null;

/**
 * The types the browser is given for a transition the shell asked for, or
 * `undefined` for none: what only the document can tell, decided here
 * (`EFFECT_UI_MIGRATION.md`, spike 5e). A page opened from a list with no
 * picture of it to carry comes over the list from the side, and goes back
 * off it the way it came; a track chosen where the list has no picture of
 * it carries nothing.
 */
const typesFor = (asked: ReadonlyArray<string>): ReadonlyArray<string> | undefined => {
  const [action, artwork] = asked;
  const isBetweenPages =
    action === OPEN_DETAIL || action === CLOSE_DETAIL || action === SWITCH_SECTION;
  if (!canSelectCover) return isBetweenPages ? [] : undefined;
  const hasPicture = hasPictureOf(artwork);
  if (action === OPEN_DETAIL && artwork !== undefined) {
    if (hasPicture) cameOver.delete(artwork);
    else cameOver.add(artwork);
  }
  if (action === OPEN_DETAIL && !hasPicture) return [PUSH_PAGE];
  if (
    action === CLOSE_DETAIL &&
    (!hasPicture || (artwork !== undefined && cameOver.has(artwork)))
  ) {
    return [POP_PAGE];
  }
  if (artwork !== undefined && !hasPicture) {
    return action === CHOOSE_TRACK ? undefined : action === undefined ? undefined : [action];
  }
  return asked;
};

/**
 * The host's hook for a flush whose update asked for a view transition: the
 * transition is started here with the types `typesFor` gives, or the update
 * is drawn with none. `BrowserHost.mount` offers no such hook, so the shell
 * is mounted on a host spread from the browser's own (spike 5e), and this
 * does what the browser's host does before it starts one: none where the
 * browser has none or the listener asked for less motion, and none for a
 * change the browser has already drawn itself.
 */
const makeViewTransition = () => {
  const reducesMotion = matchMedia("(prefers-reduced-motion: reduce)");
  return (update: () => void, asked: ReadonlyArray<string>): void => {
    if (isShownByBrowser()) {
      update();
      return;
    }
    const types = typesFor(asked);
    if (
      types === undefined ||
      typeof document.startViewTransition !== "function" ||
      reducesMotion.matches
    ) {
      update();
      return;
    }
    const transition = canSelectCover
      ? document.startViewTransition({ update, types: [...types] })
      : document.startViewTransition(update);
    transition.ready.catch(() => undefined);
    transition.finished.catch(() => undefined);
  };
};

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
      fallback: (_failure, h) => Crash(h),
    }),
  ).pipe(Layer.provide([ShellHost, AppRouter, MicrotaskScheduler, resources]));

  Layer.launch(Main).pipe(
    Effect.catchCause((cause) => Effect.sync(() => showFailedLaunch(root, cause))),
    Effect.runFork,
  );
}
