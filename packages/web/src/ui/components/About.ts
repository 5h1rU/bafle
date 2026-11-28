import type { Html } from "@effect/ui/html";
import { Popover } from "@effect/ui-kit";
import { AUTHOR, AUTHOR_HANDLES, AUTHOR_HREFS, AUTHOR_PLACES, type AuthorPlace } from "../about.ts";
import { DetailsIcon, LinkedInIcon, XIcon } from "./Icon.ts";
import { iconControlClass } from "./Control.ts";
import { MENU_CLASS, MENU_PLACE } from "./Menu.ts";

// WHO MADE THE APP, FROM HOME'S HEAD ON A NARROW SCREEN

// "How it looks and installs", 14: the Foldkit app's (`aboutView` in
// `src/view/about.ts`), drawn over ui-kit's `Popover`. On a narrow screen
// there is no navigation's column to stand at the foot of (`Credit.ts`), so
// Home alone has a control at the far end of its title's row, a ring with an
// i, that opens the same words in the look of the app's menus. Whether it is
// open is its owner's to keep (`isOpen`): the popover asks for it to open and
// close, and a press anywhere else closes it, as does another page taking the
// screen. Which of the two is drawn, this or the credit, is the style
// sheet's alone (`md:hidden`).

const MADE_BY = "Made by";

const PLACE_ICONS: Readonly<Record<AuthorPlace, typeof XIcon>> = {
  X: XIcon,
  LinkedIn: LinkedInIcon,
};

// NOTE: the control is drawn out past the title's line above and below, and
// to the page's edge, so that the title's row is no taller for it and its
// mark stands where the page's own edge is: a margin, the one thing a view
// adds to a control that is a mark alone, on a page (`iconControlClass` in
// `Control.ts`).
const ABOUT_BUTTON_MARGIN = "-my-1 -mr-2.5";

/** What hears the press that closes it, over the whole screen: a menu's backdrop (`Menu.ts`), drawn only on a narrow screen. */
const ABOUT_BACKDROP_CLASS = "fixed inset-0 touch-none md:hidden";

const ABOUT_LINK_CLASS =
  "flex items-center justify-between gap-8 border-t border-line px-4 py-3 hover:bg-panel focus-ring-inset active:bg-tile";

/**
 * A link to a place the author is found. It leaves the app, so it opens
 * beside it: the music goes on. What they are called there says nothing of
 * the place to someone who cannot see its mark, so the place is named first,
 * in words that are only heard.
 */
const PlaceLink = <M>(h: Html.H<M>, place: AuthorPlace) =>
  h.a
    .attrs({ href: AUTHOR_HREFS[place], target: "_blank", rel: "noopener noreferrer" })
    .class(ABOUT_LINK_CLASS)
    .children(
      h.span.class("sr-only").children(`${place}: `),
      h.span(AUTHOR_HANDLES[place]),
      PLACE_ICONS[place](h, "size-4 shrink-0 text-muted"),
    );

/**
 * The control at the head of Home, on a narrow screen, and what it opens:
 * who made the app, and a link to each place they are found, with what they
 * are called there written beside its mark.
 */
export const About = <M>(
  h: Html.H<M>,
  options: Readonly<{ isOpen: boolean; onRequestedOpen: M; onRequestedClose: M }>,
) =>
  Popover(h, {
    key: "about",
    props: { open: options.isOpen, modal: false, ...MENU_PLACE },
    onEmit: {
      RequestedOpen: () => options.onRequestedOpen,
      RequestedClose: () => options.onRequestedClose,
      Settled: () => undefined,
    },
    view: (popover) =>
      h.div.class("relative md:hidden").children(
        popover
          .trigger({
            element: h.button
              .attrs({
                id: "about-button",
                "aria-label": "About Bafle",
                ...(popover.mounted ? { "data-open": "" } : {}),
              })
              .style(popover.mounted ? { position: "relative", zIndex: "1" } : {}),
          })
          .class(ABOUT_BUTTON_MARGIN, iconControlClass("OnPage"))
          .children(DetailsIcon(h, "size-6")),
        popover.portal(h.dialog)?.children(
          popover.backdrop(h.div)?.class(ABOUT_BACKDROP_CLASS),
          popover.positioner(h.div).children(
            popover
              .popup(h.div)
              // NOTE: the words, in the look of a menu, drawn only on a narrow screen.
              .class(MENU_CLASS, "md:hidden")
              .children(
                h.div
                  .class("px-4 py-3")
                  .children(
                    h.p.class("text-xs text-muted").children(MADE_BY),
                    h.p.class("font-semibold").children(AUTHOR),
                  ),
                h.ul
                  .attr("role", "list")
                  .children(
                    AUTHOR_PLACES.map((place) => h.li.key(place).children(PlaceLink(h, place))),
                  ),
              ),
          ),
        ),
      ),
  });
