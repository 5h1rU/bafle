import type { Html } from "@effect/ui/html";
import waveform from "../assets/crash-waveform.png?inline";
import { RetryIcon } from "./Icon.ts";
import { saidLanguage } from "../words/languages.ts";
import { type Words, wordsOf } from "../words/words.ts";

// THE PAGE THAT SAYS THE APP STOPPED

// What has the screen when a part of the app fails. It reads nothing of the
// app and says nothing to it. The shell draws it when one of its children
// fails (`stopped` in its Model), the mount when the shell does, and
// `failedLaunch.ts` when nothing was mounted.

// NOTE: clear of what the screen keeps for itself at each edge, and no
// nearer an edge than the page's own margin.
const LAYOUT_CLASS =
  "mx-auto flex min-h-dvh max-w-140 flex-col pt-[max(clamp(1.5rem,6.5dvh,3.5rem),env(safe-area-inset-top))] pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(2rem,env(safe-area-inset-bottom))] pl-[max(1.25rem,env(safe-area-inset-left))]";

/** Bafle's mark, in the colour of the name it stands before: the mark is cut out of that colour. */
const SPEAKER_CLASS =
  "ml-1 h-8 w-6 bg-current mask-[url(/icons/monochrome.svg)] mask-center mask-no-repeat mask-size-[3rem_3rem]";

const RELOAD_CLASS =
  "mt-auto flex min-h-[3.625rem] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-crash-orchid px-5 py-2 text-2xl font-semibold tracking-title text-crash-canvas hover:brightness-95 active:brightness-90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-crash-orchid";

/** The page that says the app stopped, and the one way on from it: reloading. */
// The stopped signal has the same night palette in either colour scheme.
export const Crash = <M>(h: Html.H<M>, words: Words) =>
  h.main.class("bg-crash-canvas font-sans text-crash-ink antialiased scheme-dark").children(
    h.div.class(LAYOUT_CLASS).children(
      h.p
        .class(
          "flex items-center gap-3 text-[1.625rem] leading-8 font-bold tracking-title text-crash-orchid",
        )
        .children(h.span.attr("aria-hidden", "true").class(SPEAKER_CLASS), "Bafle"),
      h.div
        .class("mt-[clamp(2rem,13.5dvh,7.25rem)] mb-12")
        .children(
          h.img.attrs({ src: waveform, alt: "" }).class("mb-5 h-auto w-[18.6rem] max-w-full"),
          h.div
            .attr("role", "alert")
            .children(
              h.h1
                .class("text-[2.625rem] leading-[1.1] font-extrabold tracking-title")
                .children(words.crash.title),
              h.p
                .class("mt-1.5 text-[1.375rem] leading-snug text-crash-muted")
                .children(words.crash.reload),
            ),
        ),
      h.button
        .attrs({
          type: "button",
          // NOTE: the app has stopped: no message would be heard. The
          // browser reloads this URL itself, by the one attribute that
          // needs nothing of the app.
          onclick: "location.reload()",
        })
        .class(RELOAD_CLASS)
        .children(RetryIcon(h, "size-10 shrink-0"), words.crash.reloadControl),
    ),
  );

/**
 * The page, shown in the app's place when the shell itself fails: what the
 * mount is given as its `fallback`.
 *
 * NOTE: a root's fallback has no head, and the shell's is gone with it. The
 * drawing under way ends by writing that: the title `index.html` has, over
 * any set as the page is drawn (`sync` in
 * `@effect/ui/src/html/internal/head.ts`). So the document is titled at once,
 * and again in a task of its own, after that drawing.
 */
// NOTE: the shell is gone, and its Model with it, so the page speaks the
// language the document says it is in (`saidLanguage`).
export const CrashFallback = <M>(h: Html.H<M>) => {
  const words = wordsOf(saidLanguage());
  const title = (): void => {
    document.title = words.crash.title;
  };
  title();
  setTimeout(title);
  return Crash(h, words);
};
