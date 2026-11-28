import type { Html } from "@effect/ui/html";
import { AUTHOR, AUTHOR_HANDLES, AUTHOR_HREFS, AUTHOR_PLACES, type AuthorPlace } from "../about.ts";
import { LinkedInIcon, XIcon } from "./Icon.ts";

// WHO MADE THE APP, AT THE FOOT OF THE NAVIGATION

// "How it looks and installs", 14: the Foldkit app's (`creditView` in
// `src/view/about.ts`), with its class lists whole and the same words. What
// Home's control opens on a narrow screen is the `About` popover's (step 10
// of the move).

const MADE_BY = "Made by";

const PLACE_ICONS: Readonly<Record<AuthorPlace, typeof XIcon>> = {
  X: XIcon,
  LinkedIn: LinkedInIcon,
};

// NOTE: a mark answers a press over a place larger than itself, and the
// place is no taller than the name's own line: the credit is two lines set
// close, and no mark makes the second one taller.
const CREDIT_LINK_CLASS =
  "flex size-5 items-center justify-center rounded-md hover:bg-accent-wash hover:text-ink focus-ring-inset";

/**
 * A link to a place the author is found. It leaves the app, so it opens
 * beside it: the music goes on. What they are called there says nothing of
 * the place to someone who cannot see its mark, so the place is named first,
 * in words that are only heard. Here the place is its mark alone, a control
 * to press: what the author is called there is only heard too.
 */
const PlaceLink = <M>(h: Html.H<M>, place: AuthorPlace) =>
  h.a
    .attrs({ href: AUTHOR_HREFS[place], target: "_blank", rel: "noopener noreferrer" })
    .class(CREDIT_LINK_CLASS)
    .children(
      h.span.class("sr-only").children(`${place}: `),
      h.span.class("sr-only").children(AUTHOR_HANDLES[place]),
      PLACE_ICONS[place](h, "size-3.5 shrink-0"),
    );

/**
 * Who made the app, at the foot of the navigation's column: "Made by" on a
 * line of its own and, close under it, the name with the places they are
 * found right after it. The column is only there beside the page: on a
 * narrow screen the navigation floats over the page's foot and has no room
 * for this, and Home's control says it.
 */
export const Credit = <M>(h: Html.H<M>) =>
  h.div.class("mt-auto hidden pt-6 pl-3 text-muted md:block").children(
    h.p.class("text-11 leading-3").children(MADE_BY),
    h.div.class("flex items-center gap-1").children(
      h.p.class("text-xs leading-5 font-medium whitespace-nowrap text-ink").children(AUTHOR),
      h.ul
        .attr("role", "list")
        .class("flex shrink-0")
        .children(AUTHOR_PLACES.map((place) => h.li.key(place).children(PlaceLink(h, place)))),
    ),
  );
