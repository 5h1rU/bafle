import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import * as Cause from "effect/Cause";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import { type CatalogError, Unreachable } from "../catalog/CatalogError.ts";
import type { Presence } from "../view/layout.ts";
import type { AppRoute } from "../routes.ts";
import { Failure, type FailurePlace } from "./Failure.ts";
import { SettingsControl } from "./SettingsLink.ts";
import type { Words } from "../words/words.ts";

// PAGES

// The app has two kinds of page, and each kind is drawn in one frame. A
// section (Home, New, Genres, Radio) is a title over what the catalog said for
// it. A page of one thing (a track, an album, an artist, a playlist, a genre,
// a station) is that thing, which the catalog may not have at all. Whatever
// the page, what it shows goes by what it holds: placeholders in its shape
// while there is nothing yet, the failure when there is nothing to show, and
// otherwise the content. A page says only what is its own.
//
// What a page holds is its query's result (`AsyncResult`): Initial is nothing
// yet, waiting or not; a Failure with a success before it holds what loaded
// earlier; a Failure with none is the failure, and while it is asked again
// (Try again) it is nothing yet.

export const PAGE_SECTIONS_CLASS = "mt-8 flex flex-col gap-10";

export const QUIET_LINE_CLASS = "mt-8 text-muted";

export const pageTitleIdOf = (pageId: string): string => `${pageId}-title`;

/**
 * The scroll margin is at least the page's top padding, so that scrolling a
 * title into view is scrolling its page to the top.
 */
export const PAGE_TITLE_CLASS = "scroll-mt-10 text-3xl font-bold tracking-title";

/** A page's title: what names its box. */
export const PageTitle = <M>(h: Html.H<M>, pageId: string, title: string) =>
  h.h1.attr("id", pageTitleIdOf(pageId)).class(PAGE_TITLE_CLASS).children(title);

/**
 * Where a page's content starts. Most pages keep it in from the screen's
 * edges and down from its top; a page whose head is a picture from edge to
 * edge (an album's) lays its own content out, to the edge.
 */
export type PageEdges = "Margins" | "ToEdge";

const PAGE_EDGES_CLASSES: Readonly<Record<PageEdges, string>> = {
  Margins: "px-5 pt-8 md:px-10 md:pt-10",
  // NOTE: a page whose head reaches the edges has a bar over its top once it
  // is scrolled, and what is scrolled into view comes to rest under that bar.
  ToEdge: "scroll-pt-album-bar",
};

/** The name a page's own width is asked by, for a page whose layout goes by that width and not the screen's. */
export type PageContainer = "None" | "Search";

const PAGE_CONTAINER_CLASSES: Readonly<Record<PageContainer, string | undefined>> = {
  None: undefined,
  Search: "@container/search",
};

// NOTE: a page scrolls up and down only. A tile's record comes out past the
// page's edge at the end of a row, and must not make the page one that can
// be pushed sideways.
//
// The room at the page's foot, for the navigation and the island over it,
// has a name (`--page-foot`): a page that has to know how much of its box is
// left for what it shows reads it (an album's songs).
//
// The box is a stacking context of its own (`isolate`). On iOS the bar that
// says how far a page is scrolled is drawn with the box, and without this
// whatever in the page has a layer of its own was drawn over that bar: a
// shelf, which scrolls sideways, an album's head, the bar it draws back to.
const PAGE_BOX_CLASS =
  "relative isolate h-full overflow-x-hidden overflow-y-auto [--page-foot:calc(6rem+env(safe-area-inset-bottom))] pb-[var(--page-foot)] scroll-pb-24 group-data-player/shell:scroll-pb-40 group-data-player/shell:[--page-foot:calc(10rem+env(safe-area-inset-bottom))] md:scroll-pb-0 md:[--page-foot:3rem] md:group-data-player/shell:scroll-pb-28 md:group-data-player/shell:[--page-foot:7rem] focus-ring-inset";

/**
 * What a page says of its own box, beyond what every page's is: where its
 * content starts, and the name its own width is asked by (Search's:
 * `search-wide`).
 */
export type PageLook = Readonly<{ edges?: PageEdges | undefined; container?: PageContainer }>;

/**
 * Every page's root element, for the caller to fill. The root is the
 * scrolling box, so it takes keyboard focus and is named by the page's
 * title: arrow keys and Space scroll it. A kept page is `inert`: out of the
 * accessibility tree and the tab order, and unable to hold focus. Once the
 * player is there, every page ends with room for its island, for scrolling
 * and for the focus alike: the last row is never under it. On a narrow
 * screen the navigation floats over the foot of the page too, so every page
 * ends with room for it as well.
 */
export const PageBox = <M>(
  h: Html.H<M>,
  pageId: string,
  presence: Presence,
  { edges = "Margins", container = "None" }: PageLook = {},
) =>
  h.div
    .attrs({
      id: pageId,
      role: "region",
      "aria-labelledby": pageTitleIdOf(pageId),
      tabindex: "0",
      inert: presence === "OnScreen" ? undefined : "",
    })
    .class(PAGE_BOX_CLASS, PAGE_EDGES_CLASSES[edges], PAGE_CONTAINER_CLASSES[container]);

/** The error a failed result failed with: the catalog's, or that it could not be reached. */
const errorOf = (cause: Cause.Cause<CatalogError>): CatalogError =>
  Option.getOrElse(Cause.findErrorOption(cause), () => new Unreachable());

/** Whether a request for the page is on its way: said on the page's body as `aria-busy`. */
const busy = <A>(result: AsyncResult.AsyncResult<A, CatalogError>): "true" | "false" =>
  AsyncResult.isWaiting(result) ? "true" : "false";

/** What a page is given to draw each state of what it holds. */
export type PageDataOf<A, M> = Readonly<{
  result: AsyncResult.AsyncResult<A, CatalogError>;
  /** What the page is called in its failure: "Home could not load." */
  what: string;
  placeholder: () => View.Content<M>;
  content: (held: A) => View.Content<M>;
  /** What "Try again" says, in the failure. */
  onTryAgain: M;
  place?: FailurePlace;
}>;

/** A failure with nothing before it that is asked again: the page is on its way, as it was before it failed. */
const isAskedAgain = <A>(failure: AsyncResult.Failure<A, CatalogError>): boolean =>
  failure.waiting && Option.isNone(failure.previousSuccess);

/** What a page shows for each state of its data. */
export const PageData = <A, M>(
  h: Html.H<M>,
  words: Words,
  data: PageDataOf<A, M>,
): View.Content<M> =>
  AsyncResult.match(data.result, {
    onInitial: () => data.placeholder(),
    // NOTE: what is held is shown as it is, whether fresh, refreshing, or
    // left over from a refresh that failed. That a refresh failed is said
    // over the page, by the shell's notice, and not in it.
    onFailure: (failure) =>
      Option.match(failure.previousSuccess, {
        onNone: () =>
          isAskedAgain(failure)
            ? data.placeholder()
            : Failure(h, words, {
                what: data.what,
                error: errorOf(failure.cause),
                place: data.place ?? "Page",
                onTryAgain: data.onTryAgain,
              }),
        onSome: ({ value }) => data.content(value),
      }),
    onSuccess: ({ value }) => data.content(value),
  });

/**
 * A page's sections, one under another. A section the catalog had nothing
 * for is not there (`undefined`), since a title over nothing says less than
 * no title; when it had nothing for any of them the page says so, in one
 * quiet line.
 */
export const Sections = <M>(
  h: Html.H<M>,
  maybeSections: ReadonlyArray<View.Content<M> | undefined>,
  nothing: string,
) => {
  const sections = maybeSections.filter((section) => section !== undefined);
  return sections.length === 0
    ? h.p.class(QUIET_LINE_CLASS).children(nothing)
    : h.div.class(PAGE_SECTIONS_CLASS).children(sections);
};

// A SECTION'S PAGE

/**
 * A section: its head, which never depends on the catalog, over what the
 * catalog said for it. The head is the section's title and, at the far end
 * of its row, the way to Settings, on a narrow screen ("How it looks and
 * installs", 14): drawn here once, it is on every section drawn in this
 * frame. Search has a head of its own, its field, and none of this.
 */
export const SectionPage = <A, M>(
  h: Html.H<M>,
  words: Words,
  page: Readonly<{
    pageId: string;
    title: string;
    presence: Presence;
    /** What a link in the head says when it is pressed, as every link of the page does. */
    onLink: (route: AppRoute) => M;
  }>,
  data: Omit<PageDataOf<A, M>, "what" | "place">,
) =>
  PageBox(h, page.pageId, page.presence).children(
    h.header
      .class("flex items-center justify-between gap-4")
      .children(PageTitle(h, page.pageId, page.title), SettingsControl(h, words, page.onLink)),
    h.div
      .attr("aria-busy", busy(data.result))
      .children(PageData(h, words, { ...data, what: page.title })),
  );

// THE PAGE OF ONE THING

/**
 * What kind of thing a page is the page of, in the words the page uses when
 * it has no thing to speak of: what it is called until the catalog has told
 * its title, what it says when the catalog has no such thing, and why, as
 * far as the app can tell.
 */
export type DetailKind = Readonly<{
  pageId: string;
  name: string;
  notAvailable: string;
  gone: string;
}>;

/** A kind of thing with a page of its own, in the words of a language (`words.kinds`). */
export const kindOf = (words: Words, kind: keyof Words["kinds"], pageId: string): DetailKind => ({
  pageId,
  ...words.kinds[kind],
});

/** The catalog's reply for one thing: the thing, or that it has none such. */
export type DetailResult<A> = AsyncResult.AsyncResult<Option.Option<A>, CatalogError>;

/** What is held of a result: its success, or the success a failure came after. */
const heldOf = <A>(result: AsyncResult.AsyncResult<A, CatalogError>): Option.Option<A> =>
  AsyncResult.match(result, {
    onInitial: () => Option.none(),
    onFailure: ({ previousSuccess }) => Option.map(previousSuccess, ({ value }) => value),
    onSuccess: ({ value }) => Option.some(value),
  });

/** What a page of one thing is called: the thing's own title once the catalog has told it. */
export const detailTitleOf = <A>(
  kind: DetailKind,
  result: DetailResult<A>,
  toTitle: (found: A) => string,
): string =>
  Option.match(heldOf(result), {
    onNone: () => kind.name,
    onSome: Option.match({ onNone: () => kind.notAvailable, onSome: toTitle }),
  });

/**
 * The catalog has no such thing. That will not change, so there is nothing
 * to try again: the page says so.
 */
const NotAvailable = <M>(h: Html.H<M>, kind: DetailKind) =>
  h.div
    .class("max-w-md")
    .children(
      PageTitle(h, kind.pageId, kind.notAvailable),
      h.p.class("mt-4 text-muted").children(kind.gone),
    );

/**
 * The page's title while there is no thing to take it from. Loading, the
 * placeholders stand for it on screen and it is only said; after a failure
 * it heads the message.
 */
const Untitled = <A, M>(h: Html.H<M>, kind: DetailKind, result: DetailResult<A>) =>
  AsyncResult.match(result, {
    onInitial: () =>
      h.h1.attr("id", pageTitleIdOf(kind.pageId)).class("sr-only").children(kind.name),
    onFailure: (failure) => {
      if (Option.isSome(failure.previousSuccess)) {
        return undefined;
      }
      return isAskedAgain(failure)
        ? h.h1.attr("id", pageTitleIdOf(kind.pageId)).class("sr-only").children(kind.name)
        : PageTitle(h, kind.pageId, kind.name);
    },
    onSuccess: () => undefined,
  });

/**
 * The page of one thing. The root is keyed by the thing: another one is
 * another page, which starts at its top with its own pictures. `edges` and
 * `bodyClass` are for a page whose own layout needs them (an album's head
 * reaches the screen's edges; a track's page goes by its own width).
 */
export const DetailPage = <A, M>(
  h: Html.H<M>,
  words: Words,
  page: Readonly<{
    kind: DetailKind;
    key: string;
    presence: Presence;
    edges?: PageEdges;
    bodyClass?: string;
  }>,
  data: Readonly<{
    result: DetailResult<A>;
    placeholder: () => View.Content<M>;
    found: (found: A) => View.Content<M>;
    onTryAgain: M;
  }>,
) =>
  PageBox(h, page.kind.pageId, page.presence, { edges: page.edges })
    .key(page.key)
    .children(
      h.div
        .attr("aria-busy", busy(data.result))
        .class(page.bodyClass)
        .children(
          Untitled(h, page.kind, data.result),
          PageData(h, words, {
            result: data.result,
            what: page.kind.name,
            placeholder: data.placeholder,
            content: Option.match({
              onNone: () => NotAvailable(h, page.kind),
              onSome: data.found,
            }),
            onTryAgain: data.onTryAgain,
          }),
        ),
    );

// THE HEAD OF A PAGE OF ONE THING

/**
 * What stands beside the picture at a page's head: the thing's title alone,
 * or the title over two facts, what the thing is or whose it is, and how
 * many songs it has. With facts the words stand at the picture's foot; a
 * title alone stands at its middle.
 */
type HeadFacts = Readonly<{ whose: string; count: string }>;

/** Whether the head has facts under its title. */
type HeadWords = "TitleAlone" | "WithFacts";

const HEAD_CLASSES: Readonly<Record<HeadWords, string>> = {
  TitleAlone: "flex max-w-3xl gap-5 md:gap-7 items-center",
  WithFacts: "flex max-w-3xl gap-5 md:gap-7 items-end",
};

const HEAD_PICTURE_CLASS = "w-28 shrink-0 sm:w-40 md:w-48";

/** The picture beside the thing's title, at the head of its page. The title is the page's. */
export const DetailHead = <M>(
  h: Html.H<M>,
  head: Readonly<{ kind: DetailKind; picture: View.Content<M>; title: string; facts?: HeadFacts }>,
) =>
  h.div
    .class(HEAD_CLASSES[head.facts === undefined ? "TitleAlone" : "WithFacts"])
    .children(
      h.div.class(HEAD_PICTURE_CLASS).children(head.picture),
      h.div
        .class("min-w-0")
        .children(
          PageTitle(h, head.kind.pageId, head.title),
          head.facts === undefined
            ? undefined
            : [
                h.p.class("mt-1 text-lg text-muted").children(head.facts.whose),
                h.p.class("mt-2 text-sm text-muted tabular-nums").children(head.facts.count),
              ],
        ),
    );

const HEAD_PICTURE_PLACEHOLDER_CLASSES: Readonly<Record<"Round" | "Square", string>> = {
  Round:
    "animate-pulse bg-tile motion-reduce:animate-none w-28 shrink-0 sm:w-40 md:w-48 aspect-square rounded-full",
  Square:
    "animate-pulse bg-tile motion-reduce:animate-none w-28 shrink-0 sm:w-40 md:w-48 aspect-square rounded-xl",
};

/**
 * The head before the catalog has answered: a block for the picture, in the
 * picture's shape, beside a line for the title and, where the head will have
 * them, lines for its facts.
 */
export const DetailHeadPlaceholder = <M>(
  h: Html.H<M>,
  head: Readonly<{ shape: "Round" | "Square"; hasFacts: boolean }>,
) =>
  h.div
    .attr("aria-hidden", "true")
    .class(HEAD_CLASSES[head.hasFacts ? "WithFacts" : "TitleAlone"])
    .children(
      h.div.class(HEAD_PICTURE_PLACEHOLDER_CLASSES[head.shape]),
      h.div
        .class("min-w-0 flex-1")
        .children(
          head.hasFacts
            ? [
                h.div.class("animate-pulse bg-tile motion-reduce:animate-none h-9 w-4/5 rounded"),
                h.div.class(
                  "animate-pulse bg-tile motion-reduce:animate-none mt-3 h-6 w-2/5 rounded",
                ),
                h.div.class(
                  "animate-pulse bg-tile motion-reduce:animate-none mt-3 h-4 w-20 rounded",
                ),
              ]
            : h.div.class("animate-pulse bg-tile motion-reduce:animate-none h-9 w-3/5 rounded"),
        ),
    );
