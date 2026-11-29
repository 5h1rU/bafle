import type { Html } from "@effect/ui/html";
import { PageBox, PageTitle, QUIET_LINE_CLASS } from "../components/Page.ts";
import type { AppRoute } from "../routes.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import type { Presence } from "../view/layout.ts";

// A PAGE NOT YET MOVED

// The shell holds every page in its place from the start (navigation rule
// 9), but only the four sections are drawn by Effect UI yet: every other
// page is this, its box with its id and a title, until the step of the move
// that ports it (`EFFECT_UI_MIGRATION.md`, steps 13 and 14). The shell asks
// the catalog for it all the same, so that it waits for and keeps it as it
// will. The sections' names stay in the table below, since the shell names
// every page from it.

/** What each page not yet moved is called while it stands in. */
const NAMES: Readonly<Record<AppRoute["_tag"], string>> = {
  Home: "Home",
  New: "New",
  Genres: "Genres",
  Radio: "Radio",
  Search: "Search",
  Track: "Song",
  Album: "Album",
  Artist: "Artist",
  Playlist: "Playlist",
  Genre: "Genre",
  Station: "Station",
  NotFound: "Page not found",
};

/** A page not yet moved: its box, named, with a line that says so. */
export const PageToCome = <M>(h: Html.H<M>, kind: AppRoute["_tag"], presence: Presence) =>
  PageBox(h, PAGE_IDS[kind], presence).children(
    PageTitle(h, PAGE_IDS[kind], NAMES[kind]),
    h.p.class(QUIET_LINE_CLASS).children("This page comes with a later step of the move."),
  );

/** What a page is called on the shell, in the document's title and in what is said of it. */
export const pageNameOf = (kind: AppRoute["_tag"]): string => NAMES[kind];
