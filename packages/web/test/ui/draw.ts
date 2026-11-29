import { Router, type View } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { TestClock } from "effect/testing";
import { expect } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import type { Box, Piece, Scheme, ScreenName, Stage } from "../visual/frame.ts";
import { frameDrawn, pictured } from "../visual/picture.ts";
import type { Scenario, Step } from "../visual/scenarios.ts";
import { App, type AppModel } from "../../src/ui/App.ts";
import { CrashFallback } from "../../src/ui/components/Crash.ts";
import { MEASURES_AFTER } from "../../src/ui/components/Marquee.ts";
import { ACTION_LOOKS } from "../../src/ui/components/Menu.ts";
import { QUEUE_PANEL_ID } from "../../src/ui/player/Deck.ts";
import { QUEUE_CONTROL_ID } from "../../src/ui/player/Queue.ts";
import { AppRoute } from "../../src/ui/routes.ts";
import { PAGE_IDS, pageIdOf } from "../../src/ui/view/documentIds.ts";
import { type CatalogScript, type Fakes, makeFakes, withHeldClock } from "./layers.ts";

// DRAWING ONE PIECE OF THE APP, BY EFFECT UI, TO LOOK AT IT

// The Effect UI app is not whole yet, so a piece of it is pictured alone: its
// view function drawn by a root of its own, with the values the piece's state
// says, on the stage the Foldkit app's picture of it was taken on
// (`test/visual/pieces.ts`). The stage is built here: a box of the frame's
// size where the frame stands on the screen named, painted with the ground
// token, with what the app's shell says of itself to whatever is drawn in it,
// and the piece drawn as the app draws it there: at its box, or in the list
// it stands in, laid in the page's column as the app lays it, in the region
// the page scrolls in. The picture is then taken as the Foldkit app's is
// (`test/visual/picture.ts`), and `framed` holds the stage to the one
// written down, so a piece that is laid out otherwise than the app lays it
// out, or elsewhere on the screen, fails before it is compared.
//
// NOTE: in CI's image the browser draws the app's pages in one layer, and a
// piece drawn in a layer of its own is drawn otherwise: its words grey in
// place of the screen's colour-fringed type, and its pictures a level apart.
// What made the stage draw in more than one layer was a row of tiles laid
// out wider than the screen, which made the whole document one that scrolls
// sideways; a list taller than the screen would make it one that scrolls
// downwards. So a list is drawn as the app draws it: a tile in its shelf or
// its grid, whose row cuts off what it does not show, and a row in its list,
// in the region the page scrolls in, which cuts off what is under the
// screen's foot. The stage is then never larger than the screen, as the
// app's shell never is.

/**
 * What a piece says when it is pressed: nothing is pressed while its picture
 * is taken, so the root hears it and does nothing with it.
 */
export type PieceMessage = string;

/** What a piece is drawn by: a view function over the root's `h`. */
export type PieceView = (h: Html.H<PieceMessage>) => View.Content<PieceMessage>;

/**
 * A page of the app on the screen: the region it scrolls in, and the column
 * within it that it lays its lists in, where its left edge stands and how
 * wide it is.
 */
export type Page = Readonly<{ region: Box; column: Readonly<{ left: number; width: number }> }>;

/**
 * What the app draws round a piece, which the piece's look reads: where the
 * piece's view is drawn, and what the elements round it say of themselves.
 * A view that draws one piece is drawn at the piece's box. A view that draws
 * the list the piece stands in (a tile's shelf or its grid, a row's list) is
 * drawn in the page's column, as the app lays it out, and put as far down
 * the page as brings the piece to its box: the list lays out where across
 * it stands.
 */
export type Around = Readonly<{
  /** Where the piece's view is drawn: at the piece's box, or in the page the piece's list lies in. */
  place: "AtBox" | Readonly<{ page: Page }>;
  /** What the app's own elements round the piece say of themselves, set on the stage. */
  attributes?: Readonly<Record<string, string>> | undefined;
}>;

// NOTE: what the app's shell says of itself (`data-input`, `data-navigation`)
// and the class list it sets the type of every page with, which what is drawn
// in it takes after: `group/shell` for the variants that read the shell, the
// type's family and colour, and how its letters are smoothed. Its ground is
// the stage's own, by the token the stage names.
const SHELL_ATTRIBUTES: Readonly<Record<string, string>> = {
  "data-input": "Pointer",
  "data-navigation": "open",
};

const SHELL_CLASS = "group/shell font-sans text-ink antialiased";

const PieceProps = Schema.Struct({ picture: Schema.String });

/** Every piece's view, by the name of its picture, for the one root that draws them. */
const drawers = new Map<string, PieceView>();

/** The root a piece is drawn by: nothing of its own, only the piece's view. */
const PieceRoot = Html.component({
  name: "PieceRoot",
  props: PieceProps,
  model: Schema.Struct({}),
  message: Schema.String,
  restore: false,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    const draw = drawers.get(h.props.picture);
    if (draw === undefined) {
      throw new Error(`Nothing draws ${h.props.picture}`);
    }
    return draw(h);
  },
});

const px = (length: number): string => `${length}px`;

/**
 * The column the piece's list is drawn in, moved down by as much as the
 * piece stands above its box: what is over the piece in its list (the
 * shelf's title, the room over its tiles) is the list's, and the column
 * stands wherever the page puts it.
 */
const toItsBox = async (
  holder: HTMLElement,
  stage: Stage,
  pieces: ReadonlyArray<Element>,
): Promise<void> => {
  const [piece] = pieces;
  const [box] = stage.boxes;
  if (piece === undefined || box === undefined) {
    throw new Error("The piece is drawn with nothing");
  }
  const above = stage.at.y + box.y - piece.getBoundingClientRect().top;
  holder.style.top = px(Number.parseFloat(holder.style.top) + above);
  await frameDrawn();
};

/** The stage, in the document: its ground, and the element the piece is drawn in. */
const staged = (
  container: HTMLElement,
  stage: Stage,
  around: Around,
): Readonly<{ ground: HTMLElement; holder: HTMLElement }> => {
  const ground = document.createElement("div");
  for (const [name, value] of Object.entries({ ...SHELL_ATTRIBUTES, ...around.attributes })) {
    ground.setAttribute(name, value);
  }
  ground.className = SHELL_CLASS;
  // NOTE: the ground lies in the document as the app's pages do, and is no
  // layer of its own: one fixed to the screen is composited apart from the
  // page, and what is drawn on it is rasterised otherwise than the app draws
  // it, a level or more apart at the edge of a picture under a wash (the
  // broken record's tile).
  Object.assign(ground.style, {
    position: "absolute",
    left: px(stage.at.x),
    top: px(stage.at.y),
    width: px(stage.frame.width),
    height: px(stage.frame.height),
    backgroundColor: `var(${stage.ground})`,
  });

  const [box] = stage.boxes;
  if (box === undefined) {
    throw new Error("The stage has no box for the piece");
  }
  const holder = document.createElement("div");
  if (around.place === "AtBox") {
    Object.assign(holder.style, {
      position: "absolute",
      left: px(box.x),
      top: px(box.y),
      width: px(box.width),
    });
    ground.append(holder);
  } else {
    const { region, column } = around.place.page;
    // NOTE: the region a page scrolls in, as the app's page says of itself
    // (`pageAttributes` in `src/view/layout.ts`): up and down only, so a
    // tile's record that comes out past the page's edge does not make it
    // one that can be pushed sideways. That box is `PageBox` in
    // `components/Page.ts`; the stage draws its region by hand until the
    // pages are drawn whole (steps 11 to 14 of the move).
    const scroller = document.createElement("div");
    Object.assign(scroller.style, {
      position: "absolute",
      left: px(region.x - stage.at.x),
      top: px(region.y - stage.at.y),
      width: px(region.width),
      height: px(region.height),
      overflowX: "hidden",
      overflowY: "auto",
    });
    // NOTE: the column is put at the top of the region until it is drawn,
    // and then as far down as brings the piece to its box (`toItsBox`).
    Object.assign(holder.style, {
      position: "absolute",
      left: px(column.left - region.x),
      top: "0px",
      width: px(column.width),
    });
    scroller.append(holder);
    ground.append(scroller);
  }
  container.append(ground);
  return { ground, holder };
};

export type PieceDrawing = Readonly<{
  screen: ScreenName;
  scheme: Scheme;
  stage: Stage;
  around: Around;
  view: PieceView;
  /** The elements the piece is drawn with, once it is in the document, held to its state. */
  of: Piece["of"];
}>;

/**
 * Draws one piece by its Effect UI view, alone on its stage, and compares
 * what is seen with the picture kept under `name`: the Foldkit app's own
 * picture of the same piece.
 */
export const pieceLooksAs = async (name: string, drawing: PieceDrawing): Promise<void> => {
  drawers.set(name, drawing.view);
  let holder: HTMLElement | undefined;
  const { place } = drawing.around;

  await pictured(
    name,
    {
      screen: drawing.screen,
      scheme: drawing.scheme,
      piece: { of: drawing.of, stage: drawing.stage },
    },
    async (container) => {
      const placed = staged(container, drawing.stage, drawing.around);
      holder = placed.holder;
      const scope = Effect.runSync(Scope.make());
      await Effect.runPromise(
        BrowserHost.mountEffect(PieceRoot, { picture: name }, placed.holder, { head: false }).pipe(
          Scope.provide(scope),
        ),
      );
      return {
        dispose: () => {
          drawers.delete(name);
          return Effect.runPromise(Scope.close(scope, Exit.void));
        },
      };
    },
    async (container) => {
      await expect.poll(() => holder?.firstElementChild ?? null).not.toBeNull();
      const ground = container.firstElementChild;
      if (!(ground instanceof HTMLElement) || holder === undefined) {
        throw new Error("The stage is not in the document");
      }
      if (place !== "AtBox") {
        await toItsBox(holder, drawing.stage, drawing.of(ground));
      }
      return ground;
    },
  );
};

// DRAWING THE WHOLE APP, BY EFFECT UI, TO LOOK AT IT

// The shell and the pages it holds, played a scenario (`test/visual/scenarios.ts`)
// as the Foldkit app's driver plays it (`reached` in `test/visual/draw.ts`):
// opened at the scenario's address over a Router of its own
// (`Router.memory`), with a catalog that answers as the scenario says and the
// other fakes of `layers.ts`, under a clock that stands still. Each step is
// taken as the listener takes it, in the document, once what the app is
// doing has come to rest; the picture is then taken under the same name as
// the Foldkit app's.

/** How many frames in a row the app has to stand still in to have come to rest. */
const RESTING_FRAMES = 8;

/** How long the app is given to come to rest before the drawing fails. */
const RESTS_WITHIN_MS = 5000;

/**
 * Resolves once the app's Model and what it drew have stood still for
 * `RESTING_FRAMES` frames: the catalog has answered all it answers, the
 * pictures it waits for are ready, and everything that comes of that is
 * drawn. What waits on the clock never comes, since the clock stands still.
 */
const cameToRest = (model: () => unknown, container: HTMLElement): Promise<void> =>
  new Promise((resolve, reject) => {
    const started = performance.now();
    let last = "";
    let still = 0;
    const look = () => {
      const now = `${JSON.stringify(model())}${container.innerHTML}`;
      still = now === last ? still + 1 : 0;
      last = now;
      if (still >= RESTING_FRAMES) resolve();
      else if (performance.now() - started > RESTS_WITHIN_MS) {
        reject(new Error("The app did not come to rest"));
      } else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });

/** The link to `path` on the page on screen, or in the navigation: one no kept page holds. */
const linkTo = (container: HTMLElement, path: string): HTMLAnchorElement => {
  const found = Array.from(container.querySelectorAll<HTMLAnchorElement>("a[href]")).find(
    (link) => link.getAttribute("href") === path && link.closest("[inert]") === null,
  );
  if (found === undefined) {
    throw new Error(`Nothing on screen links to ${path}`);
  }
  return found;
};

/** The control that plays the row of `trackId` on the list of the page `from`. */
const rowPlay = (
  container: HTMLElement,
  from: keyof typeof PAGE_IDS,
  trackId: string,
): HTMLElement => {
  const found = container.querySelector(
    `#${PAGE_IDS[from]} [data-track="${CSS.escape(trackId)}"] [data-row-play]`,
  );
  if (!(found instanceof HTMLElement)) {
    throw new Error(`No row plays ${trackId} on ${from}`);
  }
  return found;
};

/** Presses the element `selector` finds. */
const press = (selector: string): void => {
  const found = document.querySelector(selector);
  if (!(found instanceof HTMLElement)) {
    throw new Error(`Nothing at ${selector} to press`);
  }
  found.click();
};

/** Chooses the item called `label` from the menu that is open. */
const chooseItem = (label: string): void => {
  const items = Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  const item = items.find((each) => each.textContent === label);
  if (item === undefined) {
    throw new Error(`No open menu offers ${label}`);
  }
  item.click();
};

/** How far down the page goes when a scenario scrolls it: far enough for the navigation to draw back. */
const SCROLLED_DOWN_TO = 120;

/** The app as a scenario's steps are taken in it. */
type Drawn = Readonly<{ container: HTMLElement; fakes: Fakes; model: () => AppModel }>;

/** One step of a scenario, taken in the document as the listener would take it, or said by the engine. */
const take = async (step: Step, { container, fakes, model }: Drawn): Promise<void> => {
  switch (step.step) {
    case "PressedLink":
      linkTo(container, step.path).click();
      return;
    case "PlayedTrack":
      rowPlay(container, step.from, step.trackId).click();
      return;
    // NOTE: only the page's scroll is told, as the Foldkit app's driver tells
    // it: the page itself stays where it is until `arrange` scrolls it.
    case "ScrolledDown":
      fakes.gestures.scroll(pageIdOf(model().route), SCROLLED_DOWN_TO);
      return;
    case "OpenedQueue":
      press(`[aria-controls="${QUEUE_PANEL_ID}"]`);
      return;
    case "OpenedQueueColumn":
      press(`#${QUEUE_CONTROL_ID}`);
      return;
    case "ChoseFromPlayerMenu":
      press("#player-more-button");
      await cameToRest(model, container);
      chooseItem(ACTION_LOOKS[step.action].label);
      return;
    case "EngineSaid": {
      const { durationSeconds, ...said } = step.said;
      fakes.engine.say({ ...said, maybeDurationSeconds: Option.some(durationSeconds) });
      return;
    }
    default:
      // NOTE: a row's menu is chosen from by the Plays
      // (`details.play.test.ts`): no page's picture has one chosen from.
      throw new Error(`The Effect UI app cannot take ${step.step} yet`);
  }
};

export type AppDrawing = Readonly<{
  scenario: Scenario;
  screen: ScreenName;
  scheme?: Scheme | undefined;
  arrange?: ((root: HTMLElement) => Promise<void> | void) | undefined;
  /** One piece of what is drawn, alone in a frame of its own, in place of the whole screen (`frame.ts`). */
  piece?: Piece | undefined;
}>;

/**
 * Draws the Effect UI app as the scenario leaves it, on a screen of the size
 * named, and compares what is seen with the picture kept under `name`: the
 * Foldkit app's own picture of the same state.
 */
export const appLooksAs = async (name: string, drawing: AppDrawing): Promise<void> => {
  const { screen, scheme = "light", arrange } = drawing;
  const script: CatalogScript = drawing.scenario.catalog;
  const fakes = makeFakes(script);
  let current: () => AppModel | undefined = () => undefined;
  const model = (): AppModel => {
    const held = current();
    if (held === undefined) throw new Error("The app has no Model");
    return held;
  };

  // NOTE: a marquee is measured once it has kept its width for a moment of
  // the clock that stands still: that moment is let pass, and no more, so
  // that the island says which of its lines travel and none sets off.
  let measureMarquees = (): Promise<void> => Promise.resolve();

  await pictured(
    name,
    {
      screen,
      scheme,
      piece: drawing.piece,
      arrange:
        arrange === undefined
          ? undefined
          : async (root) => {
              await arrange(root);
              await cameToRest(model, root);
            },
    },
    async (container) => {
      const mounted = Promise.withResolvers<void>();
      const running = Effect.runFork(
        Effect.gen(function* () {
          const root = yield* BrowserHost.mountEffect(App, Router.props(AppRoute), container);
          const clock = yield* Effect.context<TestClock.TestClock>();
          measureMarquees = () =>
            TestClock.adjust(MEASURES_AFTER).pipe(Effect.provideContext(clock), Effect.runPromise);
          current = root.model;
          mounted.resolve();
          return yield* Effect.never;
        }).pipe(
          Effect.scoped,
          Effect.provide(
            Layer.mergeAll(
              Router.memory({ routes: AppRoute, url: drawing.scenario.url }),
              fakes.layer,
            ),
          ),
          withHeldClock,
        ),
      );
      await mounted.promise;
      await cameToRest(model, container);
      for (const step of drawing.scenario.steps ?? []) {
        await take(step, { container, fakes, model });
        await cameToRest(model, container);
      }
      await measureMarquees();
      await cameToRest(model, container);
      return { dispose: () => Effect.runPromise(Fiber.interrupt(running)) };
    },
    async (container) => {
      const shell = container.querySelector("[data-navigation]");
      if (!(shell instanceof HTMLElement)) {
        throw new Error("The app drew no shell");
      }
      // NOTE: the Foldkit app's driver runs none of the app's Commands, so
      // nothing in its pictures has the focus; this app gives it as it runs
      // (Search's field, as Search opens). What has it is let go of, so that
      // the two pictures are of the same page: the focus is no part of how
      // a page looks to a pointer.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      return shell;
    },
  );
};

/** An app that fails as it is drawn. */
const Failing = Html.component({
  name: "Failing",
  props: Schema.Struct({}),
  model: Schema.Struct({}),
  message: Schema.Never,
  restore: false,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: () => {
    throw new Error("The app stopped, as this picture asks");
  },
});

/**
 * Draws the page that says the app stopped, as the app's entry has it drawn
 * in the place of a shell that failed, and compares what is seen with the
 * picture kept under `name`.
 */
export const stoppedLooksAs = (name: string, screen: ScreenName): Promise<void> => {
  const { title } = document;
  return pictured(
    name,
    { screen, scheme: "light" },
    async (container) => {
      const scope = Effect.runSync(Scope.make());
      await Effect.runPromise(
        BrowserHost.mountEffect(Failing, {}, container, {
          head: false,
          fallback: (_failure, h) => CrashFallback(h),
        }).pipe(Scope.provide(scope)),
      );
      return {
        dispose: async () => {
          await Effect.runPromise(Scope.close(scope, Exit.void));
          document.title = title;
        },
      };
    },
    async (container) => {
      await expect.poll(() => container.querySelector("main")).not.toBeNull();
      const main = container.querySelector("main");
      if (main === null) throw new Error("Nothing says that the app stopped");
      await frameDrawn();
      return main;
    },
  );
};

/**
 * The control called `name` pressed, as a listener would press it, as the
 * Foldkit app's driver presses it (`pressed` in `test/visual/draw.ts`).
 */
export const pressed = (name: string | RegExp) => async (): Promise<void> => {
  await userEvent.click(page.getByRole("button", { name }));
};

/**
 * The page under `selector` scrolled this far down, as a listener would have
 * left it, as the Foldkit app's driver leaves it (`scrolled` in
 * `test/visual/draw.ts`).
 */
export const scrolled =
  (selector: string, top: number) =>
  (root: HTMLElement): void => {
    const page = root.querySelector(selector);
    if (page === null) {
      throw new Error(`Nothing at ${selector} to scroll`);
    }
    page.scrollTop = top;
  };
