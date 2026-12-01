import * as Effect from "effect/Effect";

// A SCREEN HELD FOR A VIEW TRANSITION

// Between a view transition's start and its update, the browser takes its
// picture of the screen as it is, a frame or so, and the app draws nothing
// meanwhile: the host's hook holds the drawing (`viewTransitions.ts`), and
// Effect UI keeps back the messages that would draw.
//
// NOTE: it does not keep back what a query says. A result a component
// watches is drawn at once, and what is above it, which is waiting to be
// drawn, is drawn first (`renderAbove` in `@effect/ui/src/internal/queryRun.ts`):
// the new screen was then there before the old one had been pictured, and a
// player that closed was seen to slide the page away in place of its sheet.
// So what asks again for a page that takes the screen waits for the page to
// be drawn (`RefreshPage` in `App.ts`). So does what gives the focus
// (`FocusElement`), which would find the old screen's page by the id the two
// have.

const drawing = { done: Promise.resolve() };

/** Says that the drawing of a screen is held, until what this returns is called. */
export const holdScreen = (): (() => void) => {
  let drawn: () => void = () => undefined;
  drawing.done = new Promise<void>((resolve) => {
    drawn = resolve;
  });
  return drawn;
};

/**
 * Waits for the screen a Command was given with to be drawn, where its
 * drawing is held for a view transition.
 *
 * NOTE: a change is drawn, or held, in a microtask of the message that made
 * it. A Command can start before that, so whether it is held is asked a
 * microtask later.
 */
export const screenDrawn: Effect.Effect<void> = Effect.promise(() =>
  Promise.resolve().then(() => drawing.done),
);
