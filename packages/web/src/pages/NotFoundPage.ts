import type { Html } from "@effect/ui/html";
import { AppLink } from "../components/AppLink.ts";
import { pillClass } from "../components/Control.ts";
import { PageBox, PageTitle } from "../components/Page.ts";
import { AppRoute } from "../routes.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import type { Words } from "../words/words.ts";

// A PAGE THAT IS NOT THERE

// What the app shows at an address it has no page for. It needs nothing of the
// catalog, so it is a view function the shell draws as it takes the screen,
// with the way Home.

const PAGE_ID = PAGE_IDS.NotFound;

const GO_HOME_CLASS = `mt-6 inline-block ${pillClass("Filled", "Short")}`;

/** The page at `path`, which leads nowhere. */
export const NotFoundPage = <M>(
  h: Html.H<M>,
  words: Words,
  path: string,
  onLink: (route: AppRoute) => M,
) =>
  PageBox(h, PAGE_ID, "OnScreen").children(
    PageTitle(h, PAGE_ID, words.pages.NotFound),
    h.p.class("mt-4 break-all text-muted").children(words.notFound.nothingAt(path)),
    AppLink(h, AppRoute.Home(), onLink).class(GO_HOME_CLASS).children(words.notFound.goHome),
  );
