import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import type { View } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { describe, expect, test } from "vite-plus/test";
import { type CatalogError, Unreachable } from "../../src/ui/catalog/CatalogError.ts";
import { Credit } from "../../src/ui/components/Credit.ts";
import { Crash } from "../../src/ui/components/Crash.ts";
import { DockNavigation } from "../../src/ui/components/DockNavigation.ts";
import { Failure } from "../../src/ui/components/Failure.ts";
import { Notice } from "../../src/ui/components/Notice.ts";
import {
  DetailHead,
  DetailHeadPlaceholder,
  DetailPage,
  SectionPage,
  Sections,
} from "../../src/ui/components/Page.ts";
import {
  HeadingPlaceholder,
  ShelfPlaceholder,
  TileGridPlaceholder,
  TrackListPlaceholder,
  TrackRowPlaceholder,
  TrackSectionPlaceholder,
  UntitledShelfPlaceholder,
} from "../../src/ui/components/Placeholders.ts";
import {
  BESIDE_WORDS,
  type CatalogFailure,
  DETAIL_KIND,
  HEAD_FACTS,
  HEAD_TITLE,
  type Held,
  type HeldDetail,
  LEAVES,
  type Leaf,
  type MenuSection,
  NOTHING_WORDS,
  PLACEHOLDER_WORDS,
  SECTION_OF_SONGS_TITLE,
  SECTION_TITLE,
  SHELF_TITLE,
  contentWords,
} from "../leaves.ts";
import { foldkitLeaf, foldkitNavigation } from "../leavesByFoldkit.ts";
import { albumOpening, home, newMusic, searchFound } from "../visual/scenarios.ts";
import type { Scenario } from "../visual/scenarios.ts";

// THE LEAF VIEWS, HELD TO THE FOLDKIT APP'S MARKUP

// The views with no picture of their own, ported to `src/ui/components`
// (step 9b of `EFFECT_UI_MIGRATION.md`), each drawn by Effect UI for every
// case of `test/leaves.ts` and compared with what the Foldkit app's view
// draws for it: the same elements, in the same order, with the same
// attributes, classes and words. The pictures come later, with the pages
// that draw these views (steps 11 to 14).

/** What one element is, to compare: its tag, its attributes with its classes and styles in order, and its children. */
type Shape = Readonly<{
  tag: string;
  attributes: Readonly<Record<string, string>>;
  children: ReadonlyArray<Shape | string>;
}>;

const sortedTokens = (value: string, separator: RegExp, joiner: string): string =>
  value
    .split(separator)
    .map((token) => token.trim())
    .filter((token) => token.length > 0)
    .toSorted()
    .join(joiner);

/**
 * An element as a value. The order of classes and of style declarations
 * says nothing, and neither do the comments a renderer leaves to find its
 * place by, nor text that is only white space.
 */
const shapeOf = (element: Element): Shape => ({
  tag: element.tagName.toLowerCase(),
  attributes: Object.fromEntries(
    Array.from(element.attributes, ({ name, value }) => [
      name,
      name === "class"
        ? sortedTokens(value, /\s+/, " ")
        : name === "style"
          ? sortedTokens(value.replaceAll(/:\s*/g, ":"), /;/, ";")
          : value,
    ]).toSorted(([one], [other]) => one!.localeCompare(other!)),
  ),
  children: Array.from(element.childNodes).flatMap((node): ReadonlyArray<Shape | string> => {
    if (node instanceof Element) return [shapeOf(node)];
    if (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "") {
      return [node.textContent ?? ""];
    }
    return [];
  }),
});

// DRAWING BY EFFECT UI

type LeafMessage = string;
type LeafView = (h: Html.H<LeafMessage>) => View.Content<LeafMessage>;

let drawing: LeafView | undefined;

/** The root a leaf is drawn by: nothing of its own, only the leaf's view. */
const LeafRoot = Html.component({
  name: "LeafRoot",
  props: Schema.Struct({}),
  model: Schema.Struct({}),
  message: Schema.String,
  restore: false,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    if (drawing === undefined) {
      throw new Error("Nothing to draw");
    }
    return drawing(h);
  },
});

/** What `draw` draws, alone in the document, once Effect UI has drawn it. */
const drawnByEffectUi = async (draw: LeafView): Promise<Element> => {
  drawing = draw;
  const holder = document.createElement("div");
  document.body.append(holder);
  const scope = Effect.runSync(Scope.make());
  try {
    await Effect.runPromise(
      BrowserHost.mountEffect(LeafRoot, {}, holder, { head: false }).pipe(Scope.provide(scope)),
    );
    await expect.poll(() => holder.firstElementChild).not.toBeNull();
    const drawn = holder.firstElementChild?.cloneNode(true);
    if (!(drawn instanceof Element)) {
      throw new Error("Effect UI drew nothing");
    }
    return drawn;
  } finally {
    await Effect.runPromise(Scope.close(scope, Exit.void));
    holder.remove();
    drawing = undefined;
  }
};

const errorOf = (failure: CatalogFailure): CatalogError =>
  failure === "Unreachable" ? new Unreachable() : new CatalogUnavailable();

/** What a page holds, as the Effect UI app holds it: its query's result. */
const resultOf = <A>(held: Held, value: A): AsyncResult.AsyncResult<A, CatalogError> => {
  switch (held) {
    case "Idle":
      return AsyncResult.initial(false);
    case "Loading":
      return AsyncResult.initial(true);
    case "Failed":
      return AsyncResult.fail(new Unreachable());
    case "Retrying":
      return AsyncResult.fail(new Unreachable(), { waiting: true });
    case "Held":
      return AsyncResult.success(value);
    case "Refreshing":
      return AsyncResult.success(value, { waiting: true });
    case "Stale":
      return AsyncResult.fail(new Unreachable(), {
        previousSuccess: Option.some(AsyncResult.success(value)),
      });
  }
};

const detailResultOf = (held: HeldDetail) =>
  held === "Missing"
    ? AsyncResult.success(Option.none<string>())
    : resultOf(held, Option.some(contentWords(held)));

const leafView =
  (leaf: Leaf): LeafView =>
  (h) => {
    switch (leaf.leaf) {
      case "SectionPage":
        return SectionPage(
          h,
          {
            pageId: "home-page",
            title: SECTION_TITLE,
            presence: leaf.presence,
            ...(leaf.beside ? { beside: h.span.children(BESIDE_WORDS) } : {}),
          },
          {
            result: resultOf(leaf.held, contentWords(leaf.held)),
            placeholder: () => h.p.children(PLACEHOLDER_WORDS),
            content: (held) => h.p.children(held),
            onTryAgain: "TryAgain",
          },
        );
      case "DetailPage":
        return DetailPage(
          h,
          {
            kind: DETAIL_KIND,
            key: "a1",
            presence: leaf.presence,
            edges: leaf.edges,
            ...(leaf.bodyClass === undefined ? {} : { bodyClass: leaf.bodyClass }),
          },
          {
            result: detailResultOf(leaf.held),
            placeholder: () => h.p.children(PLACEHOLDER_WORDS),
            found: (found) => h.p.children(found),
            onTryAgain: "TryAgain",
          },
        );
      case "DetailHead":
        return DetailHead(h, {
          kind: DETAIL_KIND,
          picture: h.div.class("aspect-square"),
          title: HEAD_TITLE,
          ...(leaf.facts ? { facts: HEAD_FACTS } : {}),
        });
      case "DetailHeadPlaceholder":
        return DetailHeadPlaceholder(h, { shape: leaf.shape, hasFacts: leaf.hasFacts });
      case "Sections":
        return Sections(
          h,
          Array.from({ length: leaf.count }, (_, index) => h.section.children(`Section ${index}`)),
          NOTHING_WORDS,
        );
      case "Failure":
        return Failure(h, {
          what: SECTION_TITLE,
          error: errorOf(leaf.error),
          place: leaf.place,
          onTryAgain: "TryAgain",
        });
      case "Notice":
        return Notice(h, {
          notice: { isShown: leaf.isShown, reason: leaf.reason, holdsEarlier: leaf.holdsEarlier },
          onTryAgain: "TryAgain",
          onDismiss: "Dismiss",
        });
      case "ShelfPlaceholder":
        return ShelfPlaceholder(h, SHELF_TITLE, leaf.shape);
      case "UntitledShelfPlaceholder":
        return UntitledShelfPlaceholder(h, leaf.shape);
      case "TileGridPlaceholder":
        return TileGridPlaceholder(h, leaf.shape);
      case "HeadingPlaceholder":
        return HeadingPlaceholder(h);
      case "TrackRowPlaceholder":
        return TrackRowPlaceholder(h);
      case "TrackListPlaceholder":
        return TrackListPlaceholder(h, leaf.spread);
      case "TrackSectionPlaceholder":
        return TrackSectionPlaceholder(h, {
          title: SECTION_OF_SONGS_TITLE,
          spread: leaf.spread,
          place: leaf.place,
        });
      case "Crash":
        return Crash(h);
      case "Credit":
        return Credit(h);
    }
  };

describe("each leaf view is drawn as the Foldkit app draws it", () => {
  for (const [name, leaf] of LEAVES) {
    test(name, async () => {
      const foldkit = await foldkitLeaf(leaf);
      const effectUi = await drawnByEffectUi(leafView(leaf));

      expect(shapeOf(effectUi)).toEqual(shapeOf(foldkit));
    });
  }
});

// THE NAVIGATION

/** Where the shell stands at the end of a scenario: the page on screen, the page on its way, and the circle's section. */
type Reaches = readonly [onScreen: string, headedFor: string | undefined, inCircle: MenuSection];

const searchFromNew: Scenario = {
  url: "/new",
  catalog: { ...newMusic.catalog, ...searchFound.catalog },
  steps: [{ step: "PressedLink", path: searchFound.url }],
};

const headingForNew: Scenario = { ...home, steps: [{ step: "PressedLink", path: "/new" }] };

const NAVIGATION_SCENARIOS: ReadonlyArray<
  readonly [name: string, scenario: Scenario, reaches: Reaches]
> = [
  ["on Home", home, ["Home", undefined, "Home"]],
  ["on New", newMusic, ["New", undefined, "New"]],
  ["on Search, come from New", searchFromNew, ["Search", undefined, "New"]],
  ["on Search, opened at its address", searchFound, ["Search", undefined, "Home"]],
  ["on Home, heading for New", headingForNew, ["Home", "New", "Home"]],
  ["on Home, heading for an album", albumOpening, ["Home", "Album", "Home"]],
];

describe("the navigation is drawn as the Foldkit app draws it", () => {
  for (const [name, scenario, reaches] of NAVIGATION_SCENARIOS) {
    test(name, async () => {
      const foldkit = await foldkitNavigation(scenario);
      expect([foldkit.onScreen, foldkit.headedFor, foldkit.inCircle]).toEqual(reaches);
      const effectUi = await drawnByEffectUi((h) =>
        DockNavigation(h, {
          onScreen: foldkit.onScreen,
          headedFor: foldkit.headedFor,
          inCircle: foldkit.inCircle,
          maybeSearchText: foldkit.maybeSearchText,
          onShowNavigation: "ShowNavigation",
          onLink: () => "ClickedLink",
        }),
      );

      expect(shapeOf(effectUi)).toEqual(shapeOf(foldkit.navigation));
    });
  }
});
