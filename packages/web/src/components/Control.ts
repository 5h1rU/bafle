import { Html } from "effect/ui/html";
import { Button } from "effect/ui/kit";

// CONTROLS

// What the app's controls look like, said once. A control is drawn by one of
// two kinds: a mark alone, or a pill with words. Each kind has a few looks,
// named by where the control stands, and a look is a whole class list: a view
// names the look and adds nothing that would undo it. The one thing a view
// may add is where the control stands among its neighbours (a margin), which
// no look says.
//
// The ring a control shows once the keys have brought the focus to it is the
// style sheet's (`focus-ring` in styles.css): every look has it.
//
// NOTE: each control is a `PressButton`, and is returned as a builder: the
// caller chains the mark or the words with `.children(...)`, and what else the
// control says of itself (what it opens, that it is lit, the id the focus is
// given back by) with `.attr(...)`.

/**
 * A button that sends its message on a press: a ui-kit `Button`, which writes
 * `type="button"`, that is also in the order of focus by its own word
 * (`tabindex="0"`). Safari leaves a button out of the order the Tab key goes
 * by unless it says so, or the listener has asked it to take every item.
 */
// NOTE: the app's ordinary controls are drawn with this one. The other
// buttons are the triggers of the menus and of Home's popover, which are the
// kit's own and have no such word; the handles of the queue's songs and of the
// player's sheet, which say it themselves; the one that reloads an app that
// has stopped; and the arrows that turn a row, which are out of that order.
//
// NOTE: a control that is not to be pressed for now (`isDisabled`) says so
// with `aria-disabled` and stays in the order of focus: the focus is not taken
// from it by what it waits for.
export const PressButton = <M>(h: Html.H<M>, onPress: M, isDisabled = false) =>
  Button(h, {
    props: { disabled: isDisabled, focusableWhenDisabled: true },
    onPress,
  }).attr("tabindex", "0");

/**
 * Where a control that is a mark alone stands.
 *
 * - `OnPage`: at the end of a row, or of a page's title. It answers a press
 *   over the whole of its place, a finger wide, and lights a smaller circle
 *   within it: what stands beside it is hard against that place, and a
 *   circle the size of the place would touch it.
 * - `OnSheet`: under the expanded player's controls. Lit while what it opens
 *   is open.
 * - `OnIsland`: on the island of a desktop's screen, before its transport.
 *   Smaller and squarer than the three that play, so those stay the ones
 *   seen first. Lit while what it opens is open.
 * - `OnPanel`: at the head of a panel, on a disc of its own: what closes it.
 * - `OnNotice`: at the end of a notice, with no ground until a pointer is on it.
 */
export type IconControlLook = "OnPage" | "OnSheet" | "OnIsland" | "OnPanel" | "OnNotice";

const ICON_CONTROL_CLASS = "flex cursor-pointer items-center justify-center";

const ICON_CONTROL_LOOKS: Readonly<Record<IconControlLook, string>> = {
  // NOTE: the circle is a piece of its own behind the mark (`before`).
  OnPage:
    "relative isolate size-11 shrink-0 touch-manipulation rounded-full text-muted before:absolute before:inset-1.5 before:-z-10 before:rounded-full before:content-[''] hover:text-ink hover:before:bg-panel focus-ring-inset active:before:bg-tile data-[open]:text-ink data-[open]:before:bg-tile",
  // NOTE: lit as what it opens comes, and unlit at once when that is closed:
  // a control that took its time to go out read as one still open.
  OnSheet:
    "size-11 touch-manipulation rounded-full text-muted focus-ring active:bg-tile data-lit:bg-accent-wash data-lit:text-accent data-lit:transition-[background-color,color] data-lit:duration-120",
  OnIsland:
    "size-8.5 rounded-[0.625rem] text-island-muted transition-[background-color,color] duration-120 hover:bg-on-island/10 hover:text-on-island focus-ring active:bg-on-island/10 active:text-on-island data-lit:bg-on-island/15 data-lit:text-on-island",
  OnPanel:
    "size-8 touch-manipulation rounded-full bg-tile text-muted transition-[color] duration-120 hover:text-ink focus-ring active:bg-line active:text-ink",
  OnNotice:
    "size-8 shrink-0 touch-manipulation rounded-full text-muted hover:bg-tile hover:text-ink focus-ring active:bg-tile active:text-ink",
};

/**
 * The class list of a control that is a mark alone, for a component that
 * draws its own button and asks only for its look (a menu, a popover).
 */
export const iconControlClass = (look: IconControlLook): string =>
  Html.classNames(ICON_CONTROL_CLASS, ICON_CONTROL_LOOKS[look]);

/**
 * A control that is a mark alone, named for whoever cannot see the mark.
 * The caller gives it the mark, and whatever is said beside it without
 * being seen, as its children.
 */
export const IconButton = <M>(
  h: Html.H<M>,
  options: Readonly<{ look: IconControlLook; label: string; onPress: M }>,
) =>
  PressButton(h, options.onPress)
    .attr("aria-label", options.label)
    .class(iconControlClass(options.look));

/**
 * How a pill with words is drawn: filled with the accent, for the one thing
 * a place is for; outlined, for what else can be done there; or as words
 * alone, underlined, where there is no room for a pill.
 */
export type PillLook = "Filled" | "Outlined" | "Words";

/** How much room a pill takes: as tall as a finger is wide, with a mark before its words, or only as tall as its words need. */
export type PillSize = "Tall" | "Short";

// NOTE: a filled pill answers a press as the player's controls do: it gives a
// little at once and comes back on the island's spring, and under reduced
// motion it only darkens.
const PILL_CLASS = "cursor-pointer rounded-full text-sm font-semibold";

const PILL_LOOKS: Readonly<Record<PillLook, string>> = {
  Filled:
    "bg-accent text-on-accent hover:opacity-90 focus-ring motion-safe:transition-[scale] motion-safe:duration-(--dock-out) motion-safe:ease-(--ease-island-out) motion-safe:active:scale-[0.97] motion-safe:active:duration-85 motion-safe:active:ease-[ease-out] motion-reduce:active:brightness-90",
  Outlined: "border border-line text-ink hover:bg-panel focus-ring active:bg-tile",
  Words: "text-accent underline underline-offset-2 hover:no-underline focus-ring",
};

// NOTE: an outlined pill is set a little closer on a phone's screen: two of
// them stand in one line beside a track's page's control that plays ("How it
// looks and installs", 12).
const PILL_SIZES: Readonly<Record<PillSize, Readonly<Record<PillLook, string>>>> = {
  Tall: {
    Filled: "inline-flex h-11 min-w-28 touch-manipulation items-center justify-center gap-2 px-5",
    Outlined:
      "inline-flex h-11 shrink-0 touch-manipulation items-center justify-center gap-2 px-3 whitespace-nowrap sm:px-4",
    Words: "inline-flex h-11 touch-manipulation items-center justify-center gap-2 px-2",
  },
  Short: {
    Filled: "px-4 py-2",
    Outlined: "px-4 py-2",
    Words: "shrink-0 px-2 py-1.5 whitespace-nowrap",
  },
};

/** The class list of a pill, for what is a pill and not a button: a link that looks like one. */
export const pillClass = (look: PillLook, size: PillSize): string =>
  Html.classNames(PILL_CLASS, PILL_SIZES[size][look], PILL_LOOKS[look]);

/**
 * A pill with words, and a mark before them where it has one, which the
 * caller gives it as its children. `place` is where it stands among its
 * neighbours, which is the view's to say: a margin and nothing else.
 */
export const Pill = <M>(
  h: Html.H<M>,
  options: Readonly<{ look: PillLook; size: PillSize; onPress: M; place?: string | undefined }>,
) => PressButton(h, options.onPress).class(options.place, pillClass(options.look, options.size));

// A PILL THAT FOLDS

// A filled pill that stands in a line with others, where the line may be too
// short for them all: it is its mark alone, on a disc, until the line is wide
// enough for its words, and a whole pill from there. Which of the two goes by
// the line's own width and not the screen's, so the line says that it is one
// (`FOLDING_LINE_CLASS`, a container) and the pill and its words read it.

/** What the line a folding pill stands in says of itself: its width is what the pill folds by. */
export const FOLDING_LINE_CLASS = "@container/line";

const FOLDING_PILL_CLASS =
  "inline-flex h-11 w-11 shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-full bg-accent text-sm font-semibold text-on-accent hover:opacity-90 focus-ring motion-safe:transition-[scale] motion-safe:duration-(--dock-out) motion-safe:ease-(--ease-island-out) motion-safe:active:scale-[0.97] motion-safe:active:duration-85 motion-safe:active:ease-[ease-out] motion-reduce:active:brightness-90 @md/line:w-auto @md/line:min-w-28 @md/line:px-5";

/**
 * A filled pill that is its mark alone where its line is short. `label` is
 * what it is called to whoever cannot see it, folded or whole. The caller
 * gives it the mark and its words (`FoldingWords`) as its children.
 */
export const FoldingPill = <M>(h: Html.H<M>, options: Readonly<{ label: string; onPress: M }>) =>
  PressButton(h, options.onPress).attr("aria-label", options.label).class(FOLDING_PILL_CLASS);

/** The words of a folding pill: there only where the line has the room for them. */
export const FoldingWords = <M>(h: Html.H<M>, words: string) =>
  h.span.class("hidden @md/line:inline").children(words);
