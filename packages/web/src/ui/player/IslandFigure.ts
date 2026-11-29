import type { Html } from "@effect/ui/html";
import { ISLAND_LIGHTS_ATTRIBUTE, LIGHT_LENGTH } from "../../player/island/light.ts";
import { ISLAND_LAYER_ATTRIBUTE, ISLAND_OUTLINE_ATTRIBUTE, PaceLight } from "./islandMounts.ts";
import type { Light } from "./session.ts";

// THE ISLAND'S FIGURE

// What the island is drawn on: one figure whose outline runs round the
// cover, the body, the swell under the main control and the tail that holds
// Next. It is three layers. The shadow is the figure once more, under the
// figure. The figure itself takes the cover's colours near the cover. The
// light lies over the island's pieces, so it is seen all the way round,
// across the rim of the cover too.
//
// None of the paths here says where it goes. The outline depends on how wide
// the island is in the document at that moment, so the Mount
// `DrawFigure` writes it to every path marked as an outline, in the
// frame the width changes. How the layers look, and how the light travels,
// is drawn here; the names its shadow and its light travel under in a view
// transition are said here too, and island.css draws their pictures.
//
// The Foldkit app's (`src/player/island/figure.ts`), its class lists whole.

// The light is made of two things. The glow is a short, wide stroke in a
// layer of its own that is blurred, so it has no edge and spills to both
// sides of the outline. The beam is thin and lies on the outline itself: the
// same stroke laid many times over one stretch, each time shorter and each
// ending at the head, so that it is brightest at the head and thins out
// behind with no gradient, which a stroke cannot have along its length; and
// over its head a few strokes that are almost white. Lengths are in
// hundredths of the whole outline.

const TAIL_LAYERS = 10;

/** What a stroke of the light is: a part of the beam, or of the glow round it. */
type StrokeKind = "Tail" | "HeadFaint" | "Head" | "GlowFar" | "GlowNear";

const STROKE_KINDS: Readonly<Record<StrokeKind, string>> = {
  Tail: "stroke-island-light stroke-2 [stroke-opacity:0.24]",
  HeadFaint: "stroke-island-light-head stroke-2 [stroke-opacity:0.3]",
  Head: "stroke-island-light-head stroke-2 [stroke-opacity:0.6]",
  GlowFar: "stroke-island-light stroke-7 [stroke-opacity:0.5]",
  GlowNear: "stroke-island-light stroke-7 [stroke-opacity:0.9]",
};

// NOTE: where a stroke sets out from is a length, not a bare number. An
// offset takes either, but a browser does not animate from a number to a
// length: it went from the one to the other in a step each second, and the
// light stood still and jumped. Two lengths it does.
const STROKE_CLASS =
  "fill-none [stroke-dashoffset:calc(var(--sets-out)*1px)] [stroke-linecap:round] motion-safe:animate-island-light-travel";

type Stroke = Readonly<{ kind: StrokeKind; length: number; behind: number }>;

const stroke = (kind: StrokeKind, length: number, behind = 0): Stroke => ({ kind, length, behind });

const BEAM: ReadonlyArray<Stroke> = [
  ...Array.from({ length: TAIL_LAYERS }, (_, layer) =>
    stroke("Tail", LIGHT_LENGTH * (1 - layer / TAIL_LAYERS) ** 1.6),
  ),
  stroke("HeadFaint", LIGHT_LENGTH * 0.2),
  stroke("Head", LIGHT_LENGTH * 0.11),
  stroke("Head", LIGHT_LENGTH * 0.05),
];

// The glow is widest about the head and reaches a little ahead of it.
const GLOW: ReadonlyArray<Stroke> = [
  stroke("GlowFar", LIGHT_LENGTH * 0.8, -LIGHT_LENGTH * 0.04),
  stroke("GlowNear", LIGHT_LENGTH * 0.32, -LIGHT_LENGTH * 0.04),
];

const round = (value: number): string => String(Math.round(value * 1000) / 1000);

/** A path along the island's outline. Where it goes is written to it by `DrawFigure`. */
const Outline = <M>(h: Html.H<M>) => h.path.attr(`data-${ISLAND_OUTLINE_ATTRIBUTE}`, "");

/** One stroke of the light, ending `behind` the head, and setting out from where that puts it. */
const LightStroke = <M>(h: Html.H<M>, { kind, length, behind }: Stroke) =>
  Outline(h)
    .attrs({
      pathLength: "100",
      "stroke-dasharray": `${round(length)} ${round(100 - length)}`,
    })
    .class(STROKE_CLASS, STROKE_KINDS[kind])
    .style({ "--sets-out": round(length + behind - LIGHT_LENGTH) });

/** A layer the size of the island, drawn past its box where the figure stands out of it. */
const LAYER_CLASS = "pointer-events-none absolute top-0 left-0 size-full overflow-visible";

/**
 * One of the three layers the island's pieces stand on and under, each
 * marked (`ISLAND_LAYER_ATTRIBUTE`), since the island's width is brought to
 * its new one by script, from its left end (`dockResizeMotion` in
 * `islandMounts.ts`).
 */
const STANDING_LAYER_CLASS =
  "pointer-events-none absolute top-0 left-0 size-full overflow-visible origin-left";

const Layer = <M>(h: Html.H<M>) => h.svg.attr("aria-hidden", "true");

// NOTE: the shadow is the figure once more, under the figure. It is a layer
// of its own so that it can be a picture of its own in a view transition,
// under a name of its own (island.css draws that picture).
//
// Under the expanded player's sheet the island is a picture of the island to
// come, and the player on the sheet carries the names: its light and its
// shadow are then part of the page, with no picture of their own.
const Shadow = <M>(h: Html.H<M>) =>
  Layer(h)
    .attr(`data-${ISLAND_LAYER_ATTRIBUTE}`, "")
    .class(
      "-z-2 drop-shadow-(--island-shadow) [view-transition-name:island-shadow] in-data-under-sheet:[view-transition-name:none]",
      STANDING_LAYER_CLASS,
    )
    .children(Outline(h).class("fill-island"));

/** The room round the cover that a filter or a mask of its copy is worked out in. */
const FADE_BOX = { x: "-20", y: "-40", width: "200", height: "124" } as const;

/**
 * The figure, and over it near the cover a blurred copy of the cover that
 * fades into the figure's own colour. The copy is cut to the outline.
 */
// NOTE: `feGaussianBlur` is in the namespace its filter is in by the patch
// of `@effect/ui` (`patches/@effect__ui@0.0.0.patch`, spike 5d).
const Body = <M>(h: Html.H<M>, maybeCover: string | undefined) =>
  Layer(h)
    .attr(`data-${ISLAND_LAYER_ATTRIBUTE}`, "")
    .class("-z-1", STANDING_LAYER_CLASS)
    .children(
      h.defs.children(
        h.clipPath.attr("id", "island-within").children(Outline(h)),
        h.linearGradient
          .attrs({
            id: "island-fading",
            gradientUnits: "userSpaceOnUse",
            x1: "44",
            y1: "0",
            x2: "132",
            y2: "0",
          })
          .children(
            h.stop.attrs({ offset: "0", "stop-color": "#fff" }),
            h.stop.attrs({ offset: "1", "stop-color": "#000" }),
          ),
        h.mask
          .attrs({ id: "island-fade", maskUnits: "userSpaceOnUse", ...FADE_BOX })
          .children(h.rect.attrs({ ...FADE_BOX, fill: "url(#island-fading)" })),
        h.filter
          .attrs({
            id: "island-blur",
            filterUnits: "userSpaceOnUse",
            x: "-80",
            y: "-110",
            width: "320",
            height: "264",
          })
          .children(h.feGaussianBlur.attr("stdDeviation", "16")),
      ),
      Outline(h).class("fill-island"),
      h.g.attr("clip-path", "url(#island-within)").children(
        h.g.attr("mask", "url(#island-fade)").children(
          maybeCover === undefined
            ? undefined
            : // The cover's colours, near the cover, as bright as they are.
              h.image
                .attrs({
                  href: maybeCover,
                  x: "-40",
                  y: "-68",
                  width: "180",
                  height: "180",
                  preserveAspectRatio: "xMidYMid slice",
                  filter: "url(#island-blur)",
                })
                .class("opacity-85"),
        ),
      ),
    );

/** How bright the light is: dark until there has been sound, bright while it travels, an ember at rest. */
const LIGHTS: Readonly<Record<Light, string>> = {
  Dark: "opacity-0",
  Resting: "opacity-30",
  Travelling: "opacity-100",
};

/**
 * The light. What it does is the player's to say, and shows as how bright it
 * is; its animations are set going or held, and taken from one pace to
 * another, by the Mount `PaceLight`.
 */
const Lights = <M>(h: Html.H<M>, light: Light) =>
  h.div
    .attrs({
      [`data-${ISLAND_LIGHTS_ATTRIBUTE}`]: "",
      [`data-${ISLAND_LAYER_ATTRIBUTE}`]: "",
      "data-light": light,
    })
    .class(
      "z-1 transition-opacity duration-1400 ease-[ease-in-out] [view-transition-name:island-light] in-data-under-sheet:[view-transition-name:none]",
      STANDING_LAYER_CLASS,
      LIGHTS[light],
    )
    .onMount(PaceLight({ light }))
    .children(
      // The glow is blurred as a whole, so it has no edge.
      Layer(h)
        .class(LAYER_CLASS, "blur-[3px]")
        .children(GLOW.map((glow) => LightStroke(h, glow))),
      Layer(h)
        .class(LAYER_CLASS)
        .children(BEAM.map((beam) => LightStroke(h, beam))),
    );

/** The three layers the island's pieces stand on and under. */
export const IslandFigure = <M>(h: Html.H<M>, maybeCover: string | undefined, light: Light) => [
  Shadow(h),
  Body(h, maybeCover),
  Lights(h, light),
];
