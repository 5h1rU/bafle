import type { Html } from "effect/ui/html";
import { IconButton, Pill, iconControlClass, pillClass } from "./Control.ts";
import { CloseIcon } from "./Icon.ts";
import type { Words } from "../words/words.ts";

// THE NOTICE OVER THE PAGE

// That the device has no connection, or that a page shows what it loaded
// earlier because it could not be refreshed ("How it looks and installs", 11).

/**
 * Why what is on screen may not be what the catalog has now: the browser says
 * there is no connection, Bafle could not be reached, or the catalog did not
 * answer; or why something of the catalog's does not come: it said, checked,
 * that its sound or its pictures are down.
 */
export type NoticeReason =
  | "Offline"
  | "Unreachable"
  | "CatalogUnavailable"
  | "SoundDown"
  | "PicturesDown";

/**
 * What the notice over the page says, and whether it is there to be read:
 * why what is on screen may not be what the catalog has now, whether the
 * page holds what loaded earlier, and whether asking again could work.
 */
export type NoticeOf = Readonly<{
  isShown: boolean;
  reason: NoticeReason;
  holdsEarlier: boolean;
}>;

/**
 * Asking again is for a page that could not be asked, and needs a connection:
 * without one the app asks by itself when it has one again, and what the
 * catalog said is down it checks again by itself.
 */
const canTryAgain = (notice: NoticeOf): boolean =>
  notice.reason === "Unreachable" || notice.reason === "CatalogUnavailable";

const NOTICE_HOLDER_CLASS =
  "pointer-events-none absolute inset-x-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-30 flex justify-center md:inset-x-6 md:top-6";

// NOTE: gone, it goes back up out of sight and is clear, and not hidden: it
// is seen to go, and comes down again from there. Under reduced motion it
// only grows clear and comes back.
const NOTICE_CLASSES: Readonly<Record<"Shown" | "Gone", string>> = {
  Shown:
    "flex max-w-full items-center gap-2 rounded-2xl border border-line bg-panel/90 py-1.5 pr-1.5 pl-4 text-sm shadow-lg backdrop-blur-xl transition-[translate,opacity] duration-300 ease-settle pointer-events-auto translate-y-0 opacity-100",
  Gone: "flex max-w-full items-center gap-2 rounded-2xl border border-line bg-panel/90 py-1.5 pr-1.5 pl-4 text-sm shadow-lg backdrop-blur-xl transition-[translate,opacity] duration-300 ease-settle pointer-events-none -translate-y-[calc(100%+1.5rem)] opacity-0 motion-reduce:translate-y-0",
};

/** What can be done from the notice: try again, while there is a connection to try with, and put it away. */
const Controls = <M>(h: Html.H<M>, words: Words, notice: NoticeOf, onTryAgain: M, onDismiss: M) => [
  canTryAgain(notice)
    ? Pill(h, { look: "Words", size: "Short", onPress: onTryAgain }).children(words.tryAgain)
    : undefined,
  IconButton(h, { look: "OnNotice", label: words.notice.dismiss, onPress: onDismiss }).children(
    CloseIcon(h, "size-4"),
  ),
];

/**
 * The same, as the notice goes: drawn as they were, so that the notice keeps
 * its width on its way out, and no longer controls, since nothing in it can
 * be reached by then.
 */
const ControlsGone = <M>(h: Html.H<M>, words: Words, notice: NoticeOf) => [
  canTryAgain(notice)
    ? h.span.class(pillClass("Words", "Short")).children(words.tryAgain)
    : undefined,
  h.span.class(iconControlClass("OnNotice")).children(CloseIcon(h, "size-4")),
];

/**
 * That the device has no connection, or that a refresh failed behind what
 * is still on screen. It is said over the top of the page, on a piece of
 * its own that takes no room in the page: what is on the page stays where
 * it is when the notice comes and when it goes. It comes down as soon as
 * there is something to say, and goes back up as soon as there is not,
 * saying what it said as it goes. It offers to try again (`onTryAgain`),
 * while there is a connection to try with, and to be put away (`onDismiss`).
 */
// NOTE: it is always in the document, so that it can be seen to come and
// go. Gone, nothing in it can be reached, and nothing in it is heard.
export const Notice = <M>(
  h: Html.H<M>,
  words: Words,
  options: Readonly<{ notice: NoticeOf; onTryAgain: M; onDismiss: M }>,
) => {
  const { notice } = options;
  // NOTE: why a page shows what it loaded earlier, in a few words: there is
  // little room over a page.
  const reasonSaid = words.notice[notice.reason];
  return h.div.class(NOTICE_HOLDER_CLASS).children(
    h.div
      .attrs({
        "data-stale-notice": notice.isShown ? "shown" : "gone",
        inert: notice.isShown ? undefined : "",
        "aria-hidden": notice.isShown ? "false" : "true",
      })
      .class(NOTICE_CLASSES[notice.isShown ? "Shown" : "Gone"])
      .children(
        h.p
          .attr("role", "status")
          .class("min-w-0 text-pretty")
          .children(
            // NOTE: keyed by what it says, so that words said anew while the
            // notice stands grow clear in place of the earlier ones. The
            // paragraph is the live region and stays.
            h.span
              .key(`${notice.reason}-${notice.holdsEarlier}`)
              .class("motion-safe:animate-words-come")
              .children(notice.holdsEarlier ? words.notice.withEarlier(reasonSaid) : reasonSaid),
          ),
        notice.isShown
          ? Controls(h, words, notice, options.onTryAgain, options.onDismiss)
          : ControlsGone(h, words, notice),
      ),
  );
};
