import { Html } from "@effect/ui/html";
import { AppRoute } from "../routes.ts";
import { NAVIGATION_ID } from "../view/documentIds.ts";
import { AppLink } from "./AppLink.ts";
import { PressButton } from "./Control.ts";
import { BREATHES_CLASS, GenresIcon, HomeIcon, NewIcon, RadioIcon, SearchIcon } from "./Icon.ts";
import type { Words } from "../words/words.ts";

// THE NAVIGATION

// The app's navigation (navigation rule 11, "How it looks and installs" 4). On
// a narrow screen it floats over the foot of the page: a menu of four sections
// and Search apart at the far end, and the menu draws back to a circle as the
// page goes down. Where it stands, whole or drawn back, is the shell's to say
// (`data-navigation`, which the `minimized:` variant reads), and how each
// piece moves there is the style sheet's (`view/dock.css`, which finds them by
// their `dock-` names). Beside the page, from 48rem, it is a column of rows,
// and that is the style sheet's alone.
//
// NOTE: each item's link is an `AppLink`: the shell hears the press and
// holds the page until it can take the screen (navigation rule 1).

/** The sections of the navigation's menu. Search is a section too, and stands apart from them. */
export type MenuSection = "Home" | "New" | "Genres" | "Radio";

/** The pages the navigation leads to: the sections of the app, each kept once it has loaded. */
export type Destination = MenuSection | "Search";

// NOTE: the order is the menu's: Search is last, apart from the menu, and
// each item of the menu finds its way into the circle by its place
// (`CIRCLE_ITEM_CLASSES`).
const DESTINATIONS: ReadonlyArray<Destination> = ["Home", "New", "Genres", "Radio", "Search"];

const isDestination = (tag: AppRoute["_tag"]): tag is Destination =>
  tag === "Home" || tag === "New" || tag === "Genres" || tag === "Radio" || tag === "Search";

const MENU_ROUTES: Readonly<Record<MenuSection, AppRoute>> = {
  Home: AppRoute.Home(),
  New: AppRoute.New(),
  Genres: AppRoute.Genres(),
  Radio: AppRoute.Radio(),
};

/**
 * Where each item of the navigation leads. Search leads back to what the
 * listener last had in its field, so it is found as it was left: the same
 * text in the field and, under it, what the catalog found for it.
 */
export const destinationRoute = (
  destination: Destination,
  maybeSearchText: string | undefined,
): AppRoute =>
  destination === "Search"
    ? maybeSearchText === undefined
      ? AppRoute.Search()
      : AppRoute.Search({ search: { q: maybeSearchText } })
    : MENU_ROUTES[destination];

const DESTINATION_ICONS: Readonly<Record<Destination, typeof HomeIcon>> = {
  Home: HomeIcon,
  New: NewIcon,
  Genres: GenresIcon,
  Radio: RadioIcon,
  Search: SearchIcon,
};

/** A surface that floats over the page: the page is seen through it, blurred. */
const FLOATING_CLASS = "border border-line bg-panel/85 shadow-lg backdrop-blur-xl";

const MENU_ITEM_CLASS = "dock-item min-w-0 grow basis-0 p-1 md:grow-0 md:basis-auto md:p-0";

/**
 * The item for where the listener is, which stays when the menu draws back:
 * its icon goes to the middle of the circle, whichever item it is.
 */
// NOTE: the menu's items keep their full layout slots. They are of one
// width, so the nth of them has its centre (n - 0.5) of its own widths from
// the menu's near end, and the circle's centre is 1.75rem from it.
// `dock-current` is what the style sheet times its way by (view/dock.css).
const CIRCLE_ITEM_CLASSES: Readonly<Record<MenuSection, string>> = {
  Home: "dock-current minimized:transform-[translateX(calc(1.75rem-50%))]",
  New: "dock-current minimized:transform-[translateX(calc(1.75rem-150%))]",
  Genres: "dock-current minimized:transform-[translateX(calc(1.75rem-250%))]",
  Radio: "dock-current minimized:transform-[translateX(calc(1.75rem-350%))]",
};

const LEAVING_ITEM_CLASS = "minimized:invisible minimized:opacity-0";

// NOTE: beside the page, on a wide screen, every item is a row of the same
// kind (the `md:` utilities at the end of each link's class list).
//
// Drawn back, the item in the circle is a picture of where the listener is
// and no longer a way there: the control that brings the menu out lies over
// it and is the one thing in the circle to press or to focus. A link that
// only ignored the pointer would still be reached with the keyboard, and
// Enter on it would open its section again, from the top. So the link stops
// being there (`minimized:invisible` takes it out of the order of focus and
// out of what is said aloud) and its icon alone is still drawn.
const MENU_LINK_CLASSES: Readonly<Record<"InCircle" | "Leaving", string>> = {
  InCircle:
    "pointer-events-auto flex h-full touch-manipulation flex-col items-center justify-center rounded-full text-muted transition-colors duration-200 hover:text-ink data-marked:text-accent minimized:pointer-events-none minimized:text-ink minimized:data-marked:text-accent keyboard:transition-none! focus-ring-inset md:h-auto md:w-auto md:flex-row md:justify-start md:gap-3 md:rounded-lg md:border-0 md:bg-transparent md:px-3 md:py-2 md:text-muted md:shadow-none md:backdrop-blur-none md:hover:text-ink md:data-marked:bg-accent-wash md:data-marked:text-accent minimized:invisible",
  Leaving:
    "pointer-events-auto flex h-full touch-manipulation flex-col items-center justify-center rounded-full text-muted transition-colors duration-200 hover:text-ink data-marked:text-accent minimized:pointer-events-none minimized:text-ink minimized:data-marked:text-accent keyboard:transition-none! focus-ring-inset md:h-auto md:w-auto md:flex-row md:justify-start md:gap-3 md:rounded-lg md:border-0 md:bg-transparent md:px-3 md:py-2 md:text-muted md:shadow-none md:backdrop-blur-none md:hover:text-ink md:data-marked:bg-accent-wash md:data-marked:text-accent",
};

/** An item's name under its icon. Drawn back, the circle has room for the icon alone. */
const MENU_NAME_CLASS =
  "dock-name text-10 leading-4 font-medium minimized:opacity-0 md:text-sm md:leading-normal";

/**
 * Search keeps its place at the far end, and is a little smaller while the
 * menu is drawn back: the row is then the island's, with a circle at each end.
 */
// NOTE: the margin before Search takes whatever of the row the menu does not:
// nothing while the menu is whole, and the island's room once it has drawn
// back. Search itself never moves.
const SEARCH_ITEM_CLASS =
  "ml-auto flex h-14 w-16 shrink-0 items-center justify-center pl-2 md:ml-0 md:block md:h-auto md:w-auto md:pl-0";

const SEARCH_LINK_CLASS =
  "dock-search pointer-events-auto flex size-14 touch-manipulation items-center justify-center rounded-full text-ink data-marked:text-accent minimized:transform-[scale(calc(44/56))] border border-line bg-panel/85 shadow-lg backdrop-blur-xl focus-ring-inset md:h-auto md:w-auto md:flex-row md:justify-start md:gap-3 md:rounded-lg md:border-0 md:bg-transparent md:px-3 md:py-2 md:text-muted md:shadow-none md:backdrop-blur-none md:hover:text-ink md:data-marked:bg-accent-wash md:data-marked:text-accent";

/** Where an item's icon stands: in the menu as it goes, in the circle, or Search's. */
type IconPlace = "Leaving" | "InCircle" | "Search";

// NOTE: in the circle, the icon stood over its name, which is gone from the
// circle: it comes down to the circle's middle. Search is made smaller as
// one piece, and its icon is made as much larger within it: the icon keeps
// its size while its circle draws in.
const ICON_CLASSES: Readonly<Record<IconPlace, Readonly<Record<"Still" | "Breathing", string>>>> = {
  Leaving: {
    Still: "size-6 md:size-5",
    Breathing: Html.classNames("size-6 md:size-5", BREATHES_CLASS),
  },
  InCircle: {
    Still: "size-6 md:size-5 minimized:visible minimized:transform-[translateY(0.5rem)]",
    Breathing: Html.classNames(
      "size-6 md:size-5 minimized:visible minimized:transform-[translateY(0.5rem)]",
      BREATHES_CLASS,
    ),
  },
  Search: {
    Still: "size-6 md:size-5 minimized:transform-[scale(calc(56/44))]",
    Breathing: Html.classNames(
      "size-6 md:size-5 minimized:transform-[scale(calc(56/44))]",
      BREATHES_CLASS,
    ),
  },
};

/** Where each of the menu's sections stands in it, from its near end. */
const MENU_PLACES: Readonly<Record<MenuSection, number>> = { Home: 0, New: 1, Genres: 2, Radio: 3 };

const CIRCLE_CLASS =
  "dock-circle absolute top-1.5 left-1.5 size-11 rounded-full opacity-0 minimized:opacity-100 border border-line bg-panel/85 shadow-lg backdrop-blur-xl";

/**
 * The menu's surface: whole, cut wide of its own box so that its shadow is
 * drawn, and drawn back, cut to the circle at its near end and clear, since
 * the circle is a piece of its own.
 */
const SURFACE_CLASS = Html.classNames(
  "dock-surface absolute inset-y-0 right-16 left-0 rounded-full max-md:[clip-path:inset(-2rem_round_4rem)] minimized:opacity-0 minimized:[clip-path:inset(0.375rem_calc(100%-3.125rem)_0.375rem_0.375rem_round_2rem)]",
  FLOATING_CLASS,
);

/**
 * The mark of the section on screen: one piece the size of an item's ground,
 * a quarter of the menu less the room round it, moved along by as many
 * places as the section has before it (`--dock-place`). Drawn back, the menu
 * has no mark: the circle is where the listener is.
 */
const MARK_CLASSES: Readonly<Record<"Shown" | "Gone", string>> = {
  Shown:
    "dock-mark absolute inset-y-1 left-1 w-[calc((100%-4rem)/4-0.5rem)] transform-[translateX(calc(var(--dock-place)*(100%+0.5rem)))] rounded-full bg-ink/10 opacity-100 minimized:opacity-0",
  Gone: "dock-mark absolute inset-y-1 left-1 w-[calc((100%-4rem)/4-0.5rem)] transform-[translateX(calc(var(--dock-place)*(100%+0.5rem)))] rounded-full bg-ink/10 opacity-0",
};

const SHOW_NAVIGATION_CLASS =
  "pointer-events-auto absolute top-1.5 left-1.5 hidden size-11 cursor-pointer touch-manipulation rounded-full focus-ring minimized:block";

/** What the navigation is drawn from: what the shell knows of where the listener is and where they are going. */
export type DockOf<M> = Readonly<{
  /** What the page on screen is. Its item is the current one: `aria-current`. */
  onScreen: AppRoute["_tag"];
  /** What the latest intention leads to, while its page is on its way. */
  headedFor: AppRoute["_tag"] | undefined;
  /**
   * The section the circle shows: the one on screen, or on a page that is none
   * of the menu's the nearest one behind it, and Home when there is none
   * (`circleSectionOf` in `routes.ts`).
   */
  inCircle: MenuSection;
  /** What the listener last had in Search's field, which Search leads back to. */
  maybeSearchText: string | undefined;
  /** What a press of the circle says. */
  onShowNavigation: M;
  /** What a plain press of an item says: that the listener chose its page. */
  onLink: (route: AppRoute) => M;
}>;

/**
 * The destination the navigation marks: the one the listener chose, from the
 * moment they choose it, and otherwise the one on screen. The mark answers
 * the press and does not wait for the page: a mark that moved only once the
 * page had come would read as the app being slow to hear. Which page is on
 * screen is still said by `aria-current`, which moves when the page does. A
 * page that is no destination of the navigation, an album chosen from a
 * tile, leaves the mark where it is.
 */
const markedOf = <M>(dock: DockOf<M>): Destination | undefined => {
  if (dock.headedFor !== undefined && isDestination(dock.headedFor)) {
    return dock.headedFor;
  }
  return isDestination(dock.onScreen) ? dock.onScreen : undefined;
};

/**
 * The app is heading for this destination and its page is not on screen yet.
 * A track is no destination of the navigation, and neither is an album, an
 * artist, a playlist, a genre or a station: the row it was opened from says
 * that it is loading, or the tile.
 */
const isLoading = <M>(dock: DockOf<M>, destination: Destination): boolean =>
  dock.onScreen !== destination && dock.headedFor === destination;

const iconPlaceOf = (destination: Destination, isInCircle: boolean): IconPlace => {
  if (destination === "Search") {
    return "Search";
  }
  return isInCircle ? "InCircle" : "Leaving";
};

/**
 * One item of the navigation. The current item is the page on screen: while
 * a destination loads, the listener is still where they were, and the item
 * they chose is the one marked busy.
 */
const Item = <M>(h: Html.H<M>, words: Words, dock: DockOf<M>, destination: Destination) => {
  const isCurrent = dock.onScreen === destination;
  const loading = isLoading(dock, destination);
  const isInCircle = destination === dock.inCircle;
  const linkClass =
    destination === "Search"
      ? SEARCH_LINK_CLASS
      : MENU_LINK_CLASSES[isInCircle ? "InCircle" : "Leaving"];

  return h.li
    .key(destination)
    .class(
      destination === "Search"
        ? SEARCH_ITEM_CLASS
        : Html.classNames(
            MENU_ITEM_CLASS,
            isInCircle ? CIRCLE_ITEM_CLASSES[destination] : LEAVING_ITEM_CLASS,
          ),
    )
    .children(
      AppLink(h, destinationRoute(destination, dock.maybeSearchText), dock.onLink)
        .attrs({
          "aria-current": isCurrent ? "page" : undefined,
          "data-current": isCurrent ? "" : undefined,
          "aria-busy": loading ? "true" : "false",
          "data-marked": markedOf(dock) === destination ? "" : undefined,
        })
        .class(linkClass)
        .children(
          // While its page is on its way the icon itself breathes: it is the
          // thing that was pressed, and it stays what it is.
          DESTINATION_ICONS[destination](
            h,
            ICON_CLASSES[iconPlaceOf(destination, isInCircle)][loading ? "Breathing" : "Still"],
          ),
          // NOTE: at the foot of a narrow screen Search is its icon alone: its name is still said.
          h.span
            .class(
              destination === "Search"
                ? "max-md:sr-only md:text-sm md:font-medium"
                : MENU_NAME_CLASS,
            )
            .children(words.pages[destination]),
        ),
    );
};

/**
 * The menu's own surface on a narrow screen: one piece behind its items,
 * which draws back to a circle around the item that stays. The circle is a
 * little smaller than the menu is tall, and stands where the menu's near
 * end was, so nothing is seen to jump.
 *
 * Over the surface, under the items, is the navigation's mark. It is one
 * piece for the whole menu and not each item's own ground, so that it
 * travels from the item the listener left to the one they chose, and it
 * sets off as they choose (`markedOf`; `dock-mark` is what the style sheet
 * times its way by, in view/dock.css). When what is marked is none of the
 * menu's, it is not shown, and waits where the circle's section is.
 */
const MenuSurface = <M>(h: Html.H<M>, dock: DockOf<M>) => {
  const marked = markedOf(dock);
  const markedSection = marked === undefined || marked === "Search" ? undefined : marked;
  return h.div
    .attr("aria-hidden", "true")
    .class("pointer-events-none md:hidden")
    .children(
      h.div.class(CIRCLE_CLASS),
      h.div.class(SURFACE_CLASS),
      h.div
        .style({ "--dock-place": String(MENU_PLACES[markedSection ?? dock.inCircle]) })
        .class(MARK_CLASSES[markedSection === undefined ? "Gone" : "Shown"]),
    );
};

/**
 * What a press of the circle does. The circle shows the item for where the
 * listener is and leads nowhere: a press brings the menu out again, where
 * the page stands. This control lies over the circle, and is only there
 * while the menu is drawn back, on a narrow screen.
 *
 * On Search the circle shows a section the listener is not on: the one they
 * came from. There a press brings the menu out and goes to that section
 * too, as its item in the menu would, so it is not a press to open the menu
 * and another to leave Search. The control says where it leads.
 */
const ShowNavigation = <M>(h: Html.H<M>, words: Words, dock: DockOf<M>) =>
  PressButton(h, dock.onShowNavigation)
    .attrs(
      dock.onScreen === "Search"
        ? {
            "aria-label": words.navigation.goTo(words.pages[dock.inCircle]),
            "data-section": dock.inCircle,
          }
        : {
            "aria-label": words.navigation.show,
            "aria-expanded": "false",
            "data-section": dock.inCircle,
          },
    )
    .class(SHOW_NAVIGATION_CLASS);

/** The navigation: its surface, its items, and the control over the circle. */
export const DockNavigation = <M>(h: Html.H<M>, words: Words, dock: DockOf<M>) =>
  h.nav
    .attrs({ "aria-label": words.navigation.name, id: NAVIGATION_ID })
    .class("relative max-md:h-14")
    .children(
      MenuSurface(h, dock),
      h.ul
        .attr("role", "list")
        .class("relative flex h-full md:flex-col md:gap-1")
        .children(DESTINATIONS.map((destination) => Item(h, words, dock, destination))),
      ShowNavigation(h, words, dock),
    );
