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
import { type CatalogError, Unreachable } from "../src/catalog/CatalogError.ts";
import { Crash } from "../src/components/Crash.ts";
import { DockNavigation, type DockOf } from "../src/components/DockNavigation.ts";
import { Failure } from "../src/components/Failure.ts";
import { Notice } from "../src/components/Notice.ts";
import {
  DetailHead,
  DetailHeadPlaceholder,
  DetailPage,
  SectionPage,
  Sections,
} from "../src/components/Page.ts";
import {
  HeadingPlaceholder,
  ShelfPlaceholder,
  TileGridPlaceholder,
  TrackListPlaceholder,
  TrackRowPlaceholder,
  TrackSectionPlaceholder,
  UntitledShelfPlaceholder,
} from "../src/components/Placeholders.ts";
import { SettingsControl, SettingsRow } from "../src/components/SettingsLink.ts";
import { SettingsPage } from "../src/pages/SettingsPage.ts";
import { wordsOf } from "../src/words/words.ts";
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
  NOTHING_WORDS,
  PLACEHOLDER_WORDS,
  SECTION_OF_SONGS_TITLE,
  SECTION_TITLE,
  SHELF_TITLE,
  contentWords,
} from "./leaves.ts";

/** The words the leaves are drawn in but where a case says another language: English, which the markup kept is in. */
const WORDS = wordsOf(undefined);

// THE LEAF VIEWS, HELD TO THEIR MARKUP

// The views with no picture of their own, each drawn for every case of
// `leaves.ts` and compared with the markup kept for it (`__snapshots__`): the
// same elements, in the same order, with the same attributes, classes and
// words. It holds what no picture can show and no scene asks for: what is
// said to assistive technology, what is out of reach, what is busy.
//
// NOTE: the markup kept is the one the Foldkit app drew for the same cases,
// which the app was held to until that app was deleted. A change to a leaf
// view that is meant is kept with `vp test run test/leaves.test.ts --update`,
// and read in the commit.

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
 * place by, nor text that is only white space. A picture written into its
 * address is only said to be one: the page that shows it has its own
 * (`stopped-phone`).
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
          : value.replace(/^(data:[^,]*),.*$/, "$1,…"),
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

/** A shape as the lines of markup the snapshot keeps. */
const markupOf = (shape: Shape | string, indent = ""): string =>
  typeof shape === "string"
    ? `${indent}${shape}`
    : [
        `${indent}<${[shape.tag, ...Object.entries(shape.attributes).map(([name, value]) => `${name}="${value}"`)].join(" ")}>`,
        ...shape.children.map((child) => markupOf(child, `${indent}  `)),
      ].join("\n");

// DRAWING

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

/** What `draw` draws, alone in the document, once it is drawn. */
const drawnAlone = async (draw: LeafView): Promise<Element> => {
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
      throw new Error("Nothing was drawn");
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

/** What a page holds: its query's result. */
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
          WORDS,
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
          WORDS,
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
        return Failure(h, WORDS, {
          what: SECTION_TITLE,
          error: errorOf(leaf.error),
          place: leaf.place,
          onTryAgain: "TryAgain",
        });
      case "Notice":
        return Notice(h, WORDS, {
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
        return Crash(h, WORDS);
      case "SettingsRow":
        return SettingsRow(h, wordsOf(leaf.language), {
          isOnScreen: leaf.isOnScreen,
          onLink: () => "ClickedLink",
        });
      case "SettingsControl":
        return SettingsControl(h, wordsOf(leaf.language), () => "ClickedLink");
      case "SettingsPage":
        return SettingsPage(h, wordsOf(leaf.language), {
          language: leaf.language,
          theme: leaf.theme,
          onLanguage: () => "ChoseLanguage",
          onTheme: () => "ChoseTheme",
        });
    }
  };

describe("each leaf view is drawn as it is kept", () => {
  for (const [name, leaf] of LEAVES) {
    test(name, async () => {
      expect(markupOf(shapeOf(await drawnAlone(leafView(leaf))))).toMatchSnapshot();
    });
  }
});

// THE NAVIGATION

/** Where the shell stands: the page on screen, the page on its way, the circle's section, and what Search's field held. */
type Stands = Pick<DockOf<LeafMessage>, "onScreen" | "headedFor" | "inCircle" | "maybeSearchText">;

const at = (
  onScreen: Stands["onScreen"],
  headedFor: Stands["headedFor"],
  inCircle: Stands["inCircle"],
  maybeSearchText: string | undefined = undefined,
): Stands => ({ onScreen, headedFor, inCircle, maybeSearchText });

const NAVIGATIONS: ReadonlyArray<readonly [name: string, stands: Stands]> = [
  ["on Home", at("Home", undefined, "Home")],
  ["on New", at("New", undefined, "New")],
  ["on Search, come from New", at("Search", undefined, "New", "daft")],
  ["on Search, opened at its address", at("Search", undefined, "Home", "daft")],
  ["on Home, heading for New", at("Home", "New", "Home")],
  ["on Home, heading for an album", at("Home", "Album", "Home")],
];

describe("the navigation is drawn as it is kept", () => {
  for (const [name, stands] of NAVIGATIONS) {
    test(name, async () => {
      const navigation = await drawnAlone((h) =>
        DockNavigation(h, WORDS, {
          ...stands,
          onShowNavigation: "ShowNavigation",
          onLink: () => "ClickedLink",
        }),
      );
      expect(markupOf(shapeOf(navigation))).toMatchSnapshot();
    });
  }
});
