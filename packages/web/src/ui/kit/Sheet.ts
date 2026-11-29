import { Mount, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import {
  type Axis,
  Edge,
  type Swipe,
  contentStyles,
  endMarkStyles,
  followsSwipeStyles,
  overlayStyles,
  scrollerStyles,
  sheetStyles,
  stageStyles,
  startMarkStyles,
  stopStyles,
  stopsStyles,
  swipeOf,
} from "../../sheet/geometry.ts";

// A SHEET

// A piece that comes over the page from an edge, and that the listener sends
// back by swiping it there: the Foldkit app's (`src/sheet/`), as a headless
// component. The swipe is the browser's own scroll, by the same
// `geometry.ts`; this has the box that scrolls, what the scroll needs, what
// follows the swipe, Escape, and the control that closes it. What is drawn
// on it is its consumer's.
//
// It does not keep the focus in, nor hold what is behind it still: whether
// the page behind is to be reached is its consumer's to say, with `inert`.

// PROPS

/**
 * How much of the sheet is on screen, as the document says it: all of it,
 * some of it, or none. It is the one thing a sheet knows that only the
 * document can tell, since the listener's finger moves the sheet without a
 * word to the app.
 */
export const Reach = Schema.Literals(["Whole", "Partly", "Gone"]);
export type Reach = typeof Reach.Type;

/**
 * How the sheet comes to its place as it enters the document: there at once,
 * for whoever brings it on screen some other way, or sliding in from its edge.
 */
export const Entrance = Schema.Literals(["AtRest", "Slides"]);
export type Entrance = typeof Entrance.Type;

/**
 * Keyframes that follow the swipe, written from the sheet gone to the sheet
 * whole, and between which two stops, by default all of the sheet's way.
 */
const FollowsSwipe = Schema.Struct({
  keyframes: Schema.String,
  between: Schema.optional(
    Schema.Struct({ from: Schema.optional(Schema.Int), to: Schema.optional(Schema.Int) }),
  ),
});
type FollowsSwipe = typeof FollowsSwipe.Type;

export const SheetProps = Schema.Struct({
  /** Unique in the document: the sheet's pieces and its timeline are named after it. */
  id: Schema.String,
  /** The edge the sheet stands at and leaves by. The foot, if nothing is said. */
  edge: Schema.optional(Edge),
  /** How it comes in, read as it enters the document. Sliding, if nothing is said. */
  initialEntrance: Schema.optional(Entrance),
  /**
   * Whether it is being sent away: it slides off by its edge, and says `Left`
   * once it is off the screen, as one the listener swiped away does.
   */
  leaving: Schema.optional(Schema.Boolean),
  /** Whether Escape is for something in the sheet for now, a menu open in it or a drag under way. */
  escapeTaken: Schema.optional(Schema.Boolean),
  /**
   * Places short of whole where the sheet comes to rest, each given as how
   * much of the sheet is then seen: any CSS length, a share being of the
   * sheet. The sheet opens to the first. Each is drawn with `stop`.
   */
  stops: Schema.optional(Schema.Array(Schema.String)),
  /**
   * Whether the sheet is drawn on past its edge, so that a scroll stretched
   * beyond the sheet's whole place shows more sheet and not what is behind it.
   */
  continuesPastEdge: Schema.optional(Schema.Boolean),
  /** Keyframes for the sheet itself to follow the swipe with. */
  sheetFollows: Schema.optional(FollowsSwipe),
  /** Keyframes for the backdrop: how it comes as the sheet does. */
  backdropFollows: Schema.optional(FollowsSwipe),
});
export type SheetProps = typeof SheetProps.Type;

// MODEL

export const SheetModel = Schema.Struct({
  reach: Reach,
  /** Escape has asked for it to go: held down, or pressed again before it has gone, it asks no more. */
  dismissedByKeyboard: Schema.Boolean,
});
export type SheetModel = typeof SheetModel.Type;

// MESSAGES

export const SheetMessage = UiSchema.TaggedEnum({
  /** The document's word on how much of the sheet is on screen. */
  ChangedReach: { reach: Reach },
  PressedEscape: {},
  ClickedClose: {},
});
export type SheetMessage = typeof SheetMessage.Type;

/** What the listener asked for the sheet to go with. */
export const CloseReason = Schema.Literals(["Escape", "CloseControl"]);
export type CloseReason = typeof CloseReason.Type;

/**
 * What a sheet tells its parent. `Left`: it is off the screen, swiped away
 * by the listener or sent away with `leaving`, and can be taken out of the
 * document with nothing to see. `RequestedClose`: the listener asked for it
 * to go, and it is still where it was: its parent sends it away, with
 * `leaving` or in a way of its own.
 */
export const SheetEvents = UiSchema.TaggedEnum({
  Reached: { reach: Reach },
  Left: {},
  RequestedClose: { reason: CloseReason },
});
export type SheetEvents = typeof SheetEvents.Type;

// MOUNT

// The sheet's side of the document. The swipe itself needs nothing from
// here: it is a scroll. What is done here is what a scroll cannot do by
// itself: put the box where the sheet is whole as it enters the document,
// since a box that scrolls starts at its start; tell the Model how much of
// the sheet is on screen; and send the sheet away when the app asks.

/** Marks the piece the sheet is drawn in, what is in the sheet, and its stops. */
const OVERLAY_ATTRIBUTE = "data-sheet-overlay";
const CONTENT_ATTRIBUTE = "data-sheet-content";
const STOP_ATTRIBUTE = "data-sheet-stop";

/**
 * The share of the sheet on screen from which it is taken to be whole. Not
 * all of it: the sheet's size and its place's come out of the same lengths
 * and can still differ by a fraction of a pixel once each is laid out, and a
 * sheet at rest would then never be whole.
 */
const WHOLE_FROM = 0.99;

const prefersLessMotion = (): boolean =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** One screen along the axis, in pixels: the box is two. */
const screenPixels = (scroller: HTMLElement, axis: Axis): number =>
  (axis === "y" ? scroller.clientHeight : scroller.clientWidth) / 2;

const scrollTo = (scroller: HTMLElement, axis: Axis, pixels: number, isSmooth: boolean): void => {
  const behavior: ScrollBehavior = isSmooth && !prefersLessMotion() ? "smooth" : "instant";
  scroller.scrollTo(axis === "y" ? { top: pixels, behavior } : { left: pixels, behavior });
};

const pixelsOf = (length: string): number => {
  const parsed = Number.parseFloat(length);
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * Where the box is scrolled to with a stop at rest: the stop's edge, moved by
 * the margin it snaps with, at the edge of the box it snaps to.
 */
const stopPixels = (scroller: HTMLElement, stop: Element, { axis, leavesByEnd }: Swipe): number => {
  const stopBox = stop.getBoundingClientRect();
  const scrollerBox = scroller.getBoundingClientRect();
  const style = getComputedStyle(stop);
  if (axis === "y") {
    return leavesByEnd
      ? stopBox.top - scrollerBox.top + scroller.scrollTop - pixelsOf(style.scrollMarginTop)
      : stopBox.bottom -
          scrollerBox.top +
          scroller.scrollTop +
          pixelsOf(style.scrollMarginBottom) -
          scroller.clientHeight;
  }
  return leavesByEnd
    ? stopBox.left - scrollerBox.left + scroller.scrollLeft - pixelsOf(style.scrollMarginLeft)
    : stopBox.right -
        scrollerBox.left +
        scroller.scrollLeft +
        pixelsOf(style.scrollMarginRight) -
        scroller.clientWidth;
};

/** Where the sheet opens to: its first stop when it has stops, or whole. */
const openPixels = (scroller: HTMLElement, swipe: Swipe): number =>
  Option.match(Option.fromNullishOr(scroller.querySelector(`[${STOP_ATTRIBUTE}]`)), {
    onNone: () => swipe.wholeAt * screenPixels(scroller, swipe.axis),
    onSome: (stop) => stopPixels(scroller, stop, swipe),
  });

/**
 * Bring the sheet to where it opens. A sheet that is whole where the scroll
 * starts is first put where it is gone, and slid in on the next frame: both
 * in one task can leave a browser at the place jumped to.
 */
const enter = (scroller: HTMLElement, swipe: Swipe, entrance: Entrance): (() => void) => {
  const { axis, goneAt } = swipe;
  if (entrance === "AtRest") {
    scrollTo(scroller, axis, openPixels(scroller, swipe), false);
    return () => undefined;
  }
  if (goneAt === 0) {
    scrollTo(scroller, axis, openPixels(scroller, swipe), true);
    return () => undefined;
  }
  scrollTo(scroller, axis, goneAt * screenPixels(scroller, axis), false);
  const frame = requestAnimationFrame(() =>
    scrollTo(scroller, axis, openPixels(scroller, swipe), true),
  );
  return () => cancelAnimationFrame(frame);
};

/**
 * Slides the sheet off the screen by its edge (the Foldkit app's `SlideAway`
 * Command). Nothing is said when it has gone: the document says so itself,
 * as it does of a sheet the listener swiped away.
 */
const slideAway = (scroller: HTMLElement, { axis, goneAt }: Swipe): void =>
  scrollTo(scroller, axis, goneAt * screenPixels(scroller, axis), true);

/** Tells how much of the sheet is on screen, each time that changes. */
const watchReach = (scroller: HTMLElement, told: (reach: Reach) => void): (() => void) => {
  const seen = { is: false };
  const watcher = new IntersectionObserver(
    (entries) => {
      const share = entries.at(-1)?.intersectionRatio ?? 0;
      const reach: Reach = share >= WHOLE_FROM ? "Whole" : share > 0 ? "Partly" : "Gone";
      seen.is ||= share > 0;
      if (reach !== "Gone" || seen.is) told(reach);
    },
    { root: scroller.closest(`[${OVERLAY_ATTRIBUTE}]`), threshold: [0, WHOLE_FROM] },
  );
  const content = scroller.querySelector(`[${CONTENT_ATTRIBUTE}]`);
  if (content !== null) watcher.observe(content);
  return () => watcher.disconnect();
};

/**
 * Bound to the box that scrolls. As the sheet enters the document it brings
 * it to where it opens, and from then on tells how much of the sheet is on
 * screen: all of it, some of it, or none. None is told only of a sheet that
 * has been seen, so one sliding in from off the screen is not taken for one
 * swiped away. A sheet that is to leave is slid away.
 */
// NOTE: nothing is done as the listener lets go of a sheet on its way out.
// It once was: the box was held where it stood and its owner told, so that
// the owner could take the sheet from there. On a phone the box could not be
// held: let go, it runs on by itself ahead of what the page knows of it, and
// the sheet was seen to jump back to the top of the screen before it went.
// Let go, a sheet goes on off the screen by the browser's own scroll, which
// is the one thing that moves it, and `Gone` is told when it has.
export const FollowSheet = Mount.makeStream(
  "FollowSheet",
  { args: { edge: Edge, entrance: Entrance, leaving: Schema.Boolean } },
  (scroller: HTMLElement, { edge, entrance }, changes) =>
    Stream.callback<Reach>((queue) =>
      Effect.gen(function* () {
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            const cancelEntrance = enter(scroller, swipeOf(edge), entrance);
            const stopWatching = watchReach(scroller, (reach) => Queue.offerUnsafe(queue, reach));
            return () => {
              cancelEntrance();
              stopWatching();
            };
          }),
          (release) => Effect.sync(release),
        );
        yield* Stream.runForEach(changes, (now) =>
          Effect.sync(() => {
            if (now.leaving) slideAway(scroller, swipeOf(now.edge));
          }),
        );
        return yield* Effect.never;
      }),
    ),
);

// THE SHEET

/** What a sheet is drawn by, with what was left unsaid filled in. */
const settingsOf = (props: SheetProps) => ({
  id: props.id,
  edge: props.edge ?? "Bottom",
  entrance: props.initialEntrance ?? "Slides",
  leaving: props.leaving ?? false,
  stops: props.stops ?? [],
  continuesPastEdge: props.continuesPastEdge ?? false,
});

/** An animation's styles that follow the swipe, for a piece that has keyframes to follow it with. */
const followsStyles = (props: SheetProps, follows: FollowsSwipe | undefined) => {
  const { id, edge, stops } = settingsOf(props);
  return follows === undefined
    ? {}
    : followsSwipeStyles(id, swipeOf(edge), follows.keyframes, stops, {
        ...(follows.between?.from === undefined ? {} : { from: follows.between.from }),
        ...(follows.between?.to === undefined ? {} : { to: follows.between.to }),
      });
};

/**
 * A sheet's parts, to be drawn in this order:
 *
 * - `overlay`, all of it: its place in the page is the consumer's to say.
 *   - `backdrop`, over what is behind the sheet.
 *   - `scroller`, the box that scrolls.
 *     - `startMark`, then `stage`, which holds the sheet and says what room
 *       is left around it, then `endMark`: the marks are empty, and are what
 *       the box snaps to.
 *       - `sheet`, the piece that travels, with `content` in it, one element
 *         that fills it: it is what the document watches to say how much of
 *         the sheet is on screen. For a sheet with stops, `stopsBox` is in it
 *         too, with one `stop(element, shown)` for each of them.
 *
 * `closeControl` is a button that asks for the sheet to go. `reach` is how
 * much of the sheet is on screen, and `isWhole` whether all of it is: what
 * is in a sheet should scroll only then, since short of whole a swipe on it
 * moves the sheet.
 *
 * NOTE: every part but `closeControl` carries an inline style: it is given
 * classes, and no style of its own.
 *
 * NOTE: the stage leaves some room on the side the sheet comes in from. With
 * none, a sheet that has slid off touches the edge of the screen, and an
 * `IntersectionObserver` does not tell that from one partly on it.
 */
export const Sheet = Html.component({
  name: "Sheet",
  props: SheetProps,
  model: SheetModel,
  message: SheetMessage,
  events: SheetEvents,
  restore: false,
}).make({
  init: ($) => ({
    reach: settingsOf($.props).entrance === "AtRest" ? ("Whole" as const) : ("Gone" as const),
    dismissedByKeyboard: false,
  }),
  update: {
    ChangedReach: ($, { reach }) => {
      if (reach === $.model.reach) return $.model;
      const reached = $.evolve({ reach }).emit(SheetEvents.Reached({ reach }));
      return reach === "Gone" ? reached.emit(SheetEvents.Left()) : reached;
    },
    PressedEscape: ($) =>
      $.model.dismissedByKeyboard || $.props.escapeTaken === true
        ? $.model
        : $.evolve({ dismissedByKeyboard: true }).emit(
            SheetEvents.RequestedClose({ reason: "Escape" }),
          ),
    ClickedClose: ($) => $.emit(SheetEvents.RequestedClose({ reason: "CloseControl" })),
  },
  // NOTE: heard on the document, so that it is heard wherever the focus is.
  // What is open in the sheet and closes by Escape hears it too: one that
  // took the key has said so on it (`defaultPrevented`, which `shortcuts`
  // skips), and one that has yet to is why `escapeTaken` is asked for.
  subscriptions: ({ props }) =>
    props.escapeTaken === true
      ? []
      : [
          HtmlSubscription.shortcuts([
            {
              key: "Escape",
              message: SheetMessage.PressedEscape(),
              whileTyping: true,
              whileModal: true,
            },
          ]),
        ],
  parts: (p, { reach }) => {
    const { id, edge, entrance, leaving, continuesPastEdge } = settingsOf(p.props);
    const swipe = swipeOf(edge);
    return {
      reach,
      isWhole: reach === "Whole",
      overlay: p.part("div", (b) =>
        b
          .attrs({ id, [OVERLAY_ATTRIBUTE]: "", "data-edge": edge, "data-reach": reach })
          .style(overlayStyles(id)),
      ),
      backdrop: p.part("div", (b) =>
        b.style({
          position: "absolute",
          inset: "0",
          ...followsStyles(p.props, p.props.backdropFollows),
        }),
      ),
      scroller: p.part("div", (b) =>
        b
          .attr("id", `${id}-scroller`)
          .style(scrollerStyles(swipe))
          .onMount(
            FollowSheet({ edge, entrance, leaving }).pipe(
              Mount.map((reached) => SheetMessage.ChangedReach({ reach: reached })),
            ),
          ),
      ),
      startMark: p.part("div", (b) => b.style(startMarkStyles(swipe))),
      stage: p.part("div", (b) => b.style(stageStyles(edge))),
      endMark: p.part("div", (b) => b.style(endMarkStyles(swipe))),
      sheet: p.part(["div", "section"], (b) =>
        b.style({
          ...sheetStyles(edge, continuesPastEdge),
          ...followsStyles(p.props, p.props.sheetFollows),
        }),
      ),
      content: p.part("div", (b) => b.attr(CONTENT_ATTRIBUTE, "").style(contentStyles(id, swipe))),
      stopsBox: p.part("div", (b) => b.style(stopsStyles(edge, continuesPastEdge))),
      stop: p.part("div", (b, shown: string) =>
        b.attr(STOP_ATTRIBUTE, "").style(stopStyles(shown, swipe)),
      ),
      closeControl: p.part("button", (b) =>
        b.attr("type", "button").on("click", SheetMessage.ClickedClose()),
      ),
    };
  },
});
