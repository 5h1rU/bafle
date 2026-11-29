import { describe as effectDescribe, it } from "@effect/vitest";
import { UiSchema } from "@effect/ui";
import { BrowserHost, Html, HtmlCommand } from "@effect/ui/html";
import { HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { afterEach, describe, expect, test } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import {
  CARRIED_FROM_PIXELS,
  FollowHandles,
  QueueReorder,
  QueueReorderEvents,
  QueueReorderMessage,
} from "../../src/ui/kit/QueueReorder.ts";

import "../../src/styles.css";

// A LIST WHOSE ITEMS ARE MOVED BY THEIR HANDLES

// What the Foldkit app's stories hold of the queue's songs carried and moved
// with the keys (`test/player.story.test.ts`), held of the Effect UI
// `QueueReorder`: what each move marks and what it says, told as a scene of
// the whole of it, and then what its Mount makes of a pointer, and the keys,
// in the real document.

const { Carried, PutDown, GaveUp } = QueueReorderMessage;
const { Reordered } = QueueReorderEvents;

const ITEMS = ["a", "b", "c"];

const scene = () =>
  Effect.map(
    HtmlScene.make(
      QueueReorder,
      { items: ITEMS },
      {
        elements: Html,
        view: (reorder, h) =>
          h.div.children(
            reorder
              .list(h.ol)
              .children(
                ITEMS.map((id) =>
                  reorder
                    .item(h.li.key(id), id)
                    .children(reorder.handle(h.button, id).children(`Move ${id}`)),
                ),
              ),
            reorder.carried === undefined
              ? undefined
              : reorder.ghost(h.div).children(`Carrying ${reorder.carried}`),
          ),
      },
    ),
    (s) => s.expectMount(FollowHandles()),
  );

type Scene = Effect.Success<ReturnType<typeof scene>>;

/** What each item says of the move: itself moved, and where the one moved would be put down. */
const marks = (s: Scene): ReadonlyArray<string> =>
  s
    .all(Locator.tag("li"))
    .map(({ attrs }) =>
      [attrs?.["data-moved"] === undefined ? [] : ["moved"], attrs?.["data-put"] ?? []]
        .flat()
        .join(" "),
    );

const handle = (id: string) => Locator.attr("data-reorder-handle", id);

/** A press no pointer made, as Enter, Space and assistive technology make one. */
const ACTIVATED = {
  button: 0,
  x: 0,
  y: 0,
  shift: false,
  ctrl: false,
  alt: false,
  meta: false,
  pointerId: -1,
  pointerType: "",
} as const;

effectDescribe("an item carried", () => {
  it.effect("is marked, with a line where it would be put down and a ghost at that height", () =>
    Effect.gen(function* () {
      const s = yield* scene();
      s.mounted(FollowHandles, Carried({ id: "c", y: 40, before: 0 }));
      expect(marks(s)).toEqual(["before", "", "moved"]);
      s.expect(Locator.text("Carrying c"))
        .toHaveAttribute("aria-hidden", "true")
        .expect(Locator.text("Carrying c"))
        .toHaveStyle({ transform: "translate3d(0, 40px, 0)" })
        .mounted(FollowHandles, PutDown())
        .emitted(Reordered({ from: 2, to: 0 }));
      expect(marks(s)).toEqual(["", "", ""]);
      s.expect(Locator.text("Carrying c")).toBeAbsent();
    }),
  );

  it.effect("down past the last is put after it, its place counted without it", () =>
    Effect.gen(function* () {
      const s = yield* scene();
      s.mounted(FollowHandles, Carried({ id: "a", y: 160, before: 3 }));
      expect(marks(s)).toEqual(["moved", "", "after"]);
      s.mounted(FollowHandles, PutDown()).emitted(Reordered({ from: 0, to: 2 }));
    }),
  );

  it.effect("and put down where it was, off the list, or given up, says nothing", () =>
    Effect.gen(function* () {
      const s = yield* scene();
      // Before itself, and before the one after it: both are where it is.
      for (const before of [1, 2]) {
        s.mounted(FollowHandles, Carried({ id: "b", y: 80, before }))
          .mounted(FollowHandles, PutDown())
          .expectNone();
      }
      s.mounted(FollowHandles, Carried({ id: "b", y: 400, before: null }));
      expect(marks(s)).toEqual(["", "moved", ""]);
      s.mounted(FollowHandles, PutDown()).expectNone();
      s.mounted(FollowHandles, Carried({ id: "b", y: 0, before: 0 }))
        .mounted(FollowHandles, GaveUp())
        .expectNone();
      expect(marks(s)).toEqual(["", "", ""]);
    }),
  );

  it.effect("that has left the list is no longer carried, nor is it when it comes back", () =>
    Effect.gen(function* () {
      const s = yield* scene();
      s.mounted(FollowHandles, Carried({ id: "c", y: 40, before: 0 })).props({
        items: ["a", "b"],
      });
      expect(marks(s)).toEqual(["", "", ""]);
      s.subscription("lostItem", QueueReorderMessage.LostItem())
        // What its pointer still says of it is for nothing.
        .mounted(FollowHandles, Carried({ id: "c", y: 60, before: 1 }))
        .props({ items: ITEMS });
      expect(marks(s)).toEqual(["", "", ""]);
      s.mounted(FollowHandles, PutDown()).expectNone();
    }),
  );
});

effectDescribe("an item moved with the keys", () => {
  it.effect(
    "is taken up by its handle, moved by the arrows, Home and End, and put down by it",
    () =>
      Effect.gen(function* () {
        const s = yield* scene();
        s.fire(handle("a"), "click", ACTIVATED);
        s.expect(handle("a")).toHaveAttribute("aria-pressed", "true");
        expect(marks(s)).toEqual(["moved", "before", ""]);
        const brought = { found: true };
        s.keydown(handle("a"), "ArrowDown")
          .expectDefaultPrevented()
          .resolve(HtmlCommand.ScrollIntoView, brought);
        expect(marks(s)).toEqual(["moved", "", "before"]);
        s.keydown(handle("a"), "End").resolve(HtmlCommand.ScrollIntoView, brought);
        expect(marks(s)).toEqual(["moved", "", "after"]);
        // It goes no further than the end.
        s.keydown(handle("a"), "ArrowDown").expectNone();
        s.keydown(handle("a"), "Home").resolve(HtmlCommand.ScrollIntoView, brought);
        s.keydown(handle("a"), "ArrowDown").resolve(HtmlCommand.ScrollIntoView, brought);
        s.fire(handle("a"), "click", ACTIVATED)
          .emitted(Reordered({ from: 0, to: 1 }))
          .resolve(HtmlCommand.Focus, { found: true });
        s.expect(handle("a")).toHaveAttribute("aria-pressed", "false");
        expect(marks(s)).toEqual(["", "", ""]);
      }),
  );

  it.effect("is put down at another item's place by that item's handle", () =>
    Effect.gen(function* () {
      const s = yield* scene();
      s.fire(handle("c"), "click", ACTIVATED)
        .fire(handle("a"), "click", ACTIVATED)
        .emitted(Reordered({ from: 2, to: 0 }))
        .resolve(HtmlCommand.Focus, { found: true });
    }),
  );

  it.effect("is given up by Escape, and by the focus leaving the list", () =>
    Effect.gen(function* () {
      const s = yield* scene();
      s.fire(handle("b"), "click", ACTIVATED)
        .keydown(handle("b"), "Escape")
        .expectDefaultPrevented()
        .expectNone();
      expect(marks(s)).toEqual(["", "", ""]);
      s.fire(handle("b"), "click", ACTIVATED).fire(Locator.tag("ol"), "focusout", {
        within: true,
        disabled: false,
      });
      s.expectIgnored();
      expect(marks(s)).toEqual(["", "moved", "before"]);
      s.fire(Locator.tag("ol"), "focusout", { within: false, disabled: false }).expectNone();
      expect(marks(s)).toEqual(["", "", ""]);
    }),
  );

  it.effect("is not taken up by a press of the pointer", () =>
    Effect.gen(function* () {
      const s = yield* scene();
      s.fire(handle("b"), "click", { ...ACTIVATED, pointerId: 1, pointerType: "touch" });
      s.expectIgnored();
      expect(marks(s)).toEqual(["", "", ""]);
    }),
  );
});

// THE LIST IN THE DOCUMENT

const HolderMessage = UiSchema.TaggedEnum({
  Reordered: { from: Schema.Int, to: Schema.Int },
  PressedEscape: {},
});

/** What holds the order: rows of 40 pixels from the top of the screen, moved as they are said to be. */
const Holder = Html.component({
  name: "Holder",
  props: Schema.Struct({}),
  model: Schema.Struct({ items: Schema.Array(Schema.String) }),
  message: HolderMessage,
  restore: false,
}).make({
  init: () => ({ items: ITEMS }),
  update: {
    Reordered: ($, { from, to }) => {
      const items = [...$.model.items];
      items.splice(to, 0, ...items.splice(from, 1));
      return $.evolve({ items });
    },
    PressedEscape: ($) => $.model,
  },
  view: (h, model) =>
    QueueReorder(h, {
      props: { items: model.items },
      onEmit: { Reordered: ({ from, to }) => HolderMessage.Reordered({ from, to }) },
      view: (reorder) =>
        h.div
          .class("fixed top-0 left-0")
          .children(
            reorder
              .list(h.ol)
              .children(
                model.items.map((id) =>
                  reorder
                    .item(h.li.key(id), id)
                    .class("flex h-10 w-40")
                    .children(reorder.handle(h.button, id).class("h-10 w-10").children(id)),
                ),
              ),
            reorder.carried === undefined
              ? undefined
              : reorder
                  .ghost(h.div)
                  .class("pointer-events-none fixed top-0 left-0 m-0 w-40")
                  .children(reorder.carried),
          ),
    }),
});

let close: () => Promise<void> = () => Promise.resolve();

afterEach(() => close());

const held = async (): Promise<() => ReadonlyArray<string>> => {
  const container = document.createElement("div");
  document.body.append(container);
  const scope = Effect.runSync(Scope.make());
  const root = await Effect.runPromise(
    BrowserHost.mountEffect(Holder, {}, container, { head: false }).pipe(Scope.provide(scope)),
  );
  close = async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void));
    container.remove();
  };
  return () => root.model()?.items ?? [];
};

const handleOf = (id: string): HTMLElement => {
  const found = document.querySelector(`[data-reorder-handle="${id}"]`);
  if (!(found instanceof HTMLElement)) throw new Error(`No handle of ${id}`);
  return found;
};

const ghost = (): HTMLElement | null => document.querySelector("[popover]");

const rested = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 50));

/** A script's own pointer, over the handles' column: the press goes to a handle, and the rest to whatever it is over. */
const pointer = (
  type: string,
  y: number,
  options: Readonly<{ id?: number; x?: number; isPrimary?: boolean }> = {},
) => ({
  on: (target: EventTarget) =>
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        pointerId: options.id ?? 1,
        isPrimary: options.isPrimary ?? true,
        clientX: options.x ?? 20,
        clientY: y,
      }),
    ),
});

describe("a handle, in the document", () => {
  test("held by the mouse, carries its item over the others, which is put down where it is let go", async () => {
    const items = await held();
    await userEvent.dragAndDrop(handleOf("a"), handleOf("c"), {
      targetPosition: { x: 20, y: 30 },
    });
    await expect.poll(items).toEqual(["b", "c", "a"]);
    await expect.poll(ghost).toBeNull();
    // Its place is the first whose middle is under the pointer.
    await userEvent.dragAndDrop(handleOf("a"), handleOf("c"), {
      targetPosition: { x: 20, y: 10 },
    });
    await expect.poll(items).toEqual(["b", "a", "c"]);
    // The pointer is the page's own again.
    expect(document.adoptedStyleSheets).toEqual([]);
  });

  test("only pressed, carries nothing, and from a few pixels on shows the item in the top layer", async () => {
    const items = await held();
    pointer("pointerdown", 100).on(handleOf("c"));
    pointer("pointermove", 100 - (CARRIED_FROM_PIXELS - 1)).on(document.body);
    await rested();
    expect(ghost()).toBeNull();
    pointer("pointermove", 30, { x: 60 }).on(document.body);
    await rested();
    expect(ghost()?.matches(":popover-open")).toBe(true);
    // At the pointer's height, and where the list stands across.
    expect(ghost()?.getBoundingClientRect()).toMatchObject({ x: 0, y: 30 });
    expect(handleOf("b").closest("li")?.dataset["put"]).toBe("before");
    // A second finger takes up nothing, and says nothing of the first.
    pointer("pointerdown", 20, { id: 2, isPrimary: false }).on(handleOf("a"));
    pointer("pointerup", 20, { id: 2, isPrimary: false }).on(document.body);
    await rested();
    expect(ghost()?.textContent).toBe("c");
    pointer("pointerup", 30).on(document.body);
    await rested();
    expect(items()).toEqual(["a", "c", "b"]);
  });

  test("let go off the list, taken from the app or given up with Escape, leaves the order as it was", async () => {
    const items = await held();
    const carry = async (y: number, x?: number): Promise<void> => {
      pointer("pointerdown", 100).on(handleOf("c"));
      pointer("pointermove", y, x === undefined ? {} : { x }).on(document.body);
      await rested();
      expect(ghost()).not.toBeNull();
    };
    await carry(20, 300);
    expect(document.querySelector("[data-put]")).toBeNull();
    pointer("pointerup", 20, { x: 300 }).on(document.body);
    await rested();
    expect(ghost()).toBeNull();

    await carry(20);
    pointer("pointercancel", 20).on(document.body);
    await rested();
    expect(ghost()).toBeNull();

    await carry(20);
    const heard: Array<boolean> = [];
    const hear = (event: KeyboardEvent): void => {
      heard.push(event.defaultPrevented);
    };
    document.addEventListener("keydown", hear);
    await userEvent.keyboard("{Escape}");
    document.removeEventListener("keydown", hear);
    // Whatever else closes by Escape finds it taken.
    expect(heard).toEqual([true]);
    await rested();
    expect(ghost()).toBeNull();
    pointer("pointerup", 20).on(document.body);
    await rested();
    expect(items()).toEqual(ITEMS);
  });

  test("whose pointer was never said to be let go is given up by the next press, and can be taken up again", async () => {
    const items = await held();
    pointer("pointerdown", 100).on(handleOf("c"));
    pointer("pointermove", 20).on(document.body);
    await rested();
    expect(ghost()?.textContent).toBe("c");
    pointer("pointerdown", 20, { id: 2 }).on(handleOf("a"));
    await rested();
    expect(ghost()).toBeNull();
    pointer("pointermove", 90, { id: 2 }).on(document.body);
    await rested();
    expect(ghost()?.textContent).toBe("a");
    pointer("pointerup", 90, { id: 2 }).on(document.body);
    await rested();
    expect(items()).toEqual(["b", "a", "c"]);
    expect(document.adoptedStyleSheets).toEqual([]);
  });

  test("moves its item with the keys, and has the focus where it is put down", async () => {
    const items = await held();
    handleOf("a").focus();
    await userEvent.keyboard("{Enter}{ArrowDown}{ArrowDown}{Enter}");
    await expect.poll(items).toEqual(["b", "c", "a"]);
    await expect.poll(() => document.activeElement).toBe(handleOf("a"));
    expect(handleOf("a").getAttribute("aria-pressed")).toBe("false");
  });
});
