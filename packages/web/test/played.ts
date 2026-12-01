import { Router } from "@effect/ui";
import { BrowserHost } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type * as Scope from "effect/Scope";
import { TestClock } from "effect/testing";
import { App, type AppModel } from "../src/App.ts";
import { AppRoute } from "../src/routes.ts";
import { HistoryMoves } from "../src/services/HistoryMoves.ts";
import { SEARCH_FIELD_ID } from "../src/view/documentIds.ts";
import {
  type CatalogScript,
  type Fakes,
  type HistoryFake,
  makeFakes,
  makeHistoryFake,
  routerOver,
  withHeldClock,
} from "./layers.ts";

// THE APP, PLAYED

// The whole app mounted in the real document, over a Router on a history of
// its own, a catalog that answers as a test says, a fake engine, and a clock
// that stands still until the test moves it, as each file of plays mounts
// it: what the plays of what is on screen and the walker drive it by.

/** The app as a test drives it. */
export type Played = Readonly<{
  container: HTMLElement;
  model: () => AppModel;
  history: HistoryFake;
  fakes: Fakes;
  /** What `selector` finds on the page on screen, in the navigation or over them: nothing out of reach. */
  find: (selector: string) => HTMLElement | undefined;
  /** Presses what `selector` finds in reach, and lets what that sets off come to rest. */
  press: (selector: string) => Effect.Effect<void>;
  /** Types `text` into Search's field, all of it at once. */
  type: (text: string) => Effect.Effect<void>;
  /** Moves through the browser's history: -1 is Back, 1 is Forward. */
  go: (by: number) => Effect.Effect<void>;
  /** Moves the clock, and lets what that set off come to rest. */
  wait: (milliseconds: number) => Effect.Effect<void>;
  /** Lets what is under way come to rest, with the clock where it is. */
  rest: Effect.Effect<void>;
  /** What the shell says to assistive technology of the page on screen, or of the one on its way. */
  says: () => string;
}>;

/** The entry the browser is at, as the entry of the app gives it to the shell. */
const shellProps = Effect.all({
  route: Effect.map(Router.props(AppRoute), ({ route }) => route),
  initialPosition: Effect.flatMap(HistoryMoves, ({ position }) => position),
});

// NOTE: a test that needs a screen of one kind sets it, and leaves it as it
// found it: the screen is the tab's, and outlives the file.
/**
 * Mounts the app at an address, or over a history the test made, the
 * catalog answering as `script` says, and runs `then` with it. `settleFor` is the real time each step is given to come to
 * rest, a few frames unless said otherwise.
 */
export const played = (
  at: string | HistoryFake,
  script: CatalogScript,
  then: (app: Played) => Effect.Effect<void, unknown, TestClock.TestClock | Scope.Scope>,
  settleFor = 120,
): Promise<void> => {
  const fakes = makeFakes(script);
  const history = typeof at === "string" ? makeHistoryFake(at) : at;
  const rest: Effect.Effect<void> = Effect.promise(
    () => new Promise((resolve) => setTimeout(resolve, settleFor)),
  );
  return Effect.gen(function* () {
    const container = document.createElement("div");
    document.body.append(container);
    yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
    const root = yield* BrowserHost.mountEffect(App, shellProps, container);
    const find = (selector: string): HTMLElement | undefined =>
      Array.from(container.querySelectorAll<HTMLElement>(selector)).find(
        (each) => each.closest("[inert]") === null,
      );
    const acting = (act: () => void): Effect.Effect<void> => Effect.andThen(Effect.sync(act), rest);
    yield* rest;
    yield* then({
      container,
      model: () => {
        const current = root.model();
        if (current === undefined) throw new Error("The app has no Model");
        return current;
      },
      history,
      fakes,
      find,
      press: (selector) =>
        acting(() => {
          const pressed = find(selector);
          if (pressed === undefined) throw new Error(`Nothing in reach is ${selector}`);
          pressed.click();
        }),
      type: (text) =>
        acting(() => {
          const field = container.querySelector<HTMLInputElement>(`#${SEARCH_FIELD_ID}`);
          if (field === null) throw new Error("Search's field is not in the document");
          field.value = text;
          field.dispatchEvent(new Event("input", { bubbles: true }));
        }),
      go: (by) => acting(() => history.go(by)),
      wait: (milliseconds) => Effect.andThen(TestClock.adjust(`${milliseconds} millis`), rest),
      rest,
      says: () => container.querySelector('[data-navigation] > [role="status"]')?.textContent ?? "",
    });
  }).pipe(
    Effect.scoped,
    Effect.provide(Layer.mergeAll(routerOver(history), fakes.layer)),
    withHeldClock,
    Effect.runPromise,
  );
};
