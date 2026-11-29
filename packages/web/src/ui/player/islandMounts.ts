import { Mount } from "@effect/ui";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import {
  ISLAND_LIGHTS_ATTRIBUTE,
  changePace,
  lightPlace,
  putLightNear,
  setPace,
} from "../../player/island/light.ts";
import { islandOutline } from "../../view/islandOutline.ts";
import { startWhenSeen } from "../../view/seenStart.ts";
import { isShownByBrowser } from "../../view/shownByBrowser.ts";
import { Light } from "./session.ts";

// WHAT THE ISLAND NEEDS OF THE DOCUMENT

// What the island needs of the document itself, once its pieces are in it:
// the outline of the figure for the width the island has at this moment,
// the light's animations set to what the player says, and a press held long
// enough to be seen. Each is bound to the element it concerns and ends with
// it. The Foldkit app's (`src/player/island/mount.ts`), their bodies
// unchanged, over the same `islandOutline.ts` and `light.ts`.

/** Marks the piece of the island whose width is how far the tail reaches. */
export const ISLAND_TAIL_ATTRIBUTE = "island-tail";

/** Marks an island whose figure has a chin under its body, for the progress of the sound. */
export const ISLAND_CHIN_ATTRIBUTE = "island-chin";

/** Marks every path that is drawn along the island's outline. */
export const ISLAND_OUTLINE_ATTRIBUTE = "island-outline";

/** The data attribute that marks the island's surface: what a press swells, and what its layers and its pieces stand in. */
export const ISLAND_SURFACE_ATTRIBUTE = "island-surface";

/** The data attribute that marks each of the layers the island's figure is drawn on. */
export const ISLAND_LAYER_ATTRIBUTE = "island-layer";

/** A quick tap can begin and end between two paints in iOS Safari. Hold
 * its visual feedback through the attack, independently of the click. */
const followIslandPress = (surface: Element): (() => void) => {
  const listeners = new AbortController();
  const options = { signal: listeners.signal, passive: true };
  let pointer: number | undefined;
  let pressedAt = 0;
  let releaseTimer: number | undefined;
  const clear = () => {
    window.clearTimeout(releaseTimer);
    pointer = undefined;
    surface.removeAttribute("data-pressed");
  };
  const press = (at: number) => {
    window.clearTimeout(releaseTimer);
    pressedAt = at;
    surface.setAttribute("data-pressed", "");
  };
  const release = (at: number) => {
    releaseTimer = window.setTimeout(clear, Math.max(0, 100 - (at - pressedAt)));
  };
  const isControl = (target: EventTarget | null) =>
    target instanceof Element && target.closest('a, button:not([aria-disabled="true"])') !== null;

  surface.addEventListener(
    "pointerdown",
    (event) => {
      if (
        event instanceof PointerEvent &&
        event.isPrimary &&
        event.button === 0 &&
        isControl(event.target)
      ) {
        pointer = event.pointerId;
        press(event.timeStamp);
      }
    },
    options,
  );
  window.addEventListener(
    "pointerup",
    (event) => {
      if (event.pointerId === pointer) {
        release(event.timeStamp);
      }
    },
    options,
  );
  window.addEventListener(
    "pointercancel",
    (event) => {
      if (event.pointerId === pointer) {
        clear();
      }
    },
    options,
  );
  window.addEventListener("blur", clear, options);
  return () => {
    listeners.abort();
    clear();
  };
};

/** Bound to the island's surface: a press of one of its controls swells it, for long enough to be seen. */
export const FollowPress = Mount.make("FollowPress", {}, (surface: HTMLElement) =>
  Effect.acquireRelease(
    Effect.sync(() => followIslandPress(surface)),
    (stop) => Effect.sync(stop),
  ).pipe(Effect.andThen(Effect.never)),
);

/** The light's pace: all of it while it travels, none while it rests or is dark. */
const paceOf = (light: Light): number => (light === "Travelling" ? 1 : 0);

const pixels = (length: string): number => {
  const parsed = Number.parseFloat(length);
  return Number.isFinite(parsed) ? parsed : 0;
};

const lightOn = (
  island: Element,
): Option.Option<Readonly<{ lights: Element; path: SVGGeometryElement }>> =>
  Option.all({
    lights: Option.fromNullishOr(island.querySelector(`[data-${ISLAND_LIGHTS_ATTRIBUTE}]`)),
    path: Option.liftPredicate(
      island.querySelector(`[data-${ISLAND_OUTLINE_ATTRIBUTE}]`),
      (path): path is SVGGeometryElement => path instanceof SVGGeometryElement,
    ),
  });

/** A time written in a style sheet, in milliseconds: `500ms`, or `.5s`. */
const milliseconds = (time: string, otherwise: number): number => {
  const value = Number.parseFloat(time);
  if (Number.isNaN(value)) {
    return otherwise;
  }
  return time.trim().endsWith("ms") ? value : value * 1000;
};

// NOTE: the island goes between its two places in the dock by two things at
// once. The style sheet moves it, on a spring: `transform`, from where it
// stood. And its width is the layout's, which changes in one frame: so what
// is drawn of it, its figure and its controls, is set back to the width it
// had and brought to the new one here.
//
// The two must go by one clock. Where the island's far end is seen to be is
// where it stands plus how wide it is drawn, and when its width was brought
// to the new one in a fraction of the time the spring takes, that end went
// the wrong way first: coming out, the island was whole width while it
// still stood in its row, its end and whatever of its light was on it thrown
// past the edge of the screen; drawing back, the end fell short and then
// went on, which read as a great bounce. So the width is given the spring's
// own time, curve and wait, read from the style sheet that gives them to the
// island's place (`--dock-out`, `--ease-island-out`, and the two for the way
// back, on the `dock-island` rules in view/dock.css).
const DOCK_OUT = { time: "--dock-out", curve: "--ease-island-out", waitMs: 30, otherwiseMs: 500 };
const DOCK_BACK = {
  time: "--dock-back",
  curve: "--ease-island-back",
  waitMs: 50,
  otherwiseMs: 620,
};

/** Keep the figure and transport continuous across the single layout change.
 * The moving layers start at their currently displayed size on a reversal. */
const dockResizeMotion = (island: Element) => {
  const surface = `:scope > [data-${ISLAND_SURFACE_ATTRIBUTE}]`;
  const figures = island.querySelectorAll(`${surface} > [data-${ISLAND_LAYER_ATTRIBUTE}]`);
  const controls = island.querySelector(`${surface} > [role="group"]`);
  const words = island.querySelector(`${surface} > a`);
  const animations = new Map<Element, Animation>();
  const move = (element: Element, from: string, timing: KeyframeAnimationOptions): Animation => {
    animations.get(element)?.cancel();
    const animation = element.animate([{ transform: from }, { transform: "none" }], timing);
    animations.set(element, animation);
    return animation;
  };
  return (oldWidth: number, width: number, oldTail: number, tail: number) => {
    const spring = width < oldWidth ? DOCK_BACK : DOCK_OUT;
    const styles = getComputedStyle(island);
    const timing: KeyframeAnimationOptions = {
      duration: milliseconds(styles.getPropertyValue(spring.time), spring.otherwiseMs),
      delay: spring.waitMs,
      // Held at the width it had until the island sets off.
      fill: "backwards",
      easing: styles.getPropertyValue(spring.curve).trim() || "ease-out",
    };
    const figuresMoved = Array.from(figures, (figure) => {
      const scale = new DOMMatrixReadOnly(getComputedStyle(figure).transform).a;
      return move(figure, `scaleX(${(scale * oldWidth) / width})`, timing);
    });
    // How far the controls stand, in the new layout, from where they stood.
    const shift = oldWidth - oldTail - width + tail;
    const controlsMoved = controls
      ? [
          move(
            controls,
            `translateX(${new DOMMatrixReadOnly(getComputedStyle(controls).transform).e + shift}px)`,
            timing,
          ),
        ]
      : [];
    // NOTE: the words have the new layout's room at once. Widening, that
    // room reaches past where the controls are still drawn, and the title
    // would be read under them and beyond the island's end: it is cut where
    // the controls stand, and the cut goes with them. Narrowing, the room is
    // the smaller one already. The cut leaves room above, below and before
    // the words, where the cover stands out of the island.
    const maybeCut = words !== null && shift < 0 ? Option.some(words) : Option.none();
    const wordsCut = Option.match(maybeCut, {
      onNone: () => [],
      onSome: (cut) => {
        animations.get(cut)?.cancel();
        const animation = cut.animate(
          [
            { clipPath: `inset(-1rem ${-shift}px -1rem -1rem)` },
            { clipPath: "inset(-1rem 0px -1rem -1rem)" },
          ],
          timing,
        );
        animations.set(cut, animation);
        return [animation];
      },
    });
    // NOTE: the island changes width in the frame the navigation changes,
    // which is the long one: its figure sets off with the rest of the dock,
    // a frame later (see `seenStart.ts`).
    startWhenSeen([...figuresMoved, ...controlsMoved, ...wordsCut]);
  };
};

/**
 * Draws the island's outline for the width the island has, and again on
 * every change of that width or of the tail's. It writes the outline straight
 * to the paths in the callback that reports the change, which the browser
 * runs after it has laid the page out and before it paints: the figure is
 * never a frame behind the cover and the controls, which are laid out by the
 * style sheet. A width sent to the Model and drawn by the view would be
 * painted a frame late, since the view is drawn at the start of a frame.
 *
 * The light is placed in shares of the outline, so an outline that grows or
 * shrinks would carry it along the edge. In that same callback it is put
 * back where the listener saw it.
 */
export const DrawFigure = Mount.make("DrawFigure", {}, (element: HTMLElement) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const drawn = { outline: "", left: 0, width: 0, tail: 0 };
      const animateResize = dockResizeMotion(element);
      const maybeTail = Option.fromNullishOr(
        element.querySelector(`[data-${ISLAND_TAIL_ATTRIBUTE}]`),
      );
      const paths = element.querySelectorAll(`[data-${ISLAND_OUTLINE_ATTRIBUTE}]`);
      const maybeLight = lightOn(element);
      const draw = (): void => {
        const { width, left } = element.getBoundingClientRect();
        if (width === 0) {
          return;
        }
        const tailWidth = Option.match(maybeTail, {
          onNone: () => 0,
          onSome: (tail) => pixels(getComputedStyle(tail).width),
        });
        const outline = islandOutline(
          width,
          tailWidth,
          element.hasAttribute(`data-${ISLAND_CHIN_ATTRIBUTE}`),
        );
        if (outline === drawn.outline) {
          return;
        }
        // Where the light is on the outline about to be replaced: across the
        // page as the listener sees it, and up and down as the island has it,
        // since the island goes up and down whole and the light with it.
        const maybeHeld =
          drawn.outline === ""
            ? Option.none()
            : Option.flatMap(maybeLight, ({ lights, path }) => lightPlace(lights, path));
        paths.forEach((path) => path.setAttribute("d", outline));
        Option.match(Option.all({ light: maybeLight, held: maybeHeld }), {
          onNone: () => undefined,
          onSome: ({ light, held }) =>
            putLightNear(light.lights, light.path, {
              x: held.x + drawn.left - left,
              y: held.y,
            }),
        });
        if (
          drawn.width > 0 &&
          drawn.tail !== tailWidth &&
          element.closest('[data-input="Pointer"]') &&
          !isShownByBrowser() &&
          matchMedia("(width < 48rem) and (prefers-reduced-motion: no-preference)").matches
        ) {
          animateResize(drawn.width, width, drawn.tail, tailWidth);
        }
        drawn.width = width;
        drawn.tail = tailWidth;
        drawn.outline = outline;
        drawn.left = left;
      };
      const sizes = new ResizeObserver(draw);
      sizes.observe(element);
      Option.match(maybeTail, {
        onNone: () => undefined,
        onSome: (tail) => sizes.observe(tail),
      });
      draw();
      return sizes;
    }),
    (sizes) => Effect.sync(() => sizes.disconnect()),
  ).pipe(Effect.andThen(Effect.never)),
);

/**
 * Bound to the light. As the island enters the document it sets the light's
 * animations to what the player says the light is doing, travelling or held
 * where it is drawn, and from then on it takes them to the pace of each
 * change of that, little by little.
 *
 * NOTE: the Foldkit app's `StartLight` and `ChangeLightPace`. Each change of
 * pace runs beside the one before (forked in the mount's Scope): a change
 * that overtakes one under way carries on from the pace the light had
 * reached (`changePace`), and done one after the other it would wait for it.
 */
export const PaceLight = Mount.make(
  "PaceLight",
  { args: { light: Light } },
  (lights: HTMLElement, { light }, changes) =>
    Effect.gen(function* () {
      yield* Effect.sync(() => setPace(lights, paceOf(light)));
      return yield* changes.pipe(
        // The changes start with where the light stands.
        Stream.drop(1),
        Stream.runForEach((changed) =>
          Effect.forkScoped(changePace(lights, paceOf(changed.light))),
        ),
        Effect.andThen(Effect.never),
      );
    }),
);
