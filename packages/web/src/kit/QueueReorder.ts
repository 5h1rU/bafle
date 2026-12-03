import { Command, type Component, Mount, Subscription, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";
import { ListNavigation } from "effect/ui/kit";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

// A LIST WHOSE ITEMS ARE MOVED BY THEIR HANDLES

// Each item is taken up by its handle and carried to another place, or moved
// there with the keys, as a headless component. ui-kit has none that does it:
// its `SortableList` carries the whole of an item, by the browser's own drag
// and drop, which a finger cannot start. What the keys do is `SortableList`'s.
//
// The order is its consumer's: it is given the items' ids, and says from
// where to where one was put down (`Reordered`). Nothing of the list moves
// meanwhile: what moved would move what the place is measured by.

// PROPS

export const QueueReorderProps = Schema.Struct({
  /** The ids of the items, each once, in the order they are drawn. */
  items: Schema.Array(Schema.String),
});
export type QueueReorderProps = typeof QueueReorderProps.Type;

export const QueueReorderEvents = UiSchema.TaggedEnum({
  /** An item was put down elsewhere: taken out at `from`, it goes back in at `to`. */
  Reordered: { from: Schema.Int, to: Schema.Int },
});
export type QueueReorderEvents = typeof QueueReorderEvents.Type;

// MODEL

const Move = UiSchema.TaggedEnum({
  /**
   * Carried by its handle: how high up the screen the pointer is, and the
   * item it would be put down before, by its place among all of them, the
   * one carried among those. One past the last is the end, and there is none
   * while the pointer is off the list.
   */
  Carried: { id: Schema.String, y: Schema.Number, before: Schema.NullOr(Schema.Int) },
  /** Moved with the keys: the place it would have among the others. */
  Keyed: { id: Schema.String, to: Schema.Int },
});
type Move = typeof Move.Type;

/**
 * What is being moved, and the item last put down by the pointer, which is
 * seen to settle in its new place (`data-landed`). One moved with the keys
 * is not: nothing the keys do is seen to move.
 */
export const QueueReorderModel = Schema.Struct({
  move: Schema.NullOr(Move),
  landed: Schema.NullOr(Schema.String),
});
export type QueueReorderModel = typeof QueueReorderModel.Type;

// MESSAGES

export const QueueReorderMessage = UiSchema.TaggedEnum({
  /** The pointer that holds an item has moved: how high it is, and before which item it is, if it is on the list. */
  Carried: { id: Schema.String, y: Schema.Number, before: Schema.NullOr(Schema.Int) },
  PutDown: {},
  GaveUp: {},
  /** A handle was pressed with the keys, or by assistive technology. */
  ActivatedHandle: { id: Schema.String },
  PressedKey: { key: Schema.String },
  LeftList: {},
  LostItem: {},
});
export type QueueReorderMessage = typeof QueueReorderMessage.Type;

// MOUNT

/** Marks an item's handle, with the item's id: what takes the item up, and what its place is measured by. */
const HANDLE_ATTRIBUTE = "data-reorder-handle";

const LEFT_BUTTON = 0;

/** How far the pointer goes, in pixels, before the item it pressed is carried: any less is a press. */
export const CARRIED_FROM_PIXELS = 5;

/**
 * Before which item the pointer is: the first whose middle is under it, or
 * one past the last. None, while the pointer is not over the list.
 */
const placeUnder = (list: HTMLElement, { clientX, clientY }: PointerEvent): number | null => {
  if (!document.elementsFromPoint(clientX, clientY).includes(list)) return null;
  const handles = Array.from(list.querySelectorAll(`[${HANDLE_ATTRIBUTE}]`));
  const before = handles.findIndex((handle) => {
    const { top, height } = handle.getBoundingClientRect();
    return clientY < top + height / 2;
  });
  return before === -1 ? handles.length : before;
};

/** While a handle is held nothing is selected, and the pointer is a closed hand wherever it goes. */
const holdDocument = (): (() => void) => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    ":root { user-select: none !important; -webkit-user-select: none !important; } * { cursor: grabbing !important; }",
  );
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  return () => {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((each) => each !== sheet);
  };
};

/**
 * Follows the pointer that pressed a handle until it is let go, wherever it
 * goes: it tells where the item is carried, once it is, and how that ended.
 * Escape gives it up, and nothing else hears that Escape.
 */
// NOTE: heard on the document, and not on the handle that has the pointer:
// an item drawn anew elsewhere while it is carried, as the next song's card
// becomes a row, takes its handle out of the document and the pointer's
// capture with it.
const followPointer = (
  list: HTMLElement,
  handle: HTMLElement,
  pressed: PointerEvent,
  say: (message: QueueReorderMessage) => void,
  ended: () => void,
): (() => void) => {
  const id = handle.getAttribute(HANDLE_ATTRIBUTE) ?? "";
  const listeners = new AbortController();
  const letGoOfDocument = holdDocument();
  let isCarried = false;
  // Throws for a pointer the browser does not know, a script's own.
  try {
    handle.setPointerCapture(pressed.pointerId);
  } catch {}

  const stop = (): void => {
    listeners.abort();
    letGoOfDocument();
    ended();
  };
  const end = (message: QueueReorderMessage): void => {
    stop();
    if (isCarried) say(message);
  };
  const ofThePointer =
    (hear: (event: PointerEvent) => void) =>
    (event: PointerEvent): void => {
      if (event.pointerId === pressed.pointerId) hear(event);
    };

  document.addEventListener(
    "pointermove",
    ofThePointer((event) => {
      isCarried ||=
        Math.hypot(event.clientX - pressed.clientX, event.clientY - pressed.clientY) >=
        CARRIED_FROM_PIXELS;
      if (isCarried) {
        const before = placeUnder(list, event);
        say(QueueReorderMessage.Carried({ id, y: event.clientY, before }));
      }
    }),
    { signal: listeners.signal },
  );
  document.addEventListener(
    "pointerup",
    ofThePointer(() => end(QueueReorderMessage.PutDown())),
    { signal: listeners.signal },
  );
  document.addEventListener(
    "pointercancel",
    ofThePointer(() => end(QueueReorderMessage.GaveUp())),
    { signal: listeners.signal },
  );
  // NOTE: a second finger is no primary pointer. A primary one that presses
  // anywhere says that the one followed is gone, though its letting go was
  // never told, as after a context menu: left followed, it would hold the
  // document for good, and no handle could be taken up again.
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (event.isPrimary) end(QueueReorderMessage.GaveUp());
    },
    { capture: true, signal: listeners.signal },
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      end(QueueReorderMessage.GaveUp());
    },
    { capture: true, signal: listeners.signal },
  );
  return stop;
};

/**
 * Bound to the list. It hears the press of a handle, follows the pointer that
 * made it (`followPointer`), and says what comes of that: where the item is
 * carried, that it was put down, or that it was given up. One at a time: a
 * second finger takes up nothing.
 */
// NOTE: all of it is heard here and said by one stream, the place read off
// the document as the pointer moves: what is said is in order, and an item
// let go of is put down where the last of the moves had it.
export const FollowHandles = Mount.makeStream("FollowHandles", {}, (list: HTMLElement) =>
  Stream.callback<QueueReorderMessage>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        let stopFollowing: (() => void) | undefined;
        const press = (event: PointerEvent): void => {
          const handle =
            event.target instanceof Element
              ? event.target.closest<HTMLElement>(`[${HANDLE_ATTRIBUTE}]`)
              : null;
          if (handle === null || event.button !== LEFT_BUTTON || stopFollowing !== undefined) {
            return;
          }
          stopFollowing = followPointer(
            list,
            handle,
            event,
            (message) => Queue.offerUnsafe(queue, message),
            () => {
              stopFollowing = undefined;
            },
          );
        };
        list.addEventListener("pointerdown", press);
        return () => {
          list.removeEventListener("pointerdown", press);
          stopFollowing?.();
        };
      }),
      (release) => Effect.sync(release),
    ).pipe(Effect.andThen(Effect.never)),
  ),
);

// UPDATE

type Update = Component.Update<
  QueueReorderModel,
  QueueReorderMessage,
  QueueReorderEvents,
  QueueReorderProps
>;

const Handle = Html.ref("QueueReorderHandle", "button");

/** The item being moved is put down: nothing is said of one that is where it was. */
const putDown = ($: Update, id: string, to: number, landed: string | null = null) => {
  const from = $.props.items.indexOf(id);
  const settled = $.evolve({ move: null, landed });
  const place = Math.min(to, $.props.items.length - 1);
  return from === -1 || place === from
    ? settled
    : settled.emit(QueueReorderEvents.Reordered({ from, to: place }));
};

/**
 * An item moved with the keys is put down, and its handle has the focus
 * wherever the item now is.
 */
const putDownWithKeys = ($: Update, id: string, to: number) =>
  putDown($, id, to).run(HtmlCommand.Focus.make({ ref: Handle.at(id) }).pipe(Command.asNoop));

/** The place moves by one, and no further than either end, or goes to an end, which is brought into view. */
const step = ($: Update, { id, to }: Extract<Move, { _tag: "Keyed" }>, key: string) => {
  const { items } = $.props;
  const next = ListNavigation.target(key, {
    at: Math.min(to, items.length - 1),
    last: items.length - 1,
    rtl: false,
    loop: "none",
  });
  const landing = next === undefined ? undefined : items[next];
  if (next === undefined || next === to || landing === undefined) return $.model;
  return $.evolve({ move: Move.Keyed({ id, to: next }) }).run(
    HtmlCommand.ScrollIntoView.make({
      ref: Handle.at(landing),
      options: { block: "nearest" },
    }).pipe(Command.asNoop),
  );
};

/** Whether the item being moved is no longer in the list. */
const hasLostItem = ({ move }: QueueReorderModel, { items }: QueueReorderProps): boolean =>
  move !== null && !items.includes(move.id);

const lostItem = Subscription.make("lostItem", Stream.make(QueueReorderMessage.LostItem()));

/**
 * Before which item the one being moved would be put down, were it let go
 * now, by its place in the list as it is drawn, or one past the last. Moved
 * with the keys, its place is counted among the others, so the items from it
 * onwards are one further on.
 */
const putBefore = (move: Move, items: ReadonlyArray<string>): number | null => {
  if (move._tag === "Carried") return move.before;
  const to = Math.min(move.to, items.length - 1);
  return to >= items.indexOf(move.id) ? to + 1 : to;
};

// THE LIST

/**
 * The list's parts:
 *
 * - `list`, round all of the items: the one place an item can be put down in.
 *   - `item(element, id)`, one for each. It says `data-moved` while it is
 *     being moved, and `data-put`, `before` or `after`, where the one moved
 *     would be put down: before it, or, of the last one, after it. The line
 *     that shows it is the consumer's, and takes no room.
 *     - `handle(h.button, id)`, somewhere in it.
 * - `ghost`, drawn while there is a `carried`: the item as it is carried. It
 *   is in the top layer, placed by the screen, and is as far down it as the
 *   pointer that carries it: it goes up and down only. Across, and how it
 *   looks, are the consumer's.
 *
 * `carried` is the id of the item being carried, if one is.
 *
 * Pressed with Enter or Space, a handle takes its item up, the arrows, Home
 * and End move it, and the handle pressed again puts it down. Another item's
 * handle puts it down at that item's place. Escape gives it up, and so does
 * the focus leaving the list.
 *
 * NOTE: the ghost is a popover because what is drawn in the expanded
 * player's sheet is placed by the sheet, and cut by it.
 */
export const QueueReorder = Html.component({
  name: "QueueReorder",
  props: QueueReorderProps,
  model: QueueReorderModel,
  message: QueueReorderMessage,
  events: QueueReorderEvents,
  restore: false,
}).make({
  init: () => ({ move: null, landed: null }),
  update: {
    Carried: ($, carried) =>
      $.props.items.includes(carried.id)
        ? $.evolve({
            move: Move.Carried({ id: carried.id, y: carried.y, before: carried.before }),
            landed: null,
          })
        : $.model,
    PutDown: ($) => {
      const { move } = $.model;
      if (move?._tag !== "Carried") return $.model;
      if (move.before === null) return $.evolve({ move: null });
      // The item itself is among those the place is counted by.
      const from = $.props.items.indexOf(move.id);
      return putDown($, move.id, move.before > from ? move.before - 1 : move.before, move.id);
    },
    GaveUp: ($) => ($.model.move?._tag === "Carried" ? $.evolve({ move: null }) : $.model),
    ActivatedHandle: ($, { id }) => {
      const { move } = $.model;
      const at = $.props.items.indexOf(id);
      if (at === -1) return $.model;
      return move?._tag === "Keyed" && !hasLostItem($.model, $.props)
        ? putDownWithKeys($, move.id, id === move.id ? move.to : at)
        : $.evolve({ move: Move.Keyed({ id, to: at }) });
    },
    PressedKey: ($, { key }) => {
      const { move } = $.model;
      if (move?._tag !== "Keyed") return $.model;
      return key === "Escape" ? $.evolve({ move: null }) : step($, move, key);
    },
    LeftList: ($) => ($.model.move?._tag === "Keyed" ? $.evolve({ move: null }) : $.model),
    // NOTE: forgotten, so that a list that has the item again does not find
    // it still being moved.
    LostItem: ($) => (hasLostItem($.model, $.props) ? $.evolve({ move: null }) : $.model),
  },
  subscriptions: ({ model, props }) => [hasLostItem(model, props) && lostItem],
  parts: (p, model) => {
    const { items } = p.props;
    const move = hasLostItem(model, p.props) ? null : model.move;
    const before = move === null ? null : putBefore(move, items);
    const isKeyed = move?._tag === "Keyed";
    return {
      carried: move?._tag === "Carried" ? move.id : undefined,
      list: p.part(["div", "ol"], (b) => {
        const list = b.onMount(FollowHandles());
        return isKeyed
          ? list.on("focusout", ({ within }) =>
              within ? undefined : QueueReorderMessage.LeftList(),
            )
          : list;
      }),
      item: p.part((b, id: string) =>
        b.attrs({
          "data-moved": move?.id === id ? "" : undefined,
          "data-landed": move === null && model.landed === id ? "" : undefined,
          "data-put":
            before !== null && items[before] === id
              ? "before"
              : before === items.length && items.at(-1) === id
                ? "after"
                : undefined,
        }),
      ),
      // NOTE: a press with the pointer is a click too, and takes nothing up:
      // only one that no pointer made does. A touch that starts on the
      // handle scrolls nothing, so that it can carry the item.
      handle: p.part("button", (b, id: string) => {
        const handle = b
          .attrs({
            type: "button",
            tabindex: "0",
            "aria-pressed": isKeyed && move.id === id ? "true" : "false",
            [HANDLE_ATTRIBUTE]: id,
          })
          .style({
            touchAction: "none",
            userSelect: "none",
            webkitUserSelect: "none",
          })
          .ref(Handle.at(id))
          .on("click", ({ pointerType }) =>
            pointerType === "" ? QueueReorderMessage.ActivatedHandle({ id }) : undefined,
          );
        return isKeyed
          ? handle.on(
              "keydown",
              (pressed) =>
                !pressed.composing && (pressed.key === "Escape" || ListNavigation.isKey(pressed))
                  ? QueueReorderMessage.PressedKey({ key: pressed.key })
                  : undefined,
              { preventDefault: true },
            )
          : handle;
      }),
      ghost: p.part("div", (b) =>
        b
          .attr("aria-hidden", "true")
          .style({
            transform: `translate3d(0, ${move?._tag === "Carried" ? move.y : 0}px, 0)`,
          })
          .popover("manual", true),
      ),
    };
  },
});
