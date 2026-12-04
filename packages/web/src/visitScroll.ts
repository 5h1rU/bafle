import { Mount } from "effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

// WHERE EACH VISIT OF A PAGE WAS LEFT

// A page that is kept, hidden, keeps its own scroll. But one of each kind is
// kept, and one album can be in the history twice: another album's page
// takes the place of the first's, and two visits of one album share one
// page. So where a page was left is kept for each visit of it, which is an
// entry of the history, and is put back as the listener goes back or forward
// to that entry (navigation rule 9).

/** How the page on screen is to stand as it takes the screen. */
export const Stands = Schema.Literals([
  /** Where this visit of it was left: gone back or forward to. */
  "AsLeft",
  /** At its top: chosen by a link, with no page of its own behind. */
  "AtTop",
  /** As it is: chosen by a link, over a page of its own that was kept. */
  "AsItStands",
]);

export const Visit = Schema.Struct({
  /** The page's box, or none where what is on screen keeps its own scroll: a section, which is one page for every visit, and the player. */
  pageId: Schema.NullOr(Schema.String),
  address: Schema.String,
  /** The position of the page's entry in the history. */
  at: Schema.Number,
  stands: Stands,
});
export type Visit = typeof Visit.Type;

type Left = Readonly<{ address: string; top: number }>;

/**
 * Follows the scroll of the page on screen, under the element it is bound
 * to, and puts each page back where its visit was left. Where they were left
 * is the document's and no part of a Model: nothing is drawn from it.
 */
// NOTE: the change of visit is heard in the commit that draws its page, so
// the page is where it was left before it is painted, and before a view
// transition pictures it. A Command would come after.
export const keepVisitScroll = (element: HTMLElement, first: Visit) => {
  const left = new Map<number, Left>();
  const pageOf = ({ pageId }: Visit): HTMLElement | null =>
    pageId === null ? null : element.ownerDocument.getElementById(pageId);
  const shown = { visit: first, page: pageOf(first) };

  const note = (): void => {
    const { visit, page } = shown;
    if (page === null) return;
    left.set(visit.at, { address: visit.address, top: page.scrollTop });
  };

  // NOTE: a page that gives its place to another of its kind has left the
  // document by the time that is heard, and a page out of the document says
  // it is at its top. So it is followed as it scrolls.
  const onScroll = ({ target }: Event): void => {
    if (!(target instanceof HTMLElement) || target.id !== shown.visit.pageId) return;
    shown.page = target;
    note();
  };

  const show = (visit: Visit): void => {
    const before = shown.visit;
    if (visit.at === before.at && visit.address === before.address) {
      shown.visit = visit;
      return;
    }
    if (shown.page?.isConnected === true) note();
    const page = pageOf(visit);
    shown.visit = visit;
    shown.page = page;
    if (page === null) return;
    const isSamePage = visit.address === before.address;
    const known = left.get(visit.at);
    // NOTE: where the visit stands as it takes the screen is where it was
    // left, until it scrolls, and is kept as that. A link takes the place of
    // all that was ahead, so its entry is at a position another visit had:
    // left unsaid, a visit that never scrolled and then gave its place to
    // another page of its kind was put back, gone back to, where that other
    // visit was left. It is read off the page only where nothing here set it.
    const stands = (top: number): void => {
      left.set(visit.at, { address: visit.address, top });
    };
    if (visit.stands === "AsLeft" && known?.address === visit.address) {
      page.scrollTop = known.top;
      stands(known.top);
    } else if (visit.stands !== "AsItStands" && !isSamePage) {
      page.scrollTop = 0;
      stands(0);
    } else {
      stands(page.scrollTop);
    }
  };

  element.addEventListener("scroll", onScroll, { capture: true, passive: true });
  return { show, stop: () => element.removeEventListener("scroll", onScroll, { capture: true }) };
};

/** Bound once by the shell, round every page. */
export const KeepVisitScroll = Mount.make(
  "KeepVisitScroll",
  { args: Visit },
  (element: HTMLElement, first, changes) =>
    Effect.acquireRelease(
      Effect.sync(() => keepVisitScroll(element, first)),
      ({ stop }) => Effect.sync(stop),
    ).pipe(
      Effect.flatMap(({ show }) =>
        Stream.runForEach(changes, (visit) => Effect.sync(() => show(visit))),
      ),
      Effect.andThen(Effect.never),
      Effect.scoped,
    ),
);
