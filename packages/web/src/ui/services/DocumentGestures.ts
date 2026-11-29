import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { SEARCH_FIELD_BOX_ATTRIBUTE, SEARCH_FIELD_ID, isPageId } from "../view/documentIds.ts";
import { channel, fromEvent } from "./streams.ts";

// DOCUMENT GESTURES

// What the listener does to the document that no element of the app hears:
// a page scrolling, a finger laid on the screen, the way they reach the app
// (keys or a pointer), a finger dragging under Search's field. The Foldkit
// app reads them off the document by hand in `src/subscription.ts`; here
// they are a service, since a Subscription's source is "a service or the
// clock, never a captured global" (`@effect/ui/src/Subscription.ts:11-13`),
// and the two moments the dock is told of (`wentDown`, `reachedTop`) are
// built from it by the same rules, ported from that module as they are.

/** Where a page stands: which page, and how far down from its top. */
export type PagePosition = Readonly<{ pageId: string; top: number }>;

/** How the listener reaches the app: the ring of the focus is drawn only for the keys. */
export const InputMethod = Schema.Literals(["Keyboard", "Pointer"]);
export type InputMethod = typeof InputMethod.Type;

/**
 * The document as the listener moves it. Each stream tells what happens
 * from the moment it starts until it ends, and nothing from before.
 */
export class DocumentGestures extends Context.Service<
  DocumentGestures,
  {
    /** Where a page stands, each time one of the pages scrolls. A scroll inside a page, a shelf moving sideways, is not the page's. */
    readonly pagePositions: Stream.Stream<PagePosition>;
    /** A finger laid on the screen. */
    readonly touches: Stream.Stream<void>;
    /**
     * Where a page stands now, read off the document: what a scroll would
     * say of it. A page not in the document stands at its top.
     */
    readonly pagePosition: (pageId: string) => Effect.Effect<PagePosition>;
    /**
     * The way the listener reached the app, each time they do: a key, a
     * click the keys made, or a press or a wheel. Said each time, changed or
     * not (`inputMethodChanges`).
     */
    readonly inputMethods: Stream.Stream<InputMethod>;
    /**
     * A finger dragging the page while Search's field has the focus,
     * anywhere but on the field's own box.
     */
    readonly dragsUnderSearchField: Stream.Stream<void>;
  }
>()("bafle/DocumentGestures") {}

// WHAT THE DOCK IS TOLD

/** How far down a page has to go, from the highest point it was seen at, before the navigation draws back. */
export const DRAWS_BACK_AFTER_PIXELS = 48;

/** How near its top a page has to be for the navigation to come out again. */
export const TOP_WITHIN_PIXELS = 16;

/** How long a page has to keep still for the scroll that was moving it to be over. */
export const SCROLL_ENDS_AFTER = Duration.millis(150);

/**
 * Follows a page down. The highest point is where the page stood when the
 * following began, or any higher point it has been at since: another page
 * is a new start. The page has gone down once it stands far enough below it.
 */
export const followDown = (
  highest: PagePosition,
  position: PagePosition,
): readonly [highest: PagePosition, hasGoneDown: boolean] => {
  const nextHighest =
    highest.pageId === position.pageId && highest.top <= position.top ? highest : position;
  return [nextHighest, position.top - nextHighest.top > DRAWS_BACK_AFTER_PIXELS];
};

export const isAtTop = (position: PagePosition): boolean => position.top <= TOP_WITHIN_PIXELS;

// NOTE: a scroll says where a page is, never where it was: one turn of a
// wheel or one press of Space moves a page further than the whole distance
// watched for, in a single event. So the following starts from where the
// page on screen stands, read off the document.
/** The page going down from where it stands now: told each time it stands far enough below its highest point. */
const followingDown = (pageId: string): Stream.Stream<void, never, DocumentGestures> =>
  Stream.unwrap(
    Effect.gen(function* () {
      const gestures = yield* DocumentGestures;
      const standing = yield* gestures.pagePosition(pageId);
      return gestures.pagePositions.pipe(
        Stream.mapAccum(
          () => standing,
          (highest, position) => {
            const [nextHighest, hasGoneDown] = followDown(highest, position);
            return [nextHighest, hasGoneDown ? [undefined] : []] as const;
          },
        ),
      );
    }),
  );

/**
 * The scroll under way has come to its end: no page has moved for a moment,
 * or the listener has laid a finger on the screen again. Told once. A page
 * that is standing still says so after that same moment.
 */
const scrollUnderWayEnds: Stream.Stream<boolean, never, DocumentGestures> = Stream.unwrap(
  Effect.map(DocumentGestures, (gestures) =>
    Stream.merge(
      Stream.map(gestures.touches, () => true),
      Stream.concat(
        Stream.make(true),
        Stream.map(gestures.pagePositions, () => true),
      ).pipe(Stream.debounce(SCROLL_ENDS_AFTER)),
    ).pipe(Stream.take(1)),
  ),
);

/**
 * While the navigation is whole: the page on screen has gone down far
 * enough for it to draw back, told each time it has.
 */
// NOTE: the navigation is out in the middle of a page only because the
// listener pressed its circle, and they may have pressed it while the page
// was still running on from a flick. That run is not a wish to send the
// navigation away again: it was under way before the press. So the following
// waits for it to end, and starts from where the page has come to rest. At
// the top of a page there is nothing to wait for: the navigation came out by
// the page getting there, and the next way down is the listener's.
export const wentDown = (pageId: string): Stream.Stream<void, never, DocumentGestures> =>
  Stream.unwrap(
    Effect.gen(function* () {
      const gestures = yield* DocumentGestures;
      const standing = yield* gestures.pagePosition(pageId);
      return isAtTop(standing)
        ? followingDown(pageId)
        : Stream.flatMap(scrollUnderWayEnds, () => followingDown(pageId));
    }),
  );

/**
 * While the navigation is drawn back: the page on screen has reached its
 * top, told each time it is there.
 */
// NOTE: only the page on screen. A page kept behind it is still in the
// document, and one that scrolls there (a browser putting it back as it
// draws it, or the app bringing a row of it into view) brought the menu out
// over a page scrolled far down.
export const reachedTop = (pageId: string): Stream.Stream<void, never, DocumentGestures> =>
  Stream.unwrap(
    Effect.map(DocumentGestures, (gestures) =>
      gestures.pagePositions.pipe(
        Stream.filter((position) => position.pageId === pageId && isAtTop(position)),
        Stream.map(() => undefined),
      ),
    ),
  );

/**
 * A finger dragging Search's page while its field has the focus, anywhere
 * but on the field's own box: the listener has gone from typing to reading.
 */
export const searchFieldDrags: Stream.Stream<void, never, DocumentGestures> = Stream.unwrap(
  Effect.map(DocumentGestures, (gestures) => gestures.dragsUnderSearchField),
);

/** The way the listener reaches the app, told when it changes from the last told. */
export const inputMethodChanges: Stream.Stream<InputMethod, never, DocumentGestures> =
  Stream.unwrap(Effect.map(DocumentGestures, (gestures) => Stream.changes(gestures.inputMethods)));

// THE BROWSER

/**
 * Where a page stands, kept within what it can scroll: a phone lets a page
 * be pulled past its ends and springs it back, and the way back from above
 * the top is no scroll down.
 */
const positionOf = (page: HTMLElement): PagePosition => {
  const furthest = Math.max(0, page.scrollHeight - page.clientHeight);
  return { pageId: page.id, top: Math.min(furthest, Math.max(0, page.scrollTop)) };
};

const CAPTURE: AddEventListenerOptions = { capture: true, passive: true };

/** The document's gestures, heard on `document` as each stream starts. */
export const make = (document: () => Document): typeof DocumentGestures.Service => {
  // NOTE: scroll events do not bubble, so the pages are heard from the
  // document on the way down to them.
  const pagePositions = fromEvent(document, "scroll", CAPTURE, ({ target }) =>
    target instanceof HTMLElement && isPageId(target.id)
      ? Option.some(positionOf(target))
      : Option.none(),
  );

  const touches = fromEvent(document, "touchstart", CAPTURE, () => Option.some(undefined));

  const pagePosition = (pageId: string): Effect.Effect<PagePosition> =>
    Effect.sync(() => {
      const page = document().getElementById(pageId);
      return page === null ? { pageId, top: 0 } : positionOf(page);
    });

  // NOTE: a click the keys made (Enter or Space on a button) is a trusted
  // click with no count of presses; one a pointer made counts at least one.
  const inputBy = (type: "keydown" | "pointerdown" | "wheel" | "click", method: InputMethod) =>
    fromEvent(document, type, CAPTURE, (event) =>
      type !== "click" || (event instanceof MouseEvent && event.isTrusted && event.detail === 0)
        ? Option.some(method)
        : Option.none(),
    );

  const inputMethods = Stream.mergeAll(
    [
      inputBy("keydown", "Keyboard"),
      inputBy("click", "Keyboard"),
      inputBy("pointerdown", "Pointer"),
      inputBy("wheel", "Pointer"),
    ],
    { concurrency: "unbounded" },
  );

  // NOTE: it is the finger's drag that is heard and not the page's scroll.
  // The app scrolls the page itself, to its top when the field goes up to
  // the page's head, and that must not take the focus from a listener still
  // typing. A drag within the field's box is the listener moving through
  // what they typed, and is not told.
  const dragsUnderSearchField = fromEvent(document, "touchmove", CAPTURE, ({ target }) => {
    const field = document().getElementById(SEARCH_FIELD_ID);
    const isOnField =
      target instanceof Element && target.closest(`[data-${SEARCH_FIELD_BOX_ATTRIBUTE}]`) !== null;
    return field !== null && document().activeElement === field && !isOnField
      ? Option.some(undefined)
      : Option.none();
  });

  return { pagePositions, touches, pagePosition, inputMethods, dragsUnderSearchField };
};

/** The gestures made on the page's own document. */
export const layer: Layer.Layer<DocumentGestures> = Layer.succeed(
  DocumentGestures,
  make(() => globalThis.document),
);

// THE FAKE

/** Gestures a test makes by hand, and the Layer that hands them to the app. */
export interface DocumentGesturesFake {
  readonly layer: Layer.Layer<DocumentGestures>;
  /**
   * A page scrolls to `top`: its position is told, and is where it stands
   * from then on. A page's scroll is always within what it can scroll: the
   * browser's Layer keeps it there, and a test gives one that is.
   */
  readonly scroll: (pageId: string, top: number) => void;
  /** A page stands at `top` with nothing told, as a page does before anyone listens. */
  readonly standAt: (pageId: string, top: number) => void;
  readonly touch: () => void;
  readonly reach: (method: InputMethod) => void;
  readonly dragUnderSearchField: () => void;
  /** How many of the streams are running, each by its name: what the app is listening to. */
  readonly listening: () => Readonly<{
    pagePositions: number;
    touches: number;
    inputMethods: number;
    dragsUnderSearchField: number;
  }>;
}

export const makeFake = (): DocumentGesturesFake => {
  const standing = new Map<string, number>();
  const pagePositions = channel<PagePosition>();
  const touches = channel<void>();
  const inputMethods = channel<InputMethod>();
  const drags = channel<void>();
  const service: typeof DocumentGestures.Service = {
    pagePositions: pagePositions.stream,
    touches: touches.stream,
    pagePosition: (pageId) => Effect.sync(() => ({ pageId, top: standing.get(pageId) ?? 0 })),
    inputMethods: inputMethods.stream,
    dragsUnderSearchField: drags.stream,
  };
  return {
    layer: Layer.succeed(DocumentGestures, service),
    scroll: (pageId, top) => {
      standing.set(pageId, top);
      pagePositions.push({ pageId, top });
    },
    standAt: (pageId, top) => {
      standing.set(pageId, top);
    },
    touch: () => void touches.push(undefined),
    reach: (method) => void inputMethods.push(method),
    dragUnderSearchField: () => void drags.push(undefined),
    listening: () => ({
      pagePositions: pagePositions.listening(),
      touches: touches.listening(),
      inputMethods: inputMethods.listening(),
      dragsUnderSearchField: drags.listening(),
    }),
  };
};
