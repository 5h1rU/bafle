import { AlbumId } from "@bafle/domain/Catalog/Album";
import { Command, Router, UiSchema } from "@effect/ui";
import { BrowserHost, BrowserRouter, Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { AppRoute } from "../../../src/ui/routes.ts";
import { MicrotaskScheduler } from "../../../src/ui/scheduler.ts";

// Spike 5a (`EFFECT_UI_MIGRATION.md`), navigation rule 2: the URL and the
// history move only when the screen does. A small root is mounted as
// `src/ui/entry.ts` mounts the app, with BrowserHost, the BrowserRouter over
// this page's own `window.history` (scroll, focus and announce off) and the
// microtask Scheduler, and its view holds three anchors to the same album:
//
// - `AppLink`, built as the plan's is: the route's href, and a "click"
//   handler with `{ preventDefault: true }` that sends `ClickedLink` for a
//   plain click and returns `undefined` for any other, so the browser keeps
//   it (a new tab, a new window, a download);
// - a plain anchor with no handler, which the BrowserRouter follows at once
//   (`BrowserRouter.ts:478-513`): the opposite of what the app needs;
// - a link that sends `ClickedLink` whatever the click, which keeps a
//   modified click from the browser: the opposite of what `AppLink` does
//   with one.
//
// The URL moves when `update` says the page took the screen (`TookScreen`,
// which pushes the latest intention with `Router.push`).

// THE APP

const album = AppRoute.Album({ params: { albumId: AlbumId.make("a1") } });
const ALBUM_PATH = "/album/a1";

const SpikeModel = Schema.Struct({
  route: AppRoute,
  /** Every `ClickedLink`, in order: the intentions, which never move the URL. */
  intentions: Schema.Array(AppRoute),
});

const SpikeMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
  ClickedLink: { route: AppRoute },
  TookScreen: {},
});
type SpikeMessage = typeof SpikeMessage.Type;

/** A click the app handles itself: the primary button, with no modifier key. */
const isPlainClick = (click: Html.PointerPayload): boolean =>
  click.button === 0 && !click.meta && !click.ctrl && !click.shift && !click.alt;

/** The plan's `AppLink`: a real href, and a plain click that is only an intention. */
const AppLink = (h: Html.H<SpikeMessage>, route: AppRoute) =>
  h.a
    .attr("href", AppRoute.print(route))
    .on(
      "click",
      (click) => (isPlainClick(click) ? SpikeMessage.ClickedLink({ route }) : undefined),
      { preventDefault: true },
    );

/** A link that takes every click, modified or not. */
const CarelessLink = (h: Html.H<SpikeMessage>, route: AppRoute) =>
  h.a
    .attr("href", AppRoute.print(route))
    .on("click", () => SpikeMessage.ClickedLink({ route }), { preventDefault: true });

const Spike = Html.component({
  name: "AppLinkSpike",
  props: Schema.Struct({ route: AppRoute }),
  model: SpikeModel,
  message: SpikeMessage,
  restore: false,
}).make({
  init: ($) => ({ route: $.props.route, intentions: [] }),
  update: ($, message) =>
    SpikeMessage.match(message, {
      ChangedRoute: ({ route }) => ({ ...$.model, route }),
      ClickedLink: ({ route }) => ({ ...$.model, intentions: [...$.model.intentions, route] }),
      TookScreen: () => {
        const latest = $.model.intentions.at(-1);
        return latest === undefined
          ? $.model
          : $.run(Router.push(AppRoute, latest).pipe(Command.asNoop));
      },
    }),
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => SpikeMessage.ChangedRoute({ route })),
  ],
  view: (h, { route }) =>
    h.main
      .attr("data-place", route._tag)
      .children(
        AppLink(h, album).attr("data-link", "app").children("Album"),
        h.a.attr("href", AppRoute.print(album)).attr("data-link", "plain").children("Album"),
        CarelessLink(h, album).attr("data-link", "careless").children("Album"),
      ),
});

// THE MOUNT, AS `src/ui/entry.ts` MAKES IT

/** `src/ui/entry.ts`'s Scheduler: a Command's body in a microtask of the tap's task. */

const SpikeRouter = BrowserRouter.layer({
  routes: AppRoute,
  scroll: false,
  focus: false,
  announce: false,
});

type Mounted = {
  readonly container: HTMLElement;
  readonly model: () => typeof SpikeModel.Type;
  readonly send: (message: SpikeMessage) => void;
  readonly link: (name: "app" | "plain" | "careless") => HTMLAnchorElement;
};

let scope: Scope.Closeable | undefined;
let container: HTMLElement | undefined;
let address = "";
let state: unknown = null;

/** Every click, as it reached the window, and whether its default was prevented by then. */
let clicks: Array<{ readonly defaultPrevented: boolean }> = [];
/** Whether the window keeps a click from the browser once it is recorded, so that no tab opens. */
let keepFromBrowser = false;
/**
 * The history entries added since the test began: every `history.pushState`,
 * which is how the Router adds one (`html/BrowserRouter.ts:369`).
 *
 * NOTE: not `history.length`, which counts the whole tab's joint session
 * history: the page that runs the tests holds this one in an iframe, and in
 * CI the length did not move for a push the test made.
 */
let pushes = 0;

const countPushes = (): void => {
  const push = History.prototype.pushState;
  history.pushState = (data, unused, url) => {
    pushes += 1;
    push.call(history, data, unused, url);
  };
};
const recordClick = (event: MouseEvent): void => {
  clicks.push({ defaultPrevented: event.defaultPrevented });
  if (keepFromBrowser) event.preventDefault();
};

const mount = async (): Promise<Mounted> => {
  const into = document.createElement("div");
  document.body.append(into);
  container = into;
  const opened = await Effect.runPromise(Scope.make());
  scope = opened;
  // NOTE: the Layers are built in the test's Scope, as `Layer.launch` builds
  // the entry's for the page's life. `Effect.provide` would build them for
  // the mount alone, and the Router's listener on `document` would be gone
  // by the first click (`BrowserRouter.ts:616-620`): a plain anchor was then
  // loaded by the browser.
  const platform = await Effect.runPromise(
    Layer.buildWithScope(Layer.mergeAll(SpikeRouter, MicrotaskScheduler), opened),
  );
  const root = await Effect.runPromise(
    BrowserHost.mountEffect(Spike, Router.props(AppRoute), into).pipe(
      Effect.provideContext(platform),
      Scope.provide(opened),
    ),
  );
  return {
    container: into,
    model: () => {
      const model = root.model();
      if (model === undefined) throw new Error("The spike's root has no Model.");
      return model;
    },
    send: root.send,
    link: (name) => {
      const link = into.querySelector<HTMLAnchorElement>(`a[data-link="${name}"]`);
      if (link === null) throw new Error(`No ${name} link.`);
      return link;
    },
  };
};

beforeEach(() => {
  address = `${location.pathname}${location.search}${location.hash}`;
  state = history.state;
  clicks = [];
  keepFromBrowser = false;
  pushes = 0;
  countPushes();
  // NOTE: the bubble phase of the window, after the container's capture
  // listener (`dom.ts:723`) and the Router's bubble listener on `document`.
  window.addEventListener("click", recordClick);
});

afterEach(async () => {
  window.removeEventListener("click", recordClick);
  Reflect.deleteProperty(history, "pushState");
  if (scope !== undefined) await Effect.runPromise(Scope.close(scope, Exit.void));
  scope = undefined;
  container?.remove();
  container = undefined;
  history.replaceState(state, "", address);
});

/** The history as it stands, to be compared with a later one. */
const historyNow = () => ({ pathname: location.pathname, entries: pushes });

/**
 * A plain click on `link` leaves the URL and the history as they were, is
 * kept from the browser, and reaches `update` as the intention to go to the
 * album.
 */
const expectHeldIntention = async (spike: Mounted, link: HTMLAnchorElement) => {
  const before = historyNow();
  await userEvent.click(link);
  expect(historyNow()).toEqual(before);
  await expect.poll(() => spike.model().intentions).toEqual([album]);
  expect(clicks).toEqual([{ defaultPrevented: true }]);
  // Nothing moves later on its own either: the Router sent no route.
  expect(historyNow()).toEqual(before);
  expect(spike.model().route).not.toEqual(album);
};

/**
 * Modified clicks on `link` are left to the browser: none is prevented, none
 * reaches `update`, and the URL and the history stay as they were.
 */
const expectLeftToBrowser = async (spike: Mounted, link: HTMLAnchorElement) => {
  keepFromBrowser = true;
  const before = historyNow();
  // Real clicks with a modifier key, as Playwright's Chromium sends them.
  await userEvent.click(link, { modifiers: ["Meta"] });
  await userEvent.click(link, { modifiers: ["Shift"] });
  await userEvent.click(link, { modifiers: ["Alt"] });
  // NOTE: on a Mac, Chromium makes a real Control click a `contextmenu` and
  // sends no `click`, so the Control click of Linux and Windows (a new tab)
  // is dispatched as they send it. So is a click of another button: a real
  // middle click sends `auxclick`, and a page can still dispatch a `click`
  // of button 1.
  link.dispatchEvent(
    new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ctrlKey: true }),
  );
  link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 1 }));
  expect(clicks).toHaveLength(5);
  expect(clicks.every((click) => !click.defaultPrevented)).toBe(true);
  // Let anything a click issued run before reading the Model.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(spike.model().intentions).toEqual([]);
  expect(historyNow()).toEqual(before);
};

describe("AppLink", () => {
  test("a plain click moves neither the URL nor the history, and is an intention", async () => {
    const spike = await mount();
    await expectHeldIntention(spike, spike.link("app"));
  });

  test("the URL moves with one new history entry once update pushes the route", async () => {
    const spike = await mount();
    const before = historyNow();
    await userEvent.click(spike.link("app"));
    await expect.poll(() => spike.model().intentions).toEqual([album]);
    expect(historyNow()).toEqual(before);

    spike.send(SpikeMessage.TookScreen());
    await expect.poll(() => location.pathname).toBe(ALBUM_PATH);
    expect(pushes).toBe(before.entries + 1);
    // The Router tells the root the route it pushed, as it does for Back.
    await expect.poll(() => spike.model().route).toEqual(album);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(historyNow()).toEqual({ pathname: ALBUM_PATH, entries: before.entries + 1 });
  });

  test("a click with a modifier key or another button is left to the browser", async () => {
    const spike = await mount();
    await expectLeftToBrowser(spike, spike.link("app"));
  });
});

describe("what AppLink is held against", () => {
  test("a plain anchor is followed at once, with no intention", async () => {
    const spike = await mount();
    const before = historyNow();
    await userEvent.click(spike.link("plain"));
    // The Router pushed it in the click itself, before anything was asked.
    expect(historyNow()).toEqual({ pathname: ALBUM_PATH, entries: before.entries + 1 });
    // The Router kept it from the browser, so the page was not loaded again.
    expect(clicks).toEqual([{ defaultPrevented: true }]);
    await expect.poll(() => spike.model().route).toEqual(album);
    expect(spike.model().intentions).toEqual([]);
  });

  test.fails("a plain anchor does not hold the URL as AppLink does", async () => {
    const spike = await mount();
    await expectHeldIntention(spike, spike.link("plain"));
  });

  test.fails("a link that takes every click keeps a modified one from the browser", async () => {
    const spike = await mount();
    await expectLeftToBrowser(spike, spike.link("careless"));
  });
});
