import { describe as effectDescribe, it } from "@effect/vitest";
import { UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import { HtmlScene } from "@effect/ui/html/testing";
import { Locator, Story } from "@effect/ui/testing";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { afterEach, describe, expect, test } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { FollowSheet, Reach, Sheet, SheetEvents, type SheetProps } from "../../src/ui/kit/Sheet.ts";

import "../../src/styles.css";

// THE SHEET

// What the Foldkit app's `test/sheet.test.ts` holds of a sheet's Model, held
// of the Effect UI `Sheet`: what it keeps and tells, as a story of its parts
// and a scene of the whole of it, and then what its Mount does, in the real
// document. Its geometry is the Foldkit app's own, and so are the tests of
// that (`test/sheet.test.ts`).

const PLAYER: SheetProps = { id: "player", initialEntrance: "AtRest" };

const follows = (leaving = false) => FollowSheet({ edge: "Bottom", entrance: "AtRest", leaving });

/** A sheet drawn with nothing on it but its close control. */
const scene = (props: SheetProps) =>
  HtmlScene.make(Sheet, props, {
    elements: Html,
    view: (sheet, h) =>
      sheet
        .overlay(h.div)
        .children(
          sheet.backdrop(h.div),
          sheet
            .scroller(h.div)
            .children(
              sheet.startMark(h.div),
              sheet
                .stage(h.div)
                .children(
                  sheet
                    .sheet(h.section)
                    .children(
                      sheet.closeControl(h.button).children("Close"),
                      sheet.content(h.div).children(sheet.isWhole ? "Whole" : "Short of whole"),
                    ),
                ),
              sheet.endMark(h.div),
            ),
        ),
  });

const overlay = Locator.attr("data-sheet-overlay", "");
const closeControl = Locator.tag("button");

describe("a sheet, as a story", () => {
  const partsOf = (reach: Reach) =>
    Story.parts(Sheet, { model: { reach, dismissedByKeyboard: false }, props: PLAYER });

  test("says how much of it is on screen, and that it is whole only when all of it is", () => {
    expect(partsOf("Whole")).toMatchObject({ reach: "Whole", isWhole: true });
    expect(partsOf("Partly")).toMatchObject({ reach: "Partly", isWhole: false });
    expect(partsOf("Gone")).toMatchObject({ reach: "Gone", isWhole: false });
  });
});

effectDescribe("a sheet, as a scene", () => {
  it.effect("stands at the foot unless told otherwise, and slides in", () =>
    Effect.gen(function* () {
      const s = yield* scene({ id: "cart" });
      s.expect(overlay)
        .toHaveAttributes({ id: "cart", "data-edge": "Bottom", "data-reach": "Gone" })
        .expectMount(FollowSheet({ edge: "Bottom", entrance: "Slides", leaving: false }));
    }),
  );

  it.effect("brought on screen some other way, is whole from the start", () =>
    Effect.gen(function* () {
      const s = yield* scene(PLAYER);
      s.expect(overlay)
        .toHaveAttributes({ "data-reach": "Whole" })
        .expect(Locator.text("Whole"))
        .toExist()
        .expectMount(follows());
    }),
  );

  it.effect("tells each change of how much of it is on screen, and once that it has left", () =>
    Effect.gen(function* () {
      const s = yield* scene(PLAYER);
      s.expectMount(follows())
        // A word that changes nothing is no news.
        .mounted(FollowSheet, "Whole")
        .expectNone()
        .mounted(FollowSheet, "Partly")
        .emitted(SheetEvents.Reached({ reach: "Partly" }))
        .expect(Locator.text("Short of whole"))
        .toExist()
        // It may yet come back.
        .mounted(FollowSheet, "Whole")
        .emitted(SheetEvents.Reached({ reach: "Whole" }))
        .mounted(FollowSheet, "Gone")
        .emitted(SheetEvents.Reached({ reach: "Gone" }))
        .emitted(SheetEvents.Left())
        .mounted(FollowSheet, "Gone")
        .expectNone();
    }),
  );

  it.effect("its close control asks for it to go, and moves nothing", () =>
    Effect.gen(function* () {
      const s = yield* scene(PLAYER);
      s.expectMount(follows())
        .click(closeControl)
        .emitted(SheetEvents.RequestedClose({ reason: "CloseControl" }))
        .expect(overlay)
        .toHaveAttributes({ "data-reach": "Whole" });
    }),
  );

  it.effect(
    "Escape asks for it to go, wherever the focus is, and once however often it is pressed",
    () =>
      Effect.gen(function* () {
        const s = yield* scene(PLAYER);
        s.expectMount(follows())
          .fireDocument("keydown", { key: "Escape" })
          .emitted(SheetEvents.RequestedClose({ reason: "Escape" }))
          .fireDocument("keydown", { key: "Escape" })
          .expectNone();
      }),
  );

  it.effect(
    "leaves alone an Escape that something in it has taken, and any while something would",
    () =>
      Effect.gen(function* () {
        const heard = yield* scene(PLAYER);
        heard
          .expectMount(follows())
          .fireDocument("keydown", { key: "Escape", defaultPrevented: true })
          .expectIgnored();
        const taken = yield* scene({ ...PLAYER, escapeTaken: true });
        taken.expectMount(follows());
        expect(taken.subscriptions).toEqual([]);
      }),
  );
});

// THE SHEET IN THE DOCUMENT

const HolderMessage = UiSchema.TaggedEnum({
  Reached: { reach: Reach },
  Left: {},
  RequestedClose: {},
});

/** What holds a sheet: it is told to leave when its control is pressed, and notes what it says. */
const Holder = Html.component({
  name: "Holder",
  props: Schema.Struct({ entrance: Schema.Literals(["AtRest", "Slides"]) }),
  model: Schema.Struct({ leaving: Schema.Boolean, said: Schema.Array(Schema.String) }),
  message: HolderMessage,
  restore: false,
}).make({
  init: () => ({ leaving: false, said: [] }),
  update: {
    Reached: ($, { reach }) => $.evolve({ said: (said) => [...said, reach] }),
    Left: ($) => $.evolve({ said: (said) => [...said, "Left"] }),
    RequestedClose: ($) => $.evolve({ leaving: true }),
  },
  view: (h, model) =>
    h.div.style({ position: "fixed", inset: "0" }).children(
      Sheet(h, {
        props: { id: "held", initialEntrance: h.props.entrance, leaving: model.leaving },
        onEmit: {
          Reached: ({ reach }) => HolderMessage.Reached({ reach }),
          Left: () => HolderMessage.Left(),
          RequestedClose: () => HolderMessage.RequestedClose(),
        },
        view: (sheet) =>
          sheet.overlay(h.div).children(
            sheet.backdrop(h.div),
            sheet.scroller(h.div).children(
              sheet.startMark(h.div),
              sheet
                .stage(h.div)
                .class("pt-3")
                .children(
                  sheet
                    .sheet(h.section)
                    .class("h-full w-full")
                    .children(
                      sheet.closeControl(h.button).class("absolute").children("Close"),
                      sheet.content(h.div),
                    ),
                ),
              sheet.endMark(h.div),
            ),
          ),
      }),
    ),
});

let close: () => Promise<void> = () => Promise.resolve();

afterEach(() => close());

/** A few frames: long enough for the document to have told of the sheet as it entered. */
const entered = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 150));

/** A sheet in the document, and what it has said. */
const held = async (entrance: "AtRest" | "Slides"): Promise<() => ReadonlyArray<string>> => {
  const container = document.createElement("div");
  document.body.append(container);
  const scope = Effect.runSync(Scope.make());
  const root = await Effect.runPromise(
    BrowserHost.mountEffect(Holder, { entrance }, container, { head: false }).pipe(
      Scope.provide(scope),
    ),
  );
  close = async () => {
    await Effect.runPromise(Scope.close(scope, Exit.void));
    container.remove();
  };
  return () => root.model()?.said ?? [];
};

const scroller = (): HTMLElement => {
  const found = document.getElementById("held-scroller");
  if (found === null) throw new Error("No box to swipe");
  return found;
};

/** The box scrolled as far as it goes: the sheet whole, for one that leaves by the foot. */
const wholeAt = (): number => scroller().scrollHeight - scroller().clientHeight;

describe("a sheet, in the document", () => {
  test("at rest, is where it is whole as it enters, and says nothing of that", async () => {
    const said = await held("AtRest");
    expect(wholeAt()).toBeGreaterThan(0);
    expect(scroller().scrollTop).toBe(wholeAt());
    await entered();
    expect(scroller().scrollTop).toBe(wholeAt());
    expect(said()).toEqual([]);
  });

  test("sliding in, comes to where it is whole, and is not taken for one swiped away", async () => {
    const said = await held("Slides");
    await expect.poll(() => said().at(-1)).toBe("Whole");
    expect(said()).not.toContain("Gone");
  });

  test("scrolled off the screen, says it has left", async () => {
    const said = await held("AtRest");
    await entered();
    scroller().scrollTo({ top: 0, behavior: "instant" });
    await expect.poll(said).toEqual(["Gone", "Left"]);
  });

  test("sent away, slides off by its edge, and says it has left as one swiped away does", async () => {
    const said = await held("AtRest");
    await entered();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => said().at(-1), { timeout: 4000 }).toBe("Left");
    await expect.poll(() => scroller().scrollTop).toBe(0);
  });
});
