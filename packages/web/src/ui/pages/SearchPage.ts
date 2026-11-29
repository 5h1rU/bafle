import type { ArtistSummary } from "@bafle/domain/Catalog/Artist";
import { TrackId, type TrackSummary } from "@bafle/domain/Catalog/Track";
import { Component, Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { TurnWay } from "../../turn.ts";
import type { CatalogError } from "../catalog/CatalogError.ts";
import { AppLink } from "../components/AppLink.ts";
import { VEIL_CLASS, flightOf, pictureFlightStyle } from "../components/Artwork.ts";
import { PressButton } from "../components/Control.ts";
import { CloseIcon, OpenIcon, SearchIcon } from "../components/Icon.ts";
import { PageBox, PageData, pageTitleIdOf } from "../components/Page.ts";
import {
  FailedWords,
  FailureOver,
  Record,
  type RecordState,
  type TileState,
  Wash,
  recordStateOf,
} from "../components/Record.ts";
import { type RowAction, RowMenu, rowMenuId } from "../components/RowMenu.ts";
import { Shelf } from "../components/Shelf.ts";
import { albumTile, artistTile, playlistTile } from "../components/Tile.ts";
import { TrackSection, type TrackSectionOf } from "../components/TrackList.ts";
import { AT_REST, type RowSays, TrackRow, type TrackRowOf } from "../components/TrackRow.ts";
import { TurnRow, turningRowIdOf } from "../components/Turning.ts";
import { CatalogSearch, type SearchAnswer } from "../queries/CatalogSearch.ts";
import { AppRoute } from "../routes.ts";
import { PAGE_IDS, SEARCH_FIELD_BOX_ATTRIBUTE, SEARCH_FIELD_ID } from "../view/documentIds.ts";
import { Presence, SECTION_HEADING_CLASS, TILE_ATTRIBUTES } from "../view/layout.ts";
import { Refusal, shownResult, tileStateOf } from "./section.ts";

// SEARCH

// The fifth section (`/search`): a field, and under it what the catalog
// found for what it holds. The Foldkit app's (`src/page/search.ts`), as a
// component that watches its own query entry (`CatalogSearch`) at the term
// its field holds, which the shell tells it: the field's text is the URL's,
// and the URL is the shell's to move (navigation rule 8). What the listener
// types is said to the shell, which writes it in the URL and gives it back.
//
// The entry waits for the typing to pause before it asks for a term it has
// never had an answer for (`debounce`), and shows at once what an earlier
// search for a term found, since what the catalog found is kept for good
// (`CatalogSearch`). The shell asks for a term again behind its results
// once the typing pauses (`WaitForTypingPause` in `App.ts`).
//
// NOTE: the rows are drawn at rest, each with its menu, whose being open is
// the shell's to keep (`openRowMenu`), as New's are. What a press of a row
// and a choice from its menu ask for is said to the shell, which hears it
// once the player and the rows' pages are moved (steps 14 and 15 of the move).

const PAGE_ID = PAGE_IDS.Search;
const TITLE = "Search";

/** How long the listener must stop typing before Search asks the catalog for a term. */
export const TYPING_PAUSE = Duration.millis(300);

/** The page a row's list is on, which tells its menu from the same track's elsewhere. */
const FROM = "Search";

/**
 * The songs listed beside the artist found first, on a wide page: as many
 * rows as the artist's card is high. The rest are listed further down.
 */
const SONGS_AT_HEAD = 4;

const RowActionSchema = Schema.Literals(["PlayNext", "AddToQueue", "OpenAlbum", "OpenSong"]);

const SearchPageProps = Schema.Struct({
  presence: Presence,
  /** What the field holds, as the URL holds it: empty when nothing is typed. */
  text: Schema.String,
  /** The address of the page a tile or the artist's card chose that is on its way, while it is. */
  opening: Schema.NullOr(Schema.String),
  /** The address of the page a tile or the artist's card chose that could not be asked. */
  failed: Schema.NullOr(Schema.String),
  /** Why the catalog could not be asked for the term, while it holds nothing for it and is not asked again. */
  refusal: Refusal,
  /** The id of the row's menu that is open, if one is: the shell's to say. */
  openRowMenu: Schema.NullOr(Schema.String),
});
type SearchPageProps = typeof SearchPageProps.Type;

const SearchPageMessage = UiSchema.TaggedEnum({
  ClickedLink: { route: AppRoute },
  ClickedTryAgain: {},
  ChangedField: { text: Schema.String },
  ClickedClear: {},
  ClickedTurnRow: { rowId: Schema.String, way: TurnWay },
  ClickedRow: { trackId: TrackId },
  ChoseRowAction: { trackId: TrackId, action: RowActionSchema },
  RequestedOpenRowMenu: { menuId: Schema.String },
  RequestedCloseRowMenu: {},
});
type SearchPageMessage = typeof SearchPageMessage.Type;

export const SearchPageEvents = UiSchema.TaggedEnum({
  /** A tile or the artist's card was pressed: the listener chose the page it leads to. */
  RequestedPage: { route: AppRoute },
  /** The catalog could not be asked, and the listener pressed "Try again". */
  RequestedTryAgain: {},
  /** The listener typed: the field holds this now. */
  ChangedText: { text: Schema.String },
  /** The field was emptied by its own control, or by Escape. */
  RequestedClear: {},
  /** A row was pressed: its track is to play, and the songs found are to be the queue. */
  RequestedPlay: { trackId: TrackId },
  /** Something was chosen from a row's menu. */
  ChoseRowAction: { trackId: TrackId, action: RowActionSchema },
  RequestedOpenRowMenu: { menuId: Schema.String },
  RequestedCloseRowMenu: {},
});

/** What the field asks the catalog for: its text without the spaces round it, when that is anything. */
const termOf = (text: string): string | undefined => {
  const term = text.trim();
  return term === "" ? undefined : term;
};

/**
 * The args of the page's query: the term the field asks for, and none while
 * the field is blank or the shell says the catalog could not be asked for
 * it (`askedUnlessRefused` in `section.ts` says why).
 */
const searchArgs = ({ props }: { readonly props: SearchPageProps }) => {
  const term = termOf(props.text);
  return term === undefined || props.refusal !== null ? undefined : { term };
};

// WHAT THE PAGE HOLDS

type SearchResult = AsyncResult.AsyncResult<SearchAnswer, CatalogError>;

/** What is held of a result: its success, or the success a failure came after. */
const heldAnswer = (result: SearchResult): Option.Option<SearchAnswer> =>
  AsyncResult.match(result, {
    onInitial: () => Option.none(),
    onFailure: ({ previousSuccess }) => Option.map(previousSuccess, ({ value }) => value),
    onSuccess: ({ value }) => Option.some(value),
  });

/**
 * Whether the catalog has answered what the field asks, or an earlier term:
 * with what it found, with nothing, or with a failure. Then the page has
 * something to say under the field, and the field stands at its head. Until
 * then, with nothing asked or the first answer on its way, the field is in
 * the middle of the page. A failure asked again with nothing before it is on
 * its way again, as it was before it failed. The Foldkit app's
 * `hasSearchAnswer` (`src/model.ts`).
 */
// NOTE: an answer that found nothing keeps the field at the head. It would
// otherwise travel down for a term with a slip in it and back up when the
// slip is put right, under the listener's fingers.
const hasSearchAnswer = (term: string | undefined, result: SearchResult): boolean =>
  term !== undefined &&
  AsyncResult.match(result, {
    onInitial: () => false,
    onFailure: ({ previousSuccess, waiting }) => Option.isSome(previousSuccess) || !waiting,
    onSuccess: () => true,
  });

/**
 * Where the field stands: in the middle of the page while nothing has been
 * found, and at the page's head once the catalog has answered. It is derived
 * from what the page holds, never stored (`hasSearchAnswer`), and everything
 * on the page that goes by it is drawn from it here.
 */
type FieldPlace = "Centered" | "Docked";

// THE MARK AND THE NAME

// They stand over the middle of the page, where the field is while nothing
// has been found: the page is as high as the screen, so half of it is half
// the screen. When the field goes to the page's head they give way on a
// narrow page; on a wide one the name alone then heads the page, as every
// section's does. They are gone in the first third of the field's way and
// come back once it is most of the way down.
//
// NOTE: on a wide page the name is one piece in two places, and a piece
// cannot travel between a place it is laid out in and one it is not. So it
// goes at once and comes where it now stands, late, when the field has all
// but got there.
const INTRO_CLASSES: Readonly<Record<FieldPlace, string>> = {
  Centered:
    "pointer-events-none absolute inset-x-5 bottom-[calc(50%+2.625rem)] grid justify-items-center gap-3 md:inset-x-10 motion-safe:transition-opacity motion-safe:duration-128 motion-safe:ease-linear search-wide:motion-safe:transition-none motion-safe:delay-216 search-wide:motion-safe:animate-search-intro-comes",
  Docked:
    "pointer-events-none absolute inset-x-5 bottom-[calc(50%+2.625rem)] grid justify-items-center gap-3 md:inset-x-10 motion-safe:transition-opacity motion-safe:duration-128 motion-safe:ease-linear search-wide:motion-safe:transition-none opacity-0 search-wide:pointer-events-auto search-wide:static search-wide:flex search-wide:min-h-11 search-wide:items-center search-wide:opacity-100 search-wide:motion-safe:animate-search-name-comes",
};

const MARK_CLASSES: Readonly<Record<FieldPlace, string>> = {
  Centered: "h-19 w-14",
  Docked: "h-19 w-14 search-wide:hidden",
};

const NAME_CLASSES: Readonly<Record<FieldPlace, string>> = {
  Centered: "text-[3.25rem]/[1.06] font-bold tracking-[-0.054em]",
  Docked:
    "text-[3.25rem]/[1.06] font-bold tracking-[-0.054em] search-wide:text-3xl search-wide:tracking-tight",
};

/** Bafle's mark, in the colour of the words it stands with. */
const Mark = <M>(h: Html.H<M>, className: string) =>
  h.svg
    .attrs({
      "aria-hidden": "true",
      xmlns: "http://www.w3.org/2000/svg",
      fill: "currentColor",
      viewBox: "0 0 196 266",
    })
    .class(className)
    .children(
      h.path.attrs({
        "fill-rule": "evenodd",
        d: "M15 0h166a15 15 0 0 1 15 15v236a15 15 0 0 1-15 15H15a15 15 0 0 1-15-15V15A15 15 0 0 1 15 0Z M69 53a29 29 0 1 0 58 0a29 29 0 1 0-58 0Z M85 53a13 13 0 1 0 26 0a13 13 0 1 0-26 0Z M19 174a79 79 0 1 0 158 0a79 79 0 1 0-158 0Z M64 174a34 34 0 1 0 68 0a34 34 0 1 0-68 0Z",
      }),
    );

const Intro = <M>(h: Html.H<M>, place: FieldPlace) =>
  h.div
    .class(INTRO_CLASSES[place])
    .children(
      Mark(h, MARK_CLASSES[place]),
      h.h1.attr("id", pageTitleIdOf(PAGE_ID)).class(NAME_CLASSES[place]).children(TITLE),
    );

// THE FIELD

// Narrow, it is laid out at the head of the page, where it stands once
// something was found, and is drawn down in the middle until then: only what
// is drawn moves, so nothing under it is laid out again on the way. At the
// head it stays as the page scrolls under it, so another search is always in
// reach: three quarters of a rem from the top, counted from inside the page's
// padding. What scrolls under it is not seen round it: the page's colour is
// behind it, to the edges of the screen, and ends softly under it.
//
// Wide, it is placed by the page and not laid out in it, so that it can go
// from the middle to the far end of the head, and from one size to the other,
// without anything else being laid out again on the way. Both places are
// counted from the page's edges, its padding included.
const BAR_CLASSES: Readonly<Record<FieldPlace, string>> = {
  Centered:
    "sticky -top-5 z-5 md:-top-7 motion-safe:transition-transform motion-safe:duration-400 motion-safe:ease-in-out search-wide:absolute search-wide:translate-none search-wide:motion-safe:transition-[top,right,width] translate-y-[calc(50dvh-3.75rem)] md:translate-y-[calc(50dvh-4.25rem)] search-wide:top-[calc(50dvh-1.75rem)] search-wide:right-[calc(50%-18rem)] search-wide:w-144",
  Docked:
    "sticky -top-5 z-5 md:-top-7 motion-safe:transition-transform motion-safe:duration-400 motion-safe:ease-in-out search-wide:absolute search-wide:translate-none search-wide:motion-safe:transition-[top,right,width] before:pointer-events-none before:absolute before:-inset-x-5 before:-top-3 before:-bottom-4 before:-z-1 before:bg-linear-to-b/srgb before:from-canvas before:from-78% before:to-transparent md:before:-inset-x-10 search-wide:top-8 search-wide:right-5 search-wide:w-100 search-wide:before:content-none md:search-wide:top-10 md:search-wide:right-10",
};

// NOTE: the field takes the focus as its page arrives, so a ring round it
// would be there on every visit. It is drawn for the keys alone (`keyboard`).
// At the head of a wide page the field is smaller and squarer, as the design
// draws it.
const FIELD_CLASSES: Readonly<Record<FieldPlace, string>> = {
  Centered:
    "mx-auto flex h-14 max-w-164 items-center gap-3 rounded-[1.75rem] border border-field-line bg-field px-4.25 text-muted transition-[border-color] duration-150 focus-within:border-muted keyboard:focus-within:outline-2 keyboard:focus-within:outline-offset-2 keyboard:focus-within:outline-accent search-wide:max-w-none search-wide:motion-safe:transition-[border-color,height,padding,border-radius,font-size] search-wide:motion-safe:duration-[150ms,400ms,400ms,400ms,400ms] search-wide:motion-safe:ease-in-out",
  Docked:
    "mx-auto flex h-14 max-w-164 items-center gap-3 rounded-[1.75rem] border border-field-line bg-field px-4.25 text-muted transition-[border-color] duration-150 focus-within:border-muted keyboard:focus-within:outline-2 keyboard:focus-within:outline-offset-2 keyboard:focus-within:outline-accent search-wide:max-w-none search-wide:motion-safe:transition-[border-color,height,padding,border-radius,font-size] search-wide:motion-safe:duration-[150ms,400ms,400ms,400ms,400ms] search-wide:motion-safe:ease-in-out search-wide:h-11 search-wide:rounded-xl search-wide:px-3.5 search-wide:text-15",
};

/** The magnifier breathes for as long as the catalog is being asked. */
const MAGNIFIER_CLASSES: Readonly<Record<"Resting" | "Listening", string>> = {
  Resting: "size-5 shrink-0",
  Listening: "size-5 shrink-0 motion-safe:animate-breathe",
};

// NOTE: the field has a control of its own to empty it, so the browser's is
// not drawn.
const INPUT_CLASS =
  "h-full min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 text-ink outline-none placeholder:text-muted placeholder:opacity-100 [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:hidden [&::-webkit-search-decoration]:appearance-none";

/** The control that empties the field: it answers a press over a finger's width, and shows a smaller disc. */
const Clear = (h: Html.H<SearchPageMessage>) =>
  PressButton(h, SearchPageMessage.ClickedClear())
    .attr("aria-label", "Clear search")
    .class(
      "-mr-3 grid size-11 flex-none cursor-pointer touch-manipulation place-items-center rounded-full text-ink focus-ring-inset-4",
    )
    .children(
      h.span
        .class("grid size-5 place-items-center rounded-full bg-field-disc")
        .children(CloseIcon(h, "size-3")),
    );

/**
 * The field, with the control that empties it once there is something in
 * it. Escape empties it too. Its magnifier breathes for as long as the
 * catalog is being asked, as a destination's icon does while its page is on
 * its way: while the first answer is on its way nothing else on the page
 * says so.
 */
const Field = (
  h: Html.H<SearchPageMessage>,
  text: string,
  isListening: boolean,
  place: FieldPlace,
) =>
  h.search.class(BAR_CLASSES[place]).children(
    h.label.attr("for", SEARCH_FIELD_ID).class("sr-only").children("Search the catalog"),
    h.div
      .attrs({
        [`data-${SEARCH_FIELD_BOX_ATTRIBUTE}`]: "",
        "data-listening": isListening ? "" : undefined,
      })
      .class(FIELD_CLASSES[place])
      .children(
        SearchIcon(h, MAGNIFIER_CLASSES[isListening ? "Listening" : "Resting"]),
        h.input
          .attrs({
            id: SEARCH_FIELD_ID,
            type: "search",
            placeholder: "Artists, songs, albums, playlists",
            autocomplete: "off",
            spellcheck: "false",
            // A phone keyboard would capitalize and "correct" artist names.
            autocapitalize: "off",
            autocorrect: "off",
            enterkeyhint: "search",
          })
          .value(text)
          .on("input", ({ value }) => SearchPageMessage.ChangedField({ text: value }))
          .on(
            "keydown",
            ({ key }) =>
              key === "Escape" && text !== "" ? SearchPageMessage.ClickedClear() : undefined,
            { preventDefault: true },
          )
          .class(INPUT_CLASS),
        text === "" ? undefined : Clear(h),
      ),
  );

// THE ARTIST FOUND FIRST

// NOTE: the card is the night under the artist's portrait, which fills it,
// with their name in white over its foot, under the veil an album's head
// has. It is a sleeve, which moves a little aside while its record is out.
const CARD_SLEEVE_CLASSES: Readonly<Record<RecordState, string>> = {
  Behind: `relative isolate grid min-h-41.5 min-w-0 flex-1 content-end overflow-hidden rounded-[inherit] bg-night p-5.5 text-on-night aspect-11/4 after:-z-1 search-wide:min-h-48.75 ${VEIL_CLASS} record-sleeve motion-safe:transition-transform motion-safe:duration-420 motion-safe:ease-settle`,
  Turning: `relative isolate grid min-h-41.5 min-w-0 flex-1 content-end overflow-hidden rounded-[inherit] bg-night p-5.5 text-on-night aspect-11/4 after:-z-1 search-wide:min-h-48.75 ${VEIL_CLASS} record-sleeve motion-safe:transition-transform motion-safe:duration-420 motion-safe:ease-settle -translate-x-3.5`,
  Broken: `relative isolate grid min-h-41.5 min-w-0 flex-1 content-end overflow-hidden rounded-[inherit] bg-night p-5.5 text-on-night aspect-11/4 after:-z-1 search-wide:min-h-48.75 ${VEIL_CLASS} record-sleeve motion-safe:transition-transform motion-safe:duration-420 motion-safe:ease-settle -translate-x-3.5`,
};

/** Whether songs stand beside the card on a wide page: alone, it keeps to a width of its own. */
type CardCompany = "WithSongs" | "Alone";

const TOP_SECTION_CLASSES: Readonly<Record<CardCompany, string>> = {
  WithSongs: "flex flex-col order-1 search-wide:order-none search-wide:col-[1]",
  Alone: "flex flex-col order-1 search-wide:order-none search-wide:col-[1] search-wide:max-w-160",
};

/**
 * The artist found first, on a card of their own: their picture, their
 * name, and the way to their page. The picture is the one that goes there,
 * as a tile's does, and the card is marked as their tile is, so the focus is
 * given back to it. While their page is on its way the card says so as a
 * tile does: it is a sleeve, which moves a little aside, and its record
 * comes part of the way out past its far end and turns (`Record`).
 */
const TopResult = (
  h: Html.H<SearchPageMessage>,
  artist: ArtistSummary,
  state: TileState,
  company: CardCompany,
  presence: Presence,
) => {
  const flight = pictureFlightStyle("Artist", artist.id, presence);
  const record = recordStateOf(state);
  return h.section.class(TOP_SECTION_CLASSES[company]).children(
    h.h2.class(SECTION_HEADING_CLASS, "sr-only search-wide:not-sr-only").children("Top result"),
    AppLink(h, AppRoute.Artist({ params: { artistId: artist.id } }), (route) =>
      SearchPageMessage.ClickedLink({ route }),
    )
      .attrs({
        "aria-busy": state === "Opening" ? "true" : "false",
        [`data-${TILE_ATTRIBUTES.Artist}`]: artist.id,
        "data-opening": state === "Opening" ? "" : undefined,
      })
      .class(
        "relative isolate flex flex-1 touch-manipulation rounded-[1.0625rem] focus-ring search-wide:mt-3 search-wide:rounded-xl",
      )
      .children(
        Record(h, record, "Card"),
        h.span
          .attr("data-sleeve", "")
          .class(CARD_SLEEVE_CLASSES[record])
          .children(
            artist.picture === null
              ? undefined
              : h.span
                  .attrs({ "aria-hidden": "true", "data-flight": flightOf(flight) })
                  .class("catalog-art absolute inset-0 -z-2")
                  .style(flight)
                  .children(
                    h.img
                      .attrs({
                        loading: "eager",
                        fetchpriority: "high",
                        decoding: "sync",
                        src: artist.picture.large,
                        alt: "",
                      })
                      // A portrait's face is in its upper part: that is what a wide card keeps.
                      .class("size-full object-cover object-[center_30%]"),
                  ),
            h.span.class("text-13 font-demi text-on-night/80").children("Artist"),
            h.span
              .class(
                "max-w-[78%] text-4xl/[1.08] font-bold tracking-[-0.045em] text-balance wrap-anywhere search-wide:max-w-[68%] search-wide:text-[3.0625rem] search-wide:tracking-[-0.047em]",
              )
              .children(artist.name),
            // NOTE: the way in, drawn on a wide page as the design draws
            // it. Narrow, the whole card is plainly that.
            h.span
              .attr("aria-hidden", "true")
              .class(
                "absolute right-4 bottom-4 hidden size-8.5 place-items-center rounded-full border border-on-night/32 bg-night/65 search-wide:grid",
              )
              .children(OpenIcon(h, "size-4")),
            Wash(h, state, "Card"),
          ),
        state === "Failed" ? FailureOver(h, "Card") : undefined,
        state === "Failed" ? FailedWords(h) : undefined,
      ),
  );
};

// WHERE EACH THING FOUND STANDS

// Narrow, one thing under another: the artist, the albums, the songs, then
// the rest. The songs come before the albums in the document, where they are
// read beside the artist on a wide page, so their order on a narrow one is
// said. Wide, the artist stands beside the first songs, and everything else
// goes across the page.
const FOUND_CLASS =
  "flex flex-col gap-7 *:min-w-0 search-wide:grid search-wide:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] search-wide:gap-x-7 search-wide:gap-y-8";

const PLACES = {
  Albums: "order-2 search-wide:order-none search-wide:col-span-full",
  SongsBesideArtist: "order-3 search-wide:order-none search-wide:col-[2]",
  AllSongs: "order-3 search-wide:order-none search-wide:col-span-full",
  MoreSongs: "order-4 search-wide:order-none search-wide:col-span-full",
  Artists: "order-5 search-wide:order-none search-wide:col-span-full",
  Playlists: "order-6 search-wide:order-none search-wide:col-span-full",
} as const;

/**
 * The songs found. Beside an artist's card there is room for a few, so the
 * first few are listed there and the rest further down, under a heading of
 * their own, in columns that go on sideways as top songs do. With no artist
 * to stand beside, the songs are one list in columns. `place` says where
 * each stands on the page.
 */
const SONGS_BESIDE_ARTIST: TrackSectionOf = {
  id: "search-songs",
  title: "Songs",
  order: "Unranked",
  spread: "Single",
  place: PLACES.SongsBesideArtist,
};

const MORE_SONGS: TrackSectionOf = {
  id: "search-more-songs",
  title: "More songs",
  order: "Unranked",
  spread: "Columns",
  place: PLACES.MoreSongs,
};

const ALL_SONGS: TrackSectionOf = {
  id: "search-songs",
  title: "Songs",
  order: "Unranked",
  spread: "Columns",
  place: PLACES.AllSongs,
};

const onLink = (route: AppRoute): SearchPageMessage => SearchPageMessage.ClickedLink({ route });

const onTurnOf =
  (id: string) =>
  (way: TurnWay): SearchPageMessage =>
    SearchPageMessage.ClickedTurnRow({ rowId: turningRowIdOf(id), way });

/** One song found, at rest, with its menu. */
const SongRow = (h: Html.H<SearchPageMessage>, row: TrackRowOf, props: SearchPageProps) => {
  const { track } = row;
  const says: RowSays = {
    status: "Elsewhere",
    presence: props.presence,
    pages: AT_REST,
    maybeQueued: Option.none(),
  };
  const menuId = rowMenuId(FROM, track.id);
  return TrackRow(h, {
    row,
    says,
    onPlay: SearchPageMessage.ClickedRow({ trackId: track.id }),
    menuControl: [
      RowMenu(h, {
        track,
        says,
        from: FROM,
        isPlayerHolding: false,
        isOpen: props.openRowMenu === menuId,
        onChose: (action: RowAction) =>
          SearchPageMessage.ChoseRowAction({ trackId: track.id, action }),
        onRequestedOpen: SearchPageMessage.RequestedOpenRowMenu({ menuId }),
        onRequestedClose: SearchPageMessage.RequestedCloseRowMenu(),
      }),
    ],
  });
};

const SongSection = (
  h: Html.H<SearchPageMessage>,
  section: TrackSectionOf,
  tracks: ReadonlyArray<TrackSummary>,
  props: SearchPageProps,
) =>
  TrackSection(h, section, {
    tracks,
    row: (row) => SongRow(h, row, props),
    onTurn: onTurnOf(section.id),
  });

/**
 * What was found: the artist found first on a card, the songs, the albums,
 * and then the other artists and the playlists on shelves. Only the kinds
 * that found something are there. In the document the songs come before the
 * albums, which is how a wide page reads; a narrow one puts the albums
 * first (`PLACES`). The albums are a shelf as anywhere, laid out this page's
 * own way: three across (`ShelfLayout`).
 */
const Found = (h: Html.H<SearchPageMessage>, answer: SearchAnswer, props: SearchPageProps) => {
  const { albums, artists, playlists, tracks } = answer.results;
  const [topArtist, ...otherArtists] = artists;
  const state = tileStateOf(props.opening, props.failed);
  const shelf = (place: string, shelved: ReturnType<typeof Shelf<SearchPageMessage>>) =>
    shelved === undefined ? undefined : h.div.class(place).children(shelved);
  const songs =
    topArtist === undefined
      ? [SongSection(h, ALL_SONGS, tracks, props), undefined]
      : [
          SongSection(h, SONGS_BESIDE_ARTIST, tracks.slice(0, SONGS_AT_HEAD), props),
          SongSection(h, MORE_SONGS, tracks.slice(SONGS_AT_HEAD), props),
        ];

  return h.div.class(FOUND_CLASS).children(
    topArtist === undefined
      ? undefined
      : TopResult(
          h,
          topArtist,
          state(AppRoute.Artist({ params: { artistId: topArtist.id } })),
          tracks.length === 0 ? "Alone" : "WithSongs",
          props.presence,
        ),
    songs[0],
    shelf(
      PLACES.Albums,
      Shelf(h, {
        id: "search-albums",
        title: "Albums",
        shape: "Square",
        tiles: albums.map(
          albumTile((albumId) => state(AppRoute.Album({ params: { albumId } })), props.presence),
        ),
        place: "AtHead",
        layout: "ThreeAcross",
        onTurn: onTurnOf("search-albums"),
        onLink,
      }),
    ),
    songs[1],
    shelf(
      PLACES.Artists,
      Shelf(h, {
        id: "search-artists",
        title: "Artists",
        shape: "Round",
        tiles: otherArtists.map(
          artistTile(
            (artistId) => state(AppRoute.Artist({ params: { artistId } })),
            props.presence,
          ),
        ),
        place: "Below",
        layout: "Row",
        onTurn: onTurnOf("search-artists"),
        onLink,
      }),
    ),
    shelf(
      PLACES.Playlists,
      Shelf(h, {
        id: "search-playlists",
        title: "Playlists",
        shape: "Square",
        tiles: playlists.map(
          playlistTile(
            (playlistId) => state(AppRoute.Playlist({ params: { playlistId } })),
            props.presence,
          ),
        ),
        place: "Below",
        layout: "Row",
        onTurn: onTurnOf("search-playlists"),
        onLink,
      }),
    ),
  );
};

const hasResults = (answer: SearchAnswer): boolean =>
  [
    answer.results.artists,
    answer.results.albums,
    answer.results.tracks,
    answer.results.playlists,
  ].some((group) => group.length > 0);

// The term the answer is for: while a newer term loads, the field already says something else.
const noResults = (answer: SearchAnswer): string => `No results for “${answer.term}”`;

/** Said to assistive technology when an answer arrives: nothing else on the page tells it one did. */
const outcomeOf = (result: SearchResult): string =>
  Option.match(heldAnswer(result), {
    onNone: () => "",
    onSome: (answer) => (hasResults(answer) ? `Results for “${answer.term}”` : noResults(answer)),
  });

// NOTE: dimmed while the answer is for another term than the field's: still
// readable, and plainly the answer to something else.
const RESULTS_CLASSES: Readonly<Record<"Current" | "OutOfDate", string>> = {
  Current:
    "mt-7 transition-opacity duration-150 motion-reduce:transition-none motion-safe:animate-search-results-come search-wide:mt-6",
  OutOfDate:
    "mt-7 transition-opacity duration-150 motion-reduce:transition-none motion-safe:animate-search-results-come search-wide:mt-6 opacity-60",
};

const Results = (
  h: Html.H<SearchPageMessage>,
  result: SearchResult,
  term: string,
  props: SearchPageProps,
) => {
  // Out of date as soon as the field asks for something else, whether or not the new query is out yet.
  const isOutOfDate = Option.exists(heldAnswer(result), (answer) => answer.term !== term);
  return h.section
    .attrs({
      "aria-label": "Results",
      "aria-busy": AsyncResult.isWaiting(result) ? "true" : "false",
    })
    .class(RESULTS_CLASSES[isOutOfDate ? "OutOfDate" : "Current"])
    .children(
      PageData(h, {
        result,
        what: TITLE,
        // NOTE: never drawn: the results stand under the field only once
        // there is an answer to show (`hasSearchAnswer`).
        placeholder: () => h.div,
        content: (answer) =>
          hasResults(answer)
            ? Found(h, answer, props)
            : h.p
                .class(
                  "text-center text-[0.875rem] text-pretty text-muted search-wide:mt-8 search-wide:text-start search-wide:text-[1rem]",
                )
                .children(noResults(answer)),
        onTryAgain: SearchPageMessage.ClickedTryAgain(),
      }),
    );
};

// MOUNTS

/**
 * Bound to the page. Brings the screen back to its top, and Search with it,
 * as the field goes up to the page's head with Search on screen: the catalog
 * answered, or a term answered before was typed again. A phone moves the
 * whole page up to keep a field that is being typed in clear of its
 * keyboard: with the field in the middle of the screen the page is moved,
 * and when the field then goes up to the page's head it goes off the top of
 * what is seen. The screen is brought back as the field travels, so the two
 * are one movement, and at once for a listener who asked for less motion. A
 * Search that takes the screen with its field already at the head is found
 * as it was left, and is not moved. The Foldkit app's `ShowSearchFromTop`
 * (`src/command.ts`), which its `update` gives when the field's place
 * changes; here the place is the page's, derived from what it holds, so the
 * page's element hears it change.
 */
export const ShowSearchFromTop = Mount.make(
  "ShowSearchFromTop",
  { args: { docked: Schema.Boolean, onScreen: Schema.Boolean } },
  (element: HTMLElement, first, changes) =>
    Effect.gen(function* () {
      let before = first;
      yield* Stream.runForEach(changes, (now) =>
        Effect.sync(() => {
          if (before.onScreen && now.onScreen && !before.docked && now.docked) {
            const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "auto"
              : "smooth";
            window.scrollTo({ top: 0, left: 0, behavior });
            element.scrollTo({ top: 0, behavior });
          }
          before = now;
        }),
      );
      return yield* Effect.never;
    }),
);

// THE PAGE

export const SearchPageNoDeps = Html.component({
  name: "SearchPage",
  props: SearchPageProps,
  model: Schema.Struct({}),
  message: SearchPageMessage,
  events: SearchPageEvents,
  queries: { results: { query: CatalogSearch, args: searchArgs, debounce: TYPING_PAUSE } },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    SearchPageMessage.match(message, {
      ClickedLink: ({ route }) => $.emit(SearchPageEvents.RequestedPage({ route })),
      ClickedTryAgain: () => $.emit(SearchPageEvents.RequestedTryAgain()),
      ChangedField: ({ text }) => $.emit(SearchPageEvents.ChangedText({ text })),
      ClickedClear: () => $.emit(SearchPageEvents.RequestedClear()),
      ClickedTurnRow: ({ rowId, way }) => $.run(TurnRow.make({ rowId, way })),
      ClickedRow: ({ trackId }) => $.emit(SearchPageEvents.RequestedPlay({ trackId })),
      ChoseRowAction: ({ trackId, action }) =>
        $.emit(SearchPageEvents.ChoseRowAction({ trackId, action })),
      RequestedOpenRowMenu: ({ menuId }) =>
        $.emit(SearchPageEvents.RequestedOpenRowMenu({ menuId })),
      RequestedCloseRowMenu: () => $.emit(SearchPageEvents.RequestedCloseRowMenu()),
    }),
  view: (h) => {
    const { props } = h;
    const term = termOf(props.text);
    const result = shownResult(h.queries.results, props.refusal);
    const place: FieldPlace = hasSearchAnswer(term, result) ? "Docked" : "Centered";
    return (
      PageBox(h, PAGE_ID, props.presence, { container: "Search" })
        // NOTE: said in the document for whoever reads the page from outside it.
        .attr("data-field", place === "Docked" ? "docked" : "centered")
        .onMount(
          ShowSearchFromTop({
            docked: place === "Docked",
            onScreen: props.presence === "OnScreen",
          }),
        )
        .children(
          h.div.children(
            Intro(h, place),
            Field(h, props.text, term !== undefined && AsyncResult.isWaiting(result), place),
            // NOTE: the place is the page's and not the results', which are
            // only there once the catalog has answered: it is there before it
            // has anything to say, so that what it says is heard as a change.
            h.p
              .attrs({ role: "status", "data-search-outcome": "" })
              .class("sr-only")
              .children(outcomeOf(result)),
            term !== undefined && place === "Docked" ? Results(h, result, term, props) : undefined,
          ),
        )
    );
  },
});

/** Search, with the query it watches. */
export const SearchPage = SearchPageNoDeps.pipe(Component.provide(CatalogSearch.layer));
