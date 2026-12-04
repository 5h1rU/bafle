/**
 * What the document says while a change of page is one the browser has
 * already shown: a move through the history that it drew itself, as the
 * swipe from the screen's edge is drawn. The page it leads to is then in
 * view before the app has drawn it, and whatever the app set moving on
 * drawing it (a page coming in, the navigation's mark going to its item,
 * the dock drawing back) would be seen to happen a second time, after the
 * fact. While this is said, nothing is set moving: the style sheet holds
 * every transition, and what moves by script asks here first.
 *
 * `holdWhatBrowserDrew` says it and takes it back, and `entry.ts` starts it.
 *
 * NOTE: Effect UI holds none of this. It starts no view transition that is
 * asked for while the Router delivers such a move (`publish` in
 * `effect/src/ui/Router.ts`), and the shell asks for its own a microtask
 * after that, when it is told where the move landed
 * (`services/HistoryMoves.ts`). Neither the style sheet's transitions nor
 * what moves by script are Effect UI's to hold.
 */
export const SHOWN_BY_BROWSER_ATTRIBUTE = "data-shown-by-browser";

export const isShownByBrowser = (): boolean =>
  document.documentElement.hasAttribute(SHOWN_BY_BROWSER_ATTRIBUTE);

// NOTE: the app draws the screen that answers the move in a microtask of it,
// and reads how far down a page gone back or forward to stands two frames later
// (`MeasureReturnedPage` in `App.ts`). The navigation may come out or draw
// back for that, and the island with it, whose new width is heard once that
// frame's callbacks are over: so what is said is taken back in the frame after.
// Taken back in the same one, the island was seen to change width after the
// move, and before the page was measured, the whole dock was seen to move.
const FRAMES_HELD = 3;

/**
 * Says on the document that the browser drew a move through the history
 * itself, heard before the Router hears of the move, until the app has drawn
 * the screen that answers it. A page that has to be waited for past that is
 * drawn moving as any page is, since all the browser drew was the page that
 * was held. Returns how to stop.
 *
 * NOTE: the browser says it twice, where it has the Navigation API: on the
 * `navigate` that comes before the move, and on the `popstate` that comes
 * after it. Over that API the Router hears of the move between the two
 * (`services/NavigationHistory.ts`), so the first is the one heard in time;
 * over `window.history` it goes by `popstate`, heard here on the way down,
 * before the Router. Both are listened for, and the second says nothing new.
 *
 * NOTE: it goes by frames and not by a clock: after a swipe from the screen's
 * edge Safari keeps the page from drawing for a third of a second or so. And
 * it waits for no word from the app, since not every move changes the page:
 * one between two entries of one address may not, nor one that changes the
 * fragment alone.
 */
export const holdWhatBrowserDrew = (): (() => void) => {
  const held = { frame: 0 };
  const letGoAfter = (frames: number): void => {
    if (frames === 0) {
      document.documentElement.removeAttribute(SHOWN_BY_BROWSER_ATTRIBUTE);
      return;
    }
    held.frame = requestAnimationFrame(() => letGoAfter(frames - 1));
  };
  const hold = (event: PopStateEvent | NavigateEvent): void => {
    if (!event.hasUAVisualTransition) return;
    document.documentElement.setAttribute(SHOWN_BY_BROWSER_ATTRIBUTE, "");
    cancelAnimationFrame(held.frame);
    letGoAfter(FRAMES_HELD);
  };
  const holdBefore = (event: NavigateEvent): void => {
    if (event.navigationType === "traverse") hold(event);
  };
  const maybeNavigation = "navigation" in window ? window.navigation : undefined;
  window.addEventListener("popstate", hold, { capture: true });
  maybeNavigation?.addEventListener("navigate", holdBefore);
  return () => {
    window.removeEventListener("popstate", hold, { capture: true });
    maybeNavigation?.removeEventListener("navigate", holdBefore);
    cancelAnimationFrame(held.frame);
    letGoAfter(0);
  };
};
