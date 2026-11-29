import { expect, onTestFinished } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";
import { type Piece, SCREENS, type Scheme, type ScreenName, framed } from "./frame.ts";

import "../../src/styles.css";

// TAKING A PICTURE OF WHAT IS DRAWN

// What every driver of the visual tests does round what it draws: the
// screen's size and the page's colours, the style sheet the app ships, the
// pointer put out of the way, the type the page is set in, and the picture
// taken of the whole screen or of one piece in its frame (`frame.ts`).
// Nothing here knows which framework drew what is pictured: the Foldkit app's
// driver (`draw.ts`) and the Effect UI app's (`test/ui`) both take their
// pictures through it, and are held to the same ones.

export const frameDrawn = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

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

// NOTE: the emulation is the tab's, and outlives the test file: a test of
// another file run after it in the same tab would find motion reduced, and
// a browser that reduces motion starts no view transition. It is put back
// once each picture is taken.
const emulateNothing = (): Promise<unknown> =>
  cdp().send("Emulation.setEmulatedMedia", { features: [] });

/** What a picture is taken of, and how the document is readied for it. */
export type Showing = Readonly<{
  screen: ScreenName;
  scheme: Scheme;
  /** What is done to the document once the drawing is in it, before its picture is taken: a page scrolled, a pointer laid on a row. */
  arrange?: ((root: HTMLElement) => Promise<void> | void) | undefined;
  /** One piece of what is drawn, alone in a frame of its own, in place of the whole screen (`frame.ts`). */
  piece?: Piece | undefined;
}>;

/** What a driver started: whatever it must do to stop drawing when the test is over. */
export type Drawing = Readonly<{ dispose: () => void | Promise<void> }>;

/** What the picture is taken of: the whole screen, or the frame round the one piece. */
const seenOf = (piece: Piece | undefined, root: HTMLElement): Promise<HTMLElement> =>
  piece === undefined ? Promise.resolve(document.body) : framed(piece, root);

/**
 * Readies the document as `showing` says, starts drawing into a container of
 * its own (`start`), waits until what is drawn is there (`drawn`, which gives
 * the element a piece is found under), and compares what is seen with the
 * picture kept under `name`.
 */
export const pictured = async (
  name: string,
  { screen, scheme, arrange, piece }: Showing,
  start: (container: HTMLElement) => Drawing | Promise<Drawing>,
  drawn: (container: HTMLElement) => Promise<HTMLElement>,
): Promise<void> => {
  const { width, height } = SCREENS[screen];

  await page.viewport(width, height);
  await emulate(scheme);

  const container = document.createElement("div");
  container.id = "root";
  document.body.append(container);

  const handle = await start(container);
  onTestFinished(async () => {
    await handle.dispose();
    document.body.replaceChildren();
    await emulateNothing();
  });

  const root = await drawn(container);
  // NOTE: the pointer is one for the whole browser and stays where the test
  // before left it, over whatever is drawn there now. It is put in a corner,
  // on nothing that answers it.
  await userEvent.hover(root, { position: { x: 1, y: 1 } });
  await arrange?.(root);
  await document.fonts.ready;
  await frameDrawn();

  await expect.element(page.elementLocator(await seenOf(piece, root))).toMatchScreenshot(name);
};
