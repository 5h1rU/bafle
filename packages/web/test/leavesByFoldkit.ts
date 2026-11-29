import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { AsyncData, Runtime } from "foldkit";
import type { Html, HtmlBuilder } from "foldkit/html";
import { expect } from "vite-plus/test";
import type { Message } from "../src/message.ts";
import { maybeHeadedFor } from "../src/model.ts";
import { circleSectionOf } from "../src/route.ts";
import { view } from "../src/view.ts";
import { creditView } from "../src/view/about.ts";
import { crashView } from "../src/view/crash.ts";
import { failureView, noticeView } from "../src/view/feedback.ts";
import {
  detailHeadPlaceholderView,
  detailHeadView,
  detailPageView,
  sectionPageView,
  sectionsView,
} from "../src/view/page.ts";
import {
  headingPlaceholderView,
  shelfPlaceholderView,
  tileGridPlaceholderView,
  untitledShelfPlaceholderView,
} from "../src/view/placeholder.ts";
import { trackListPlaceholderView, trackSectionPlaceholderView } from "../src/view/trackList.ts";
import { trackRowPlaceholderView } from "../src/view/trackRow.ts";
import {
  BESIDE_WORDS,
  DETAIL_KIND,
  HEAD_FACTS,
  HEAD_TITLE,
  type Held,
  type HeldDetail,
  type Leaf,
  type MenuSection,
  NOTHING_WORDS,
  PLACEHOLDER_WORDS,
  type PlaceTag,
  SECTION_OF_SONGS_TITLE,
  SECTION_TITLE,
  SHELF_TITLE,
  contentWords,
} from "./leaves.ts";
import { reached } from "./visual/draw.ts";
import type { Scenario } from "./visual/scenarios.ts";

// THE LEAF VIEWS, DRAWN BY THE FOLDKIT APP

// Each case of `leaves.ts` drawn by the Foldkit app's own view, alone in the
// document, and handed back as the element it drew: what the Effect UI
// app's port of the same view is held to (`test/ui/leaves.test.ts`).

/** What a page holds, as the Foldkit app holds it: the same value in every state that has one. */
const dataOf = <A>(held: Held, value: A): AsyncData.AsyncData<A, "Unreachable"> => {
  switch (held) {
    case "Idle":
      return AsyncData.Idle();
    case "Loading":
      return AsyncData.Loading();
    case "Failed":
      return AsyncData.Failure({ error: "Unreachable" });
    // NOTE: asked again, a failure is `Loading` (`markPending` in `src/main.ts`).
    case "Retrying":
      return AsyncData.Loading();
    case "Held":
      return AsyncData.Success({ data: value });
    case "Refreshing":
      return AsyncData.Refreshing({ data: value });
    case "Stale":
      return AsyncData.Stale({ data: value, error: "Unreachable" });
  }
};

const detailDataOf = (held: HeldDetail) =>
  held === "Missing"
    ? AsyncData.Success({ data: Option.none<string>() })
    : dataOf(held, Option.some(contentWords(held)));

const leafView = (leaf: Exclude<Leaf, { leaf: "Crash" }>, h: HtmlBuilder<Message>): Html => {
  switch (leaf.leaf) {
    case "SectionPage":
      return sectionPageView(
        {
          pageId: "home-page",
          title: SECTION_TITLE,
          presence: leaf.presence,
          data: dataOf(leaf.held, contentWords(leaf.held)),
          ...(leaf.beside ? { beside: h.span([], [BESIDE_WORDS]) } : {}),
        },
        () => h.p([], [PLACEHOLDER_WORDS]),
        (held) => h.p([], [held]),
        h,
      );
    case "DetailPage":
      return detailPageView(
        {
          kind: DETAIL_KIND,
          key: "a1",
          presence: leaf.presence,
          data: detailDataOf(leaf.held),
          edges: leaf.edges,
          ...(leaf.bodyClass === undefined ? {} : { bodyClass: leaf.bodyClass }),
        },
        () => h.p([], [PLACEHOLDER_WORDS]),
        (found) => h.p([], [found]),
        h,
      );
    case "DetailHead":
      return detailHeadView(
        {
          kind: DETAIL_KIND,
          picture: h.div([h.Class("aspect-square")]),
          title: HEAD_TITLE,
          ...(leaf.facts ? { facts: HEAD_FACTS } : {}),
        },
        h,
      );
    case "DetailHeadPlaceholder":
      return detailHeadPlaceholderView({ shape: leaf.shape, hasFacts: leaf.hasFacts }, h);
    case "Sections":
      return sectionsView(
        Array.from({ length: leaf.count }, (_, index) =>
          Option.some(h.section([], [`Section ${index}`])),
        ),
        NOTHING_WORDS,
        h,
      );
    case "Failure":
      return failureView(SECTION_TITLE, leaf.error, leaf.place, h);
    case "Notice":
      return noticeView(
        { isShown: leaf.isShown, reason: leaf.reason, holdsEarlier: leaf.holdsEarlier },
        h,
      );
    case "ShelfPlaceholder":
      return shelfPlaceholderView(SHELF_TITLE, leaf.shape, h);
    case "UntitledShelfPlaceholder":
      return untitledShelfPlaceholderView(leaf.shape, h);
    case "TileGridPlaceholder":
      return tileGridPlaceholderView(leaf.shape, h);
    case "HeadingPlaceholder":
      return headingPlaceholderView(h);
    case "TrackRowPlaceholder":
      return trackRowPlaceholderView(h);
    case "TrackListPlaceholder":
      return trackListPlaceholderView(leaf.spread, h);
    case "TrackSectionPlaceholder":
      return trackSectionPlaceholderView(
        {
          title: SECTION_OF_SONGS_TITLE,
          spread: leaf.spread,
          ...(leaf.place === undefined ? {} : { place: leaf.place }),
        },
        h,
      );
    case "Credit":
      return creditView(h);
  }
};

/** What `draw` draws, alone in the document, once the Foldkit runtime has drawn it. */
const drawnAlone = async <M extends Readonly<{ _tag: string }>>(
  draw: (h: HtmlBuilder<M>) => Html,
): Promise<Element> => {
  const host = document.createElement("div");
  const container = document.createElement("div");
  // NOTE: the runtime keeps its Model across reloads under its container's id.
  container.id = "foldkit-leaf";
  host.append(container);
  document.body.append(host);
  const app = Runtime.embed(
    Runtime.makeElement({
      Model: Schema.Null,
      init: () => ({ model: null }),
      // Nothing said to these views is heard: only their markup is read.
      update: (model: null, _message: M) => ({ model }),
      view: (_model, h) => draw(h),
      container,
      devTools: false,
      slow: false,
    }),
  );
  try {
    // NOTE: the runtime draws the view in the container's place.
    await expect.poll(() => host.firstElementChild?.id ?? "").not.toBe("foldkit-leaf");
    const drawn = host.firstElementChild?.cloneNode(true);
    if (!(drawn instanceof Element)) {
      throw new Error("Foldkit drew nothing");
    }
    return drawn;
  } finally {
    app.dispose();
    host.remove();
  }
};

/** The case drawn by the Foldkit app's view of it. */
export const foldkitLeaf = (leaf: Leaf): Promise<Element> =>
  leaf.leaf === "Crash"
    ? drawnAlone<never>((h) => crashView(null, h).body)
    : drawnAlone<Message>((h) => leafView(leaf, h));

/**
 * The navigation as the Foldkit app draws it at the end of a scenario, and
 * what its Effect UI port is drawn from there: what the shell knows of where
 * the listener is and where they are going.
 */
export const foldkitNavigation = async (
  scenario: Scenario,
): Promise<
  Readonly<{
    navigation: Element;
    onScreen: PlaceTag;
    headedFor: PlaceTag | undefined;
    inCircle: MenuSection;
    maybeSearchText: string | undefined;
  }>
> => {
  const model = reached(scenario, "Phone");
  const drawn = await drawnAlone<Message>((h) => view(model, h).body);
  const navigation = drawn.querySelector("#main-navigation");
  if (navigation === null) {
    throw new Error("The Foldkit app drew no navigation");
  }
  return {
    navigation,
    onScreen: model.route._tag,
    headedFor: Option.getOrUndefined(Option.map(maybeHeadedFor(model), (route) => route._tag)),
    inCircle: circleSectionOf(model.route, model.trail),
    maybeSearchText: Option.getOrUndefined(model.maybeSearchText),
  };
};
