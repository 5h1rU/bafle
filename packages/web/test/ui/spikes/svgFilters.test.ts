import type { View } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { describe, expect, test, vi } from "vite-plus/test";

// Spike 5d (`EFFECT_UI_MIGRATION.md`): the island's glow is an
// `feGaussianBlur` (`player/island/figure.ts`). The installed @effect/ui
// creates an element in the SVG namespace only when its tag is in `svgTags`
// (`html/internal/dom.ts:771-772`), and that list has no `fe*` tag
// (`html/internal/elements.ts:4-30`), so `patches/@effect__ui@0.0.0.patch`
// adds `feGaussianBlur` to it, with its builder and attributes on `h`.
//
// Each test mounts a component in the real browser and draws what it built:
// the SVG is serialized and drawn on a canvas, and a pixel just outside a
// sharp black square says whether the square was blurred.

const SVG = "http://www.w3.org/2000/svg";
const XHTML = "http://www.w3.org/1999/xhtml";

/** The square is 20 across at 10; the pixel read is 2 outside its left edge. */
const SIZE = 40;
const OUTSIDE = { x: 8, y: 20 } as const;
const INSIDE = { x: 20, y: 20 } as const;

/** A sharp black square drawn through the filter `primitive` is in. */
const filtered = <M>(h: Html.H<M>, primitive: View.Content<M>) =>
  h.svg
    .attrs({ width: String(SIZE), height: String(SIZE), viewBox: `0 0 ${SIZE} ${SIZE}` })
    .children(
      h.defs(
        h.filter
          .attrs({ id: "spike-blur", x: "-50%", y: "-50%", width: "200%", height: "200%" })
          .children(primitive),
      ),
      h.rect.attrs({
        x: "10",
        y: "10",
        width: "20",
        height: "20",
        fill: "black",
        filter: "url(#spike-blur)",
      }),
    );

/** The blur built with `h`'s own builder, as the island builds it. */
const Blurred = Html.component({
  name: "Blurred",
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => filtered(h, h.feGaussianBlur.attr("stdDeviation", "4")),
});

/**
 * A primitive that blurs just the same, by a tag the patch does not add:
 * what the island's blur was before the patch.
 */
const Unlisted = Html.component({
  name: "Unlisted",
  model: Schema.Struct({}),
  message: Schema.Never,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => filtered(h, h.el("feDropShadow").attrs({ dx: "0", dy: "0", stdDeviation: "4" })),
});

/** The alpha drawn at each point when `svg` is serialized and drawn as an image. */
const alphasOf = async (
  svg: SVGSVGElement,
  points: ReadonlyArray<{ readonly x: number; readonly y: number }>,
): Promise<ReadonlyArray<number>> => {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    new XMLSerializer().serializeToString(svg),
  )}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("No 2D context");
  context.drawImage(image, 0, 0);
  return points.map(({ x, y }) => context.getImageData(x, y, 1, 1).data[3] ?? 0);
};

type Drawn = {
  readonly primitive: Element;
  readonly alphas: { readonly inside: number; readonly outside: number };
};

/** Mounts `component` in the document and reads what it drew, while it is mounted. */
const drawnBy = (component: typeof Blurred | typeof Unlisted): Promise<Drawn> =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const container = document.createElement("div");
        document.body.append(container);
        yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
        yield* BrowserHost.mountEffect(component, {}, container, { head: false });
        return yield* Effect.promise(async () => {
          const svg = await vi.waitFor(() => {
            const found = container.querySelector("svg");
            if (!(found instanceof SVGSVGElement)) throw new Error("Not drawn yet");
            return found;
          });
          const primitive = svg.querySelector("filter")?.firstElementChild;
          if (primitive === null || primitive === undefined) throw new Error("No primitive");
          const [inside = 0, outside = 0] = await alphasOf(svg, [INSIDE, OUTSIDE]);
          return { primitive, alphas: { inside, outside } };
        });
      }),
    ),
  );

/** What a blur that works is: an SVG primitive that draws the square soft-edged. */
const expectBlurs = ({ primitive, alphas }: Drawn): void => {
  expect(primitive.namespaceURI).toBe(SVG);
  expect(primitive.getAttribute("stdDeviation")).toBe("4");
  // The square's middle is drawn, nearly whole (σ 4 takes a little of it).
  expect(alphas.inside).toBeGreaterThan(240);
  // A sharp square leaves 0 here; σ 4 two pixels out covers about 31%.
  expect(alphas.outside).toBeGreaterThan(40);
  expect(alphas.outside).toBeLessThan(160);
};

describe("an SVG filter built with h", () => {
  test("h.feGaussianBlur is an SVG primitive, and the square it filters is blurred", async () => {
    const drawn = await drawnBy(Blurred);
    const { primitive } = drawn;
    if (!(primitive instanceof SVGFEGaussianBlurElement)) {
      throw new Error(`Built as ${primitive.constructor.name} in ${primitive.namespaceURI}`);
    }
    expect(primitive.stdDeviationX.baseVal).toBe(4);
    expectBlurs(drawn);
  });

  test("a primitive whose tag is not in svgTags is HTML, and filters nothing out", async () => {
    const { primitive, alphas } = await drawnBy(Unlisted);
    expect(primitive.namespaceURI).toBe(XHTML);
    expect(primitive).toBeInstanceOf(HTMLUnknownElement);
    // An HTML element's attribute names are folded to lower case.
    expect(primitive.getAttributeNames()).toEqual(["dx", "dy", "stddeviation"]);
    // A filter with no primitive of its own draws its element as nothing.
    expect(alphas).toEqual({ inside: 0, outside: 0 });
  });

  // The check the first test makes, made of the second: it fails, so it can.
  test.fails("the blur's check fails for a primitive whose tag is not in svgTags", async () => {
    expectBlurs(await drawnBy(Unlisted));
  });
});
