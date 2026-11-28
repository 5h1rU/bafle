import type { Html } from "@effect/ui/html";
import type { CatalogError } from "../catalog/CatalogError.ts";
import { Pill } from "./Control.ts";
import { reason } from "./Feedback.ts";
import { RetryIcon } from "./Icon.ts";

// A PAGE THAT COULD NOT LOAD

// What stands where a page's content would be when the catalog could not be
// asked for it and it has nothing to show (navigation rule 6): the Foldkit
// app's (`failureView` in `src/view/feedback.ts`), with its class lists
// whole and the same words.

/** A bar of the signal: where it stands across, and its two ends. */
type SignalBar = readonly [x: number, top: number, bottom: number];

// The signal as the design draws it (`design/artwork/bafle-waveform.png`,
// 650 by 238): a burst that sounds, in the middle, and on either side of it
// what fades, down to dots where it is cut. A bar whose two ends are one
// place is a dot, since its ends are round.
const SOUNDING: ReadonlyArray<SignalBar> = [
  [90, 100, 163],
  [110, 60, 190],
  [130, 25, 213],
  [150, 6, 230],
  [170, 25, 213],
  [189, 53, 190],
  [211, 82, 165],
  [232, 100, 160],
];

const FADING: ReadonlyArray<SignalBar> = [
  [9, 112, 170],
  [29, 97, 185],
  [49, 83, 190],
  [69, 97, 172],
  [255, 122, 168],
  [277, 135, 182],
  [298, 135, 190],
  [318, 127, 182],
  [338, 110, 163],
  [359, 101, 155],
  [379, 109, 153],
  [400, 123, 155],
  [421, 132, 155],
  [443, 134, 155],
  [464, 134, 153],
  [486, 140, 150],
  ...Array.from({ length: 7 }, (_, dot): SignalBar => [508 + dot * 22, 146, 146]),
];

const signalPath = (bars: ReadonlyArray<SignalBar>): string =>
  bars.map(([x, top, bottom]) => `M${x} ${top}V${bottom}`).join("");

/** The signal, cut: what stands over a page that could not reach the catalog. */
const LostSignal = <M>(h: Html.H<M>) =>
  h.svg
    .attrs({
      "aria-hidden": "true",
      xmlns: "http://www.w3.org/2000/svg",
      fill: "none",
      viewBox: "0 0 650 238",
      "stroke-width": "9",
    })
    .class("h-18 w-auto")
    .children(
      h.path
        .attrs({ "stroke-linecap": "round", d: signalPath(FADING) })
        .class("stroke-signal-fade"),
      h.path.attrs({ "stroke-linecap": "round", d: signalPath(SOUNDING) }).class("stroke-signal"),
    );

/**
 * Where a failure is said. A page says it as the whole of what it shows; the
 * face of a song's details, in the expanded player, says it in a part of the
 * sheet, under a low head and over the deck, where the page's way would not fit.
 */
export type FailurePlace = "Page" | "Face";

// NOTE: the room left is the screen's height less what stands over it (the
// page's top and its title's row) and the room at its foot (`--page-foot`).
// Search's field takes that row, so it is the same there.
const PAGE_FAILURE_CLASS =
  "flex min-h-[calc(100dvh-var(--page-foot)-5rem)] flex-col items-center justify-center gap-6 py-8 text-center";

/**
 * A page that could not load and has nothing to show: said where its content
 * would be. On a page, that is the middle of the room the page has left under
 * its head, over the signal cut short. Only the words are the alert; the
 * button stays an ordinary control, which says `onTryAgain`.
 */
export const Failure = <M>(
  h: Html.H<M>,
  options: Readonly<{ what: string; error: CatalogError; place: FailurePlace; onTryAgain: M }>,
) => {
  const { what, error, onTryAgain } = options;
  return options.place === "Page"
    ? h.div
        .class(PAGE_FAILURE_CLASS)
        .children(
          LostSignal(h),
          h.div
            .attr("role", "alert")
            .children(
              h.p
                .class("text-3xl font-bold tracking-tight text-balance md:text-4xl")
                .children(`${what} could not load.`),
              h.p.class("mt-2 text-pretty text-muted").children(reason(error)),
            ),
          Pill(h, { look: "Filled", size: "Tall", onPress: onTryAgain }).children(
            RetryIcon(h, "size-4.5"),
            "Try again",
          ),
        )
    : h.div
        .class("mt-8 max-w-md rounded-2xl border border-line bg-panel p-6")
        .children(
          h.div
            .attr("role", "alert")
            .children(
              h.p.class("font-semibold").children(`${what} could not load.`),
              h.p.class("mt-1 text-sm text-muted").children(reason(error)),
            ),
          Pill(h, { look: "Filled", size: "Short", onPress: onTryAgain, place: "mt-4" }).children(
            "Try again",
          ),
        );
};
