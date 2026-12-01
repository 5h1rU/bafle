import type { Html } from "@effect/ui/html";
import { AppRoute } from "../routes.ts";
import type { Words } from "../words/words.ts";
import { AppLink } from "./AppLink.ts";
import { iconControlClass } from "./Control.ts";
import { SettingsIcon } from "./Icon.ts";

// THE WAY TO SETTINGS

// "How it looks and installs", 14. Settings is a page (`/settings`) and no
// section of the navigation's menu, so the way to it stands apart from the
// menu: where the navigation is a column, from 48rem, at the column's foot,
// a row like the menu's own; on a narrow screen, where there is no column, a
// cog at the far end of each section's title, in the head every section is
// drawn with (`SectionPage` in `Page.ts`). Which of the two is drawn is the style
// sheet's alone. Each is an `AppLink`, as every way through the app is.

/**
 * What the focus is given back by when Settings is left (`focusOn` in
 * `App.ts`). The cog says an attribute and has no id: each section has one,
 * and the sections kept behind the one on screen are in the document too.
 */
export const SETTINGS_CONTROL_ATTRIBUTE = "data-settings-control";
export const SETTINGS_ROW_ID = "settings-row";

// NOTE: the control is drawn out past the title's line above and below, and
// to the page's edge, so that the title's row is no taller for it and its
// mark stands where the page's own edge is: a margin, the one thing a view
// adds to a control that is a mark alone, on a page (`iconControlClass` in
// `Control.ts`).
const CONTROL_MARGIN = "-my-1 -mr-2.5";

/** The cog at the far end of a section's title, on a narrow screen. */
export const SettingsControl = <M>(h: Html.H<M>, words: Words, onLink: (route: AppRoute) => M) =>
  h.div.class("md:hidden").children(
    AppLink(h, AppRoute.Settings(), onLink)
      .attrs({ [SETTINGS_CONTROL_ATTRIBUTE]: "", "aria-label": words.pages.Settings })
      .class(CONTROL_MARGIN, iconControlClass("OnPage"))
      .children(SettingsIcon(h, "size-6")),
  );

// NOTE: a row of the navigation's column, as the menu's items are drawn there
// (`MENU_LINK_CLASSES` in `DockNavigation.ts`), and lit the same way while
// its page is on screen.
const ROW_CLASS =
  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted hover:text-ink focus-ring-inset data-current:bg-accent-wash data-current:text-accent";

/** The row at the foot of the navigation's column, where there is one. */
export const SettingsRow = <M>(
  h: Html.H<M>,
  words: Words,
  options: Readonly<{ isOnScreen: boolean; onLink: (route: AppRoute) => M }>,
) =>
  h.div.class("mt-auto hidden pt-6 md:block").children(
    AppLink(h, AppRoute.Settings(), options.onLink)
      .attrs({
        id: SETTINGS_ROW_ID,
        "aria-current": options.isOnScreen ? "page" : undefined,
        "data-current": options.isOnScreen ? "" : undefined,
      })
      .class(ROW_CLASS)
      .children(SettingsIcon(h, "size-5 shrink-0"), words.pages.Settings),
  );
