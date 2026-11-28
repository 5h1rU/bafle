import { Animation, DragAndDrop, Menu, Popover, Slider } from "@foldkit/ui";
import * as Schema from "effect/Schema";
import { Runtime } from "foldkit";
import { type Command, CommandDefinitionTypeId } from "foldkit/command";
import { expect, onTestFinished } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { update } from "../../src/main.ts";
import { Message } from "../../src/message.ts";
import { Model } from "../../src/model.ts";
import { view } from "../../src/view.ts";
import { crashView } from "../../src/view/crash.ts";
import { type Piece, SCREENS, type Scheme, type ScreenName, framed } from "./frame.ts";

import "../../src/styles.css";

// DRAWING THE APP TO LOOK AT IT

// A picture of the app is taken of the app itself: the Model a test hands
// over, drawn by the app's own view into a real browser, with the style
// sheet the app ships. Nothing here knows what a page looks like.

const OF_SCREEN = { Phone: "Compact", Desktop: "Desktop" } as const;

/**
 * The Commands of the components the app is built from (a menu's fading in,
 * a popover's place by its control): what they do is done in the document,
 * needs nothing the app was given, and is part of how the app looks.
 */
const COMPONENT_COMMANDS: ReadonlySet<string> = new Set(
  [Animation, DragAndDrop, Menu, Popover, Slider].flatMap((component) =>
    Object.values(component).flatMap((value) =>
      typeof value === "function" && CommandDefinitionTypeId in value ? [value.name] : [],
    ),
  ),
);

const isOfComponent = <R>(command: Command<Message, never, R>): command is Command<Message> =>
  COMPONENT_COMMANDS.has(command.name);

/**
 * What is heard of the app while its picture is taken is told to the Model,
 * and of what the Model then asks for only the components' own is done: no
 * Command of the app's runs, so no clock is started and nothing is asked of a
 * catalog that is not there. What only the document knows still reaches the
 * Model (how wide the island's title is, how much of the player's sheet is
 * on screen), since a Mount's word is a Message like any other.
 */
const hears = (model: Model, message: Message) => {
  const heard = update(model, message);

  return { model: heard.model, commands: (heard.commands ?? []).filter(isOfComponent) };
};

const frame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

/** What the app drew, once it has drawn it: its first drawing comes a frame or more after it is started. */
const drawn = async (): Promise<HTMLElement> => {
  await expect.poll(() => document.querySelector(DRAWN)).not.toBeNull();
  const root = document.querySelector(DRAWN);
  if (!(root instanceof HTMLElement)) {
    throw new Error("The app drew nothing");
  }
  await frame();

  return root;
};

/** The app's shell, or the page that says the app stopped. */
const DRAWN = "[data-navigation], main";

const emulate = (scheme: Scheme): Promise<unknown> =>
  cdp().send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-color-scheme", value: scheme },
      // NOTE: what moves for ever (a record turning, the bars of the track
      // that sounds) stands still for the picture, as the app draws it for
      // whoever asks for less motion.
      { name: "prefers-reduced-motion", value: "reduce" },
    ],
  });

export type Drawing = Readonly<{
  model: Model;
  screen: ScreenName;
  scheme?: Scheme;
  /** What is done to the document once the app is in it, before its picture is taken: a page scrolled, a pointer laid on a row. */
  arrange?: ((root: HTMLElement) => Promise<void> | void) | undefined;
  /** One piece of what is drawn, alone in a frame of its own, in place of the whole screen (`frame.ts`). */
  piece?: Piece | undefined;
}>;

/**
 * Draws the app as the Model says, on a screen of the size named, and
 * compares what is seen with the picture kept under `name`. The picture is
 * of the whole screen, with what the app draws outside its own root (a
 * menu, the song being carried), or of the one piece the drawing names.
 */
export const looksAs = async (name: string, drawing: Drawing): Promise<void> => {
  const { screen, scheme = "light", arrange, piece } = drawing;
  // What the app would have been told by the window it is in.
  const model = update(drawing.model, Message.ChangedScreen({ screen: OF_SCREEN[screen] })).model;

  await pictured(name, { screen, scheme, arrange, piece }, (container) =>
    Runtime.embed(
      Runtime.makeElement({
        Model,
        init: () => ({ model }),
        update: hears,
        view: (shown, h) => view(shown, h).body,
        container,
        devTools: false,
        slow: false,
      }),
    ),
  );
};

/**
 * The page that says the app stopped, which is drawn when the app can draw
 * nothing else and reads no Model: compared with the picture kept under
 * `name`, as the app is.
 */
export const stoppedLooksAs = (name: string, screen: ScreenName, scheme: Scheme = "light") =>
  pictured(name, { screen, scheme }, (container) =>
    Runtime.embed(
      Runtime.makeElement({
        Model: Schema.Null,
        init: () => ({ model: null }),
        // Nothing is ever said to this page: it stands when the app has stopped hearing.
        update: (model: null, _never: never) => ({ model }),
        view: (shown, h) => crashView(shown, h).body,
        container,
        devTools: false,
        slow: false,
      }),
    ),
  );

/** What the picture is taken of: the whole screen, or the frame round the one piece. */
const seenOf = (piece: Piece | undefined, root: HTMLElement): Promise<HTMLElement> =>
  piece === undefined ? Promise.resolve(document.body) : framed(piece, root);

const pictured = async (
  name: string,
  {
    screen,
    scheme,
    arrange,
    piece,
  }: Pick<Drawing, "screen" | "arrange" | "piece"> & Readonly<{ scheme: Scheme }>,
  start: (container: HTMLElement) => Readonly<{ dispose: () => void }>,
): Promise<void> => {
  const { width, height } = SCREENS[screen];

  await page.viewport(width, height);
  await emulate(scheme);

  const container = document.createElement("div");
  container.id = "root";
  document.body.append(container);

  const handle = start(container);
  onTestFinished(() => {
    handle.dispose();
    document.body.replaceChildren();
  });

  const root = await drawn();
  // NOTE: the pointer is one for the whole browser and stays where the test
  // before left it, over whatever is drawn there now. It is put in a corner,
  // on nothing that answers it.
  await userEvent.hover(root, { position: { x: 1, y: 1 } });
  await arrange?.(root);
  await document.fonts.ready;
  await frame();

  await expect.element(page.elementLocator(await seenOf(piece, root))).toMatchScreenshot(name);
};

/** The page under `selector` scrolled this far down, as a listener would have left it. */
export const scrolled =
  (selector: string, top: number) =>
  (root: HTMLElement): void => {
    const page = root.querySelector(selector);
    if (page === null) {
      throw new Error(`Nothing at ${selector} to scroll`);
    }
    page.scrollTop = top;
  };

/**
 * The control called `name` pressed, as a listener would press it. What it
 * opens is opened by the app as it runs, and is in the picture once it has
 * come.
 */
export const pressed = (name: string | RegExp) => async (): Promise<void> => {
  await userEvent.click(page.getByRole("button", { name }));
};
