import type { AppRoute } from "../routes.ts";

// The ids and marks the document is read by, outside the views that draw
// them: the pages, whose scroll moves the navigation, and Search's field,
// which a drag under it lets go of (`services/DocumentGestures.ts`).
//
// NOTE: the Foldkit app's own (`PAGE_IDS` in `src/view/layout.ts`,
// `SEARCH_FIELD_ID` and `SEARCH_FIELD_BOX_ATTRIBUTE` in `src/command.ts`),
// written again with the same values: `command.ts` is built on Foldkit, and
// `layout.ts` is a Foldkit view module, both replaced when the shell and
// Search are ported (steps 11 and 13), which draw these ids from here.

/**
 * The id of each page. Several pages are in the document at once, the one on
 * screen and those kept behind it, so each has an id of its own.
 */
export const PAGE_IDS: Readonly<Record<AppRoute["_tag"], string>> = {
  Home: "home-page",
  New: "new-page",
  Genres: "genres-page",
  Radio: "radio-page",
  Search: "search-page",
  Track: "track-page",
  Album: "album-page",
  Artist: "artist-page",
  Playlist: "playlist-page",
  Genre: "genre-page",
  Station: "station-page",
  NotFound: "not-found-page",
};

/** The pages by their ids: a scroll is a page's when it comes from one of these. */
export const isPageId = (id: string): boolean => Object.values(PAGE_IDS).includes(id);

export const pageIdOf = (route: AppRoute): string => PAGE_IDS[route._tag];

/** Search's field. */
export const SEARCH_FIELD_ID = "search-field";

/** The data attribute that marks the box Search's field is drawn in: the field, its magnifier and the control that empties it. */
export const SEARCH_FIELD_BOX_ATTRIBUTE = "search-field-box";

/** The navigation's own id: the focus goes to it when it is brought out again. */
export const NAVIGATION_ID = "main-navigation";
