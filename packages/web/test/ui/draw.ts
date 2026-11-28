import type { View } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { expect } from "vitest";
import type { Piece, Scheme, ScreenName, Stage } from "../visual/frame.ts";
import { pictured } from "../visual/picture.ts";

// DRAWING ONE PIECE OF THE APP, BY EFFECT UI, TO LOOK AT IT

// The Effect UI app is not whole yet, so a piece of it is pictured alone: its
// view function drawn by a root of its own, with the values the piece's state
// says, on the stage the Foldkit app's picture of it was taken on
// (`test/visual/pieces.ts`). The stage is built here: a box of the frame's
// size on the screen named, painted with the ground token, with what the
// app's shell says of itself to whatever is drawn in it, and the piece placed
// at its box in an element of the kind the app draws round it. The picture is
// then taken as the Foldkit app's is (`test/visual/picture.ts`), and
// `framed` holds the stage to the one written down, so a piece that is laid
// out otherwise than the app lays it out fails before it is compared.

/**
 * What a piece says when it is pressed: nothing is pressed while its picture
 * is taken, so the root hears it and does nothing with it.
 */
export type PieceMessage = string;

/** What a piece is drawn by: a view function over the root's `h`. */
export type PieceView = (h: Html.H<PieceMessage>) => View.Content<PieceMessage>;

/**
 * What the app draws round a piece, which the piece's look reads: the
 * element it is put in (a list that runs one way, or a plain box for a
 * piece whose view draws its own list, as a tile's draws its row), and what
 * the elements round it say of themselves.
 */
export type Around = Readonly<{
  /** The element the piece is put in: a list that runs one way, or a plain box. */
  holder: "List" | "Box";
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
    left: "0px",
    top: "0px",
    width: px(stage.frame.width),
    height: px(stage.frame.height),
    backgroundColor: `var(${stage.ground})`,
  });

  const [box] = stage.boxes;
  if (box === undefined) {
    throw new Error("The stage has no box for the piece");
  }
  const holder = document.createElement(around.holder === "List" ? "ul" : "div");
  if (around.holder === "List") {
    holder.setAttribute("role", "list");
  }
  Object.assign(holder.style, {
    position: "absolute",
    left: px(box.x),
    top: px(box.y),
    width: px(box.width),
    // NOTE: a list of pieces runs one way, as a shelf's row does.
    ...(around.holder === "List" ? { display: "flex" } : {}),
  });

  ground.append(holder);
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
      if (!(ground instanceof HTMLElement)) {
        throw new Error("The stage is not in the document");
      }
      return ground;
    },
  );
};
