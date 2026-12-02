import { UiSchema } from "effect/ui";
import type { Renderer } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { afterEach, describe, expect, test } from "vite-plus/test";

// Spike 5b (`EFFECT_UI_MIGRATION.md`, answer 2; navigation rule 9): going
// back to a page finds it as it was left, the very `<img>` it painted and
// the box scrolled where it stood. The shell writes every page on every
// render, each inside a keyed place that is `hidden` and `inert` while it is
// not on screen. Effect UI's `h.keepAlive`, which took the page off screen
// out of the document and lost its scroll, was the other way, and the plan
// ruled it out; Effect UI dropped it in effect 4.2.0. The real browser is
// needed, since only a real document lays out a box that scrolls.

/** A PNG of one pixel, so that nothing is asked of the network. */
const PICTURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const PageName = Schema.Literals(["A", "B"]);
type PageName = typeof PageName.Type;

/** A page: a box of a fixed height that scrolls, with a picture over tall content. */
const Page = Html.component({
  name: "Page",
  props: Schema.Struct({ name: PageName, label: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div
      .attr("data-page", h.props.name)
      .style({ height: "200px", overflow: "auto" })
      .children(
        h.img.attr("src", PICTURE).attr("alt", `Page ${h.props.name}`).style({
          display: "block",
          width: "40px",
          height: "40px",
        }),
        h.p.attr("data-label", h.props.name).children(h.props.label),
        h.div.style({ height: "2000px" }),
      ),
});

const Keeping = Schema.Literals(["HiddenPlace"]);
type Keeping = typeof Keeping.Type;

const ShellMessage = UiSchema.TaggedEnum({
  Showed: { page: PageName },
  Relabelled: { label: Schema.String },
});
type ShellMessage = typeof ShellMessage.Type;

const ShellModel = Schema.Struct({ page: PageName, label: Schema.String });
type ShellModel = typeof ShellModel.Type;

/** The shell: the page on screen, and a label every page is handed. */
const Shell = Html.component({
  name: "Shell",
  props: Schema.Struct({ keeping: Keeping }),
  model: ShellModel,
  message: ShellMessage,
  restore: false,
}).make({
  init: () => ({ page: "A", label: "first" }),
  update: ($, message) =>
    ShellMessage.match(message, {
      Showed: ({ page }) => ({ ...$.model, page }),
      Relabelled: ({ label }) => ({ ...$.model, label }),
    }),
  view: (h, model) => {
    // Both pages written on every render, each in a keyed place that is
    // hidden and inert while it is not on screen.
    const place = (name: PageName) => {
      const away = model.page !== name;
      return h.div
        .key(name)
        .attr("data-place", name)
        .attr("hidden", away ? "" : undefined)
        .attr("inert", away ? "" : undefined)
        .children(Page(h, { key: name, props: { name, label: model.label } }));
    };
    return h.main(place("A"), place("B"));
  },
});

// HARNESS

let scope: Scope.Closeable | undefined;
let container: HTMLElement | undefined;

afterEach(async () => {
  if (scope !== undefined) await Effect.runPromise(Scope.close(scope, Exit.void));
  container?.remove();
  scope = undefined;
  container = undefined;
});

const mountShell = async (
  keeping: Keeping,
): Promise<Renderer.Root<ShellModel, ShellMessage, { keeping: Keeping }>> => {
  const into = document.createElement("div");
  document.body.append(into);
  container = into;
  const opened = await Effect.runPromise(Scope.make());
  scope = opened;
  const root = await Effect.runPromise(
    BrowserHost.mountEffect(Shell, { keeping }, into).pipe(Scope.provide(opened)),
  );
  await settled();
  return root;
};

/** Two frames and a task: the render flush, and what follows it. */
const settled = async (): Promise<void> => {
  await new Promise((done) => requestAnimationFrame(() => done(undefined)));
  await new Promise((done) => requestAnimationFrame(() => done(undefined)));
  await new Promise((done) => setTimeout(done, 0));
};

const boxOf = (name: PageName): HTMLElement | null =>
  container?.querySelector<HTMLElement>(`[data-page="${name}"]`) ?? null;

const labelOf = (name: PageName): string | null =>
  container?.querySelector(`[data-label="${name}"]`)?.textContent ?? null;

/**
 * What going back to A finds: page A shown and scrolled to 300 with its
 * picture painted, then B shown, then A again.
 */
const roundTrip = async (keeping: Keeping) => {
  const root = await mountShell(keeping);
  const box = boxOf("A");
  if (box === null) throw new Error("page A is not drawn");
  const img = box.querySelector("img");
  if (img === null) throw new Error("page A has no picture");
  await img.decode();
  box.scrollTop = 300;
  expect(box.scrollTop).toBe(300);
  expect(img.complete).toBe(true);

  root.send(ShellMessage.Showed({ page: "B" }));
  await settled();
  const away = {
    imgInDocument: img.isConnected,
    boxInDocument: box.isConnected,
    bDrawn: boxOf("B") !== null,
  };

  root.send(ShellMessage.Showed({ page: "A" }));
  await settled();
  const back = boxOf("A");
  return { root, box, img, away, back };
};

// THE TESTS

describe("a page in a hidden place (what the plan uses)", () => {
  test("going back finds the same <img>, painted, and the box scrolled where it was", async () => {
    const { box, img, away, back } = await roundTrip("HiddenPlace");

    // Away, page A stays in the document under its hidden, inert place.
    expect(away).toEqual({ imgInDocument: true, boxInDocument: true, bDrawn: true });

    expect(back).toBe(box);
    expect(back?.querySelector("img")).toBe(img);
    expect(img.isConnected).toBe(true);
    expect(img.complete).toBe(true);
    expect(img.naturalWidth).toBe(1);
    expect(box.scrollTop).toBe(300);
  });

  test("the place is hidden and inert while it is away, and shown again on return", async () => {
    const root = await mountShell("HiddenPlace");
    const placeA = container?.querySelector<HTMLElement>('[data-place="A"]') ?? null;
    const placeB = container?.querySelector<HTMLElement>('[data-place="B"]') ?? null;
    expect(placeA?.hidden).toBe(false);
    expect(placeA?.inert).toBe(false);
    expect(placeB?.hidden).toBe(true);
    expect(placeB?.inert).toBe(true);

    root.send(ShellMessage.Showed({ page: "B" }));
    await settled();
    // The same place elements, patched: no new node at either place.
    expect(container?.querySelector('[data-place="A"]')).toBe(placeA);
    expect(container?.querySelector('[data-place="B"]')).toBe(placeB);
    expect(placeA?.hidden).toBe(true);
    expect(placeA?.inert).toBe(true);
    expect(placeB?.hidden).toBe(false);
  });

  test("a page in a hidden place gets new props while it is hidden", async () => {
    const root = await mountShell("HiddenPlace");
    root.send(ShellMessage.Showed({ page: "B" }));
    await settled();
    const box = boxOf("A");

    root.send(ShellMessage.Relabelled({ label: "second" }));
    await settled();

    expect(container?.querySelector<HTMLElement>('[data-place="A"]')?.hidden).toBe(true);
    expect(labelOf("A")).toBe("second");
    expect(labelOf("B")).toBe("second");
    // Updated in place: the page's box is the one it had before.
    expect(boxOf("A")).toBe(box);
  });
});
