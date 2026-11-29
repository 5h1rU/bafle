import type { Html } from "@effect/ui/html";
import { AppRoute } from "../routes.ts";

// A LINK WITHIN THE APP

// Every internal anchor (navigation rule 2): the route's address, so that a
// link can be opened in a new tab, copied or read aloud as one, and a plain
// press that is only an intention. The shell hears it (`ClickedLink`) and
// holds the page on screen until the destination can take the screen; only
// then does the URL move (`Router.push` in `App.ts`).
//
// NOTE: the BrowserRouter follows any anchor its routes parse, at once
// (`@effect/ui/src/html/BrowserRouter.ts:478-513`), and skips a click whose
// default was already prevented (`:505`). An element's handler runs in the
// container's capture phase, before the Router's listener on the document
// (`html/internal/dom.ts:723`), and `preventDefault` cancels the click only
// when the handler returns a message (`View.ts:122-149`): so a modified
// click (a new tab, a new window, a download) returns nothing and reaches
// the browser untouched. Spike 5a (`test/ui/spikes/appLink.test.ts`).

/** A click the app handles itself: the primary button, with no modifier key. */
const isPlainClick = (click: Html.PointerPayload): boolean =>
  click.button === 0 && !click.meta && !click.ctrl && !click.shift && !click.alt;

/** An anchor to `route`, whose plain press says `onLink(route)`. The caller adds its look and its words. */
export const AppLink = <M>(h: Html.H<M>, route: AppRoute, onLink: (route: AppRoute) => M) =>
  h.a
    .attr("href", AppRoute.print(route))
    .on("click", (click) => (isPlainClick(click) ? onLink(route) : undefined), {
      preventDefault: true,
    });
