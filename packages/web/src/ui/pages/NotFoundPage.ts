import type { Html } from "@effect/ui/html";
import { AppLink } from "../components/AppLink.ts";
import { pillClass } from "../components/Control.ts";
import { PageBox, PageTitle } from "../components/Page.ts";
import { AppRoute } from "../routes.ts";
import { PAGE_IDS } from "../view/documentIds.ts";

// A PAGE THAT IS NOT THERE

// What the app shows at an address it has no page for: the Foldkit app's
// (`src/page/notFound.ts`). It needs nothing of the catalog, so it is a view
// function the shell draws as it takes the screen, with the way Home.

const PAGE_ID = PAGE_IDS.NotFound;

export const NOT_FOUND_TITLE = "Page not found";

const GO_HOME_CLASS = `mt-6 inline-block ${pillClass("Filled", "Short")}`;

/** The page at `path`, which leads nowhere. */
export const NotFoundPage = <M>(h: Html.H<M>, path: string, onLink: (route: AppRoute) => M) =>
  PageBox(h, PAGE_ID, "OnScreen").children(
    PageTitle(h, PAGE_ID, NOT_FOUND_TITLE),
    h.p.class("mt-4 break-all text-muted").children(`Nothing lives at ${path}.`),
    AppLink(h, AppRoute.Home(), onLink).class(GO_HOME_CLASS).children("Go to Home"),
  );
