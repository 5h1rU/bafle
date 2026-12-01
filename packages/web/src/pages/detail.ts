import { Head } from "@effect/ui";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import * as Schema from "effect/Schema";
import { TurnWay } from "../turn.ts";
import type { CatalogError } from "../catalog/CatalogError.ts";
import { AppRoute } from "../routes.ts";
import { Presence } from "../view/layout.ts";
import { Language } from "../words/languages.ts";
import { ROW_EVENTS, ROW_MESSAGES, RowsOf } from "./rows.ts";
import { Refusal } from "./section.ts";

// WHAT THE PAGES OF ONE THING SHARE

// An album's page, an artist's, a playlist's, a genre's, a station's and a
// track's are each a component that watches its own query entry, at the id
// the shell gives it, and each is told the same by the shell: whether it is
// on screen, why the catalog could not be asked for it, while it could not,
// and what the rows it lists are to say. A page with tiles is told too
// which of their pages is on its way or failed (`TILE_PROPS`).

/** What every page of one thing is told by the shell. */
export const DETAIL_PROPS = {
  presence: Presence,
  /** Why the catalog could not be asked for the page, while it holds nothing and is not asked again. */
  refusal: Refusal,
  /** What the shell says of the pages the rows lead to. */
  rows: RowsOf,
  /**
   * The language the app speaks: the shell's to say. A page of one thing is
   * told it as a prop, where a section reads it (`SPOKEN`), since the page
   * titles the document and a head reads nothing but its props. A page drawn
   * by itself, a scene's, has none and speaks English.
   */
  language: Schema.optionalKey(Language),
} as const;

/** What a page with tiles is told of the pages they lead to, as a section is. */
export const TILE_PROPS = {
  /** The address of the page a tile chose that is on its way, while it is. */
  opening: Schema.NullOr(Schema.String),
  /** The address of the page a tile chose that could not be asked. */
  failed: Schema.NullOr(Schema.String),
} as const;

/** What every page of one thing hears from what it draws. */
export const DETAIL_MESSAGES = {
  ClickedLink: { route: AppRoute },
  ClickedTryAgain: {},
  ClickedTurnRow: { rowId: Schema.String, way: TurnWay },
  ...ROW_MESSAGES,
} as const;

/** What every page of one thing says to the shell. */
export const DETAIL_EVENTS = {
  /** A tile was pressed: the listener chose the page it leads to. */
  RequestedPage: { route: AppRoute },
  /** The page could not be asked, and the listener pressed "Try again". */
  RequestedTryAgain: {},
  ...ROW_EVENTS,
} as const;

/**
 * The args of a page's query: the thing's own, and none to watch while the
 * shell says the catalog could not be asked for it, as a section's
 * (`askedUnlessRefused` in `section.ts`).
 */
export const askedUnlessRefusedAt = <A>(refusal: Refusal, args: A): A | undefined =>
  refusal === null ? args : undefined;

/** The title a page gives the document, while it is the one on screen: the shell wraps it in the app's name. */
export const titleOnScreen = (presence: Presence, title: string): ReadonlyArray<Head.Title> =>
  presence === "OnScreen" ? [Head.title(title)] : [];

/** Whether a page holds the thing itself, found: what it held before a refresh that failed counts. */
export const holdsFound = <A>(
  result: AsyncResult.AsyncResult<Option.Option<A>, CatalogError>,
): boolean =>
  AsyncResult.match(result, {
    onInitial: () => false,
    onFailure: ({ previousSuccess }) =>
      Option.exists(previousSuccess, ({ value }) => Option.isSome(value)),
    onSuccess: ({ value }) => Option.isSome(value),
  });

/** Whether a page shows its placeholders: nothing held yet, or a failure asked again. */
export const showsPlaceholders = <A>(result: AsyncResult.AsyncResult<A, CatalogError>): boolean =>
  AsyncResult.match(result, {
    onInitial: () => true,
    onFailure: (failure) => failure.waiting && Option.isNone(failure.previousSuccess),
    onSuccess: () => false,
  });
