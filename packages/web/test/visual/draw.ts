import { Animation, DragAndDrop, Menu, Popover, Slider } from "@foldkit/ui";
import * as Schema from "effect/Schema";
import { Runtime } from "foldkit";
import { type Command, CommandDefinitionTypeId } from "foldkit/command";
import { expect } from "vitest";
import { page, userEvent } from "vitest/browser";
import { update } from "../../src/main.ts";
import { Message } from "../../src/message.ts";
import { Model } from "../../src/model.ts";
import { view } from "../../src/view.ts";
import { crashView } from "../../src/view/crash.ts";
import type { Piece, Scheme, ScreenName } from "./frame.ts";
import { frameDrawn, pictured } from "./picture.ts";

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

/** What the app drew, once it has drawn it: its first drawing comes a frame or more after it is started. */
const drawn = async (): Promise<HTMLElement> => {
  await expect.poll(() => document.querySelector(DRAWN)).not.toBeNull();
  const root = document.querySelector(DRAWN);
  if (!(root instanceof HTMLElement)) {
    throw new Error("The app drew nothing");
  }
  await frameDrawn();

  return root;
};

/** The app's shell, or the page that says the app stopped. */
const DRAWN = "[data-navigation], main";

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

  await pictured(
    name,
    { screen, scheme, arrange, piece },
    (container) =>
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
    drawn,
  );
};

/**
 * The page that says the app stopped, which is drawn when the app can draw
 * nothing else and reads no Model: compared with the picture kept under
 * `name`, as the app is.
 */
export const stoppedLooksAs = (name: string, screen: ScreenName, scheme: Scheme = "light") =>
  pictured(
    name,
    { screen, scheme },
    (container) =>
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
    drawn,
  );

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
